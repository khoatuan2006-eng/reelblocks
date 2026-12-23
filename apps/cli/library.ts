// npm run library -- index [--limit=200]     index the PSD library; files already indexed are skipped
// npm run library -- broken                  the same, then list the damaged files and why
// npm run library -- sheet <name or id>      draw the preview of matching files and say where the pictures are
// npm run library -- sheets [--shape=sheet,single] [--limit=200]   draw previews for the whole library, or for some shapes
import { parseArgs } from 'node:util';
import type { EachResult } from '#core';
import assetIndex from '../../blocks/asset.index/block.ts';
import assetSheet from '../../blocks/asset.sheet/block.ts';
import { openServices } from './services.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string' }, shape: { type: 'string' } } });
const command = positionals[0];
const wanted = positionals[1];
if (!(command === 'index' || command === 'broken' || command === 'sheets' || (command === 'sheet' && wanted))) {
  throw Error('Cách dùng: npm run library -- index [--limit=200], hoặc: broken, hoặc: sheet <tên hay mã file>, hoặc: sheets [--shape=sheet,single] [--limit=200]');
}

const services = openServices();
try {
  if (command === 'sheet') await showSheets(wanted!);
  else if (command === 'sheets') await drawSheets(values.shape?.split(','), values.limit ? Number(values.limit) : undefined);
  else await indexLibrary();
} finally {
  services.close();
}

async function showSheets(wanted: string): Promise<void> {
  const found = services.library.files.filter(f => f.id === wanted || f.name.includes(wanted));
  if (!found.length) throw Error(`Kho không có file nào tên hay mã chứa "${wanted}"`);
  if (found.length > 20) console.log(`Có ${found.length} file khớp, chỉ vẽ 20 file đầu`);
  for (const file of found.slice(0, 20)) {
    try {
      const { index } = (await services.runner.run(assetIndex, { file })).outputs;
      const { sheet } = (await services.runner.run(assetSheet, { index })).outputs;
      for (const page of sheet.pages) console.log(`${file.name} (${file.id}), ô ${page.cells[0]!.n}-${page.cells.at(-1)!.n}: ${services.files.pathOf(page.picture)}`);
    } catch (error) {
      console.error(`${file.name} (${file.id}): ${(error as Error).message}`);
      process.exitCode = 1;
    }
  }
}

async function drawSheets(shapes: string[] | undefined, limit: number | undefined): Promise<void> {
  const indexed = await services.runner.runEach(assetIndex, services.library.files.map(file => ({ file })));
  const all = indexed.flatMap(r => (r.ok && r.outputs.index.status === 'ok' && (!shapes || shapes.includes(r.outputs.index.shape)) ? [r.outputs.index] : []));
  // Spread over the library: its folders keep similar files together, so the first ones would be one kind.
  const chosen = limit && limit < all.length ? Array.from({ length: limit }, (_, i) => all[Math.floor((i * all.length) / limit)]!) : all;
  const started = Date.now();
  const results = await services.runner.runEach(assetSheet, chosen.map(index => ({ index })), {
    onDone: (done, total) => {
      if (done % 200 === 0 || done === total) console.log(`${done}/${total} file, ${Math.round((Date.now() - started) / 1000)} giây`);
    },
  });
  const failed = results.flatMap((r, i) => (r.ok ? [] : [`${chosen[i]!.name} (${chosen[i]!.id}): ${r.error}`]));
  console.log(`Ảnh xem thử: ${chosen.length - failed.length} file vẽ được, ${failed.length} file lỗi`);
  for (const line of failed) console.error(line);
  if (failed.length) process.exitCode = 1;
}

async function indexLibrary(): Promise<void> {
  const files = services.library.files.slice(0, values.limit ? Number(values.limit) : undefined);
  const started = Date.now();
  const results = await services.runner.runEach(assetIndex, files.map(file => ({ file })), {
    onDone: (done, total) => {
      if (done % 500 === 0 || done === total) console.log(`${done}/${total} file, ${Math.round((Date.now() - started) / 1000)} giây`);
    },
  });
  report(files.map(f => f.id), results);
  if (command === 'broken') {
    for (const r of results) if (r.ok && r.outputs.index.status === 'unreadable') console.log(`${r.outputs.index.name} (${r.outputs.index.id}): ${r.outputs.index.reason}`);
  }
}

function report(ids: string[], results: EachResult<typeof assetIndex.output>[]): void {
  const count = new Map<string, number>();
  const add = (key: string, n = 1) => count.set(key, (count.get(key) ?? 0) + n);
  for (const [i, r] of results.entries()) {
    if (!r.ok) {
      add('lỗi khi chạy');
      console.error(`${ids[i]}: ${r.error}`);
      continue;
    }
    if (r.reused) add('dùng lại kết quả cũ');
    const { index } = r.outputs;
    if (index.status === 'unreadable') {
      add('file hỏng');
      continue;
    }
    add(`dạng ${index.shape}`);
    if (index.faceSource) add(`nguồn mặt ${index.faceSource}`);
    if (index.shape === 'sheet') add('món trong các file sheet', index.items.length);
  }
  for (const [key, n] of [...count].sort(([a], [b]) => a.localeCompare(b))) console.log(`${key}: ${n}`);
  if (count.has('lỗi khi chạy')) process.exitCode = 1;
}
