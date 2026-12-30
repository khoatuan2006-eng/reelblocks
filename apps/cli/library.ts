// npm run library -- index [--limit=200]     index the PSD library; files already indexed are skipped
// npm run library -- broken                  the same, then list the damaged files and why
// npm run library -- sheet <name or id>      draw the preview of matching files and say where the pictures are
// npm run library -- sheets [--shape=sheet,single] [--limit=200]   draw previews for the whole library, or for some shapes
// npm run library -- cards [--shape=…] [--limit=100] --usd=0.5     write asset cards, never spending more than that
//                                                    --ide=<model>  the same, done by the model of an IDE
// Both take --only=<ids or parts of names, with commas> to do just those files
// npm run library -- faces                   list the kinds of face sets nobody has described yet
//                          [--limit=10] --usd=0.2   describe one set of each, the commonest first
// npm run library -- find <phrases, with commas> [--kind=prop]     find files by the meaning of their names, in any language
// npm run library -- model                   download local E5 and SigLIP 2 weights
// npm run library -- vision [--only=…]       prepare thumbnails and image vectors outside film production
// npm run library -- coverage                count current files, preview cells and prepared vectors
// npm run library -- search "白猫" "white cat" --kind=role    return a comparison board without an API
import { parseArgs } from 'node:util';
import type { EachResult } from '#core';
import type { AssetIndex, AssetNeed, AssetSheet } from '#contracts';
import { FaceBook } from '#knowledge';
import assetDescribe from '../../blocks/asset.describe/block.ts';
import assetIndex from '../../blocks/asset.index/block.ts';
import assetSheet from '../../blocks/asset.sheet/block.ts';
import faceDescribe from '../../blocks/face.describe/block.ts';
import faceSheet from '../../blocks/face.sheet/block.ts';
import { fetchFinder, openServices, thinkingFrom, thinkingOptions } from './services.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { ...thinkingOptions, limit: { type: 'string' }, only: { type: 'string' }, shape: { type: 'string' }, kind: { type: 'string', default: 'prop' } } });
const command = positionals[0];
const wanted = positionals[1];
const shapes = values.shape?.split(','), only = values.only?.split(','), limit = values.limit ? Number(values.limit) : undefined;
if (!(['index', 'broken', 'sheets', 'cards', 'faces', 'vision', 'coverage'].includes(command ?? '') || (command === 'sheet' && wanted) || (['find', 'search'].includes(command ?? '') && wanted && ['role', 'place', 'prop'].includes(values.kind)) || command === 'model')) {
  throw Error('Cách dùng: npm run library -- index | broken | sheet <tên hay mã file> | find <các cụm, cách nhau dấu phẩy> [--kind=role|place|prop] | model | vision | coverage | search <tên tiếng Trung> <mô tả tiếng Anh> [--kind=role|place|prop] | faces [--limit=10] | sheets | cards. Hai lệnh cuối nhận [--shape=sheet,single] [--only=<mã hay tên>] [--limit=200]');
}
const thinking = thinkingFrom(values);
if (command === 'cards' && thinking.usd === undefined && thinking.ide === undefined) throw Error('Viết thẻ cần model: thêm --usd=<trần chi phí>, --ide=<tên model trong IDE> hoặc --agy=<model của Antigravity>');

const services = await openServices(thinking);
try {
  if (command === 'vision') {
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) throw Error('--limit phải là số nguyên dương');
    const drawn = await drawSheets();
    console.log(await services.gallery.prepare(console.log, new Set(drawn.map(row => row.index.id))));
  } else if (command === 'coverage') console.log(services.gallery.counts);
  else if (command === 'search') {
    if (!positionals[2]) throw Error('Cần cả tên tiếng Trung và mô tả hình tiếng Anh');
    const parts = await services.runner.tool<import('#core').Part[]>('assets.discover', {
      kind: values.kind, chinese: wanted!.split(','), english: positionals[2].split(','),
    });
    for (const p of parts) console.log('text' in p ? p.text : 'picture' in p ? services.files.pathOf(p.picture) : '');
  } else if (command === 'sheet') await showSheets(wanted!);
  else if (command === 'sheets') await drawSheets();
  else if (command === 'cards') await writeCards();
  else if (command === 'faces') await describeFaces();
  else if (command === 'find') await findFiles(wanted!.split(','));
  else if (command === 'model') await fetchFinder(console.log);
  else await indexLibrary();
} finally {
  services.close();
}

async function findFiles(ask: string[]): Promise<void> {
  const found = await services.names.near(ask, values.kind as AssetNeed['kind']);
  for (const [i, files] of found.entries()) console.log([`«${ask[i]}»`, ...files.map(f => `  ${f.file.id} ${f.file.name} [${f.shape ?? 'chưa mở'}]`)].join('\n'));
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

/** Indexes the library, picks the files asked for and draws them. A file that cannot be drawn is reported and left out. */
async function drawSheets(): Promise<{ index: AssetIndex; sheet: AssetSheet }[]> {
  const files = services.library.files.filter(f => !only || only.some(o => f.id.startsWith(o) || f.name.includes(o)));
  if (!files.length) throw Error('Kho không có file nào khớp với --only');
  const indexed = await services.runner.runEach(assetIndex, files.map(file => ({ file })));
  const all = indexed.flatMap(r => (r.ok && r.outputs.index.status === 'ok' && r.outputs.index.shape !== 'empty' && (!shapes || shapes.includes(r.outputs.index.shape)) ? [r.outputs.index] : []));
  // Spread over the library: its folders keep similar files together, so the first ones would be one kind.
  const chosen = limit && limit < all.length ? Array.from({ length: limit }, (_, i) => all[Math.floor((i * all.length) / limit)]!) : all;
  const results = await services.runner.runEach(assetSheet, chosen.map(index => ({ index })), { onDone: progress(200) });
  reportFailures('Ảnh xem thử', results, chosen);
  return results.flatMap((r, i) => (r.ok ? [{ index: chosen[i]!, sheet: r.outputs.sheet }] : []));
}

async function writeCards(): Promise<void> {
  const looked = await drawSheets();
  const results = await services.runner.runEach(assetDescribe, looked, { onDone: progress(20) });
  reportFailures('Thẻ', results, looked.map(l => l.index));
  const cards = results.flatMap(r => (r.ok ? r.outputs.cards.cards : [])), fresh = results.filter(r => r.ok && !r.reused).length;
  console.log(`${cards.length} thẻ. Mới làm ${fresh} file${services.purse.spent ? `, tốn ${services.purse.spent.toFixed(4)} USD, trung bình ${(services.purse.spent / Math.max(fresh, 1)).toFixed(5)} USD mỗi file` : ''}`);
}

/** Without a model it only says what is left to do. */
async function describeFaces(): Promise<void> {
  const indexed = (await services.runner.runEach(assetIndex, services.library.files.map(file => ({ file })))).flatMap(r => (r.ok ? [r.outputs.index] : []));
  const book = new FaceBook(services.store, id => services.shelf.index(id)), kinds = book.unknown(indexed), chosen = kinds.slice(0, limit);
  console.log(`Còn ${kinds.length} mẫu mặt chưa ai tả, có ở ${kinds.reduce((n, k) => n + k.sets, 0)} bộ mặt.`);
  if (thinking.usd === undefined && thinking.ide === undefined) return chosen.forEach(({ of, index, sets }) => console.log(`  ${sets} bộ như "${of.set}" của ${index.name} (${of.id})`));
  const drawn = await services.runner.runEach(faceSheet, chosen.map(({ index, of }) => ({ index, of })));
  reportFailures('Trang mặt', drawn, chosen.map(k => k.index));
  const ready = drawn.flatMap((r, i) => (r.ok ? [{ sheet: r.outputs.sheet, index: chosen[i]!.index }] : []));
  const told = await services.runner.runEach(faceDescribe, ready.map(({ sheet }) => ({ sheet })), { onDone: progress(1) });
  reportFailures('Mẫu mặt', told, ready.map(r => r.index));
  console.log(`${told.reduce((n, r) => n + (r.ok ? r.outputs.words.faces.length : 0), 0)} khuôn mặt có lời${services.purse.spent ? `, tốn ${services.purse.spent.toFixed(4)} USD` : ''}`);
}

function progress(every: number): (done: number, total: number) => void {
  const started = Date.now();
  return (done, total) => {
    if (done % every === 0 || done === total) console.log(`${done}/${total} file, ${Math.round((Date.now() - started) / 1000)} giây`);
  };
}

function reportFailures(what: string, results: EachResult<any>[], of: AssetIndex[]): void {
  const failed = results.flatMap((r, i) => (r.ok ? [] : [`${of[i]!.name} (${of[i]!.id}): ${r.error}`]));
  console.log(`${what}: ${results.length - failed.length} file xong, ${failed.length} file lỗi`);
  // When the money runs out every remaining file says the same thing.
  for (const line of failed.slice(0, 20)) console.error(line);
  if (failed.length > 20) console.error(`… và ${failed.length - 20} file nữa`);
  if (failed.length) process.exitCode = 1;
}

async function indexLibrary(): Promise<void> {
  const files = services.library.files.slice(0, limit);
  const results = await services.runner.runEach(assetIndex, files.map(file => ({ file })), { onDone: progress(500) });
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
