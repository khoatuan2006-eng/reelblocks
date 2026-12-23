// npm run library -- index [--limit=200]     index the PSD library; files already indexed are skipped
// npm run library -- broken                  the same, then list the damaged files and why
import { parseArgs } from 'node:util';
import type { EachResult } from '#core';
import assetIndex from '../../blocks/asset.index/block.ts';
import { openServices } from './services.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string' } } });
const command = positionals[0];
if (command !== 'index' && command !== 'broken') throw Error('Cách dùng: npm run library -- index [--limit=200], hoặc: npm run library -- broken');

const services = openServices();
try {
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
} finally {
  services.close();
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
