// BLUEPRINT 3.2: who may import whom.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = globSync('{packages,blocks,apps}/**/*.ts', { cwd: root }).map(f => f.replaceAll('\\', '/'));
const imports = (file: string) =>
  [...readFileSync(root + file, 'utf8').matchAll(/^\s*(?:import|export)\s(?:(type)\s)?[^'"]*?from\s+'([^']+)'|^import\s+'([^']+)'|\bimport\(\s*'([^']+)'/gm)].map(m => ({ typeOnly: m[1] === 'type', from: (m[2] ?? m[3] ?? m[4])! }));

/** Names a file may import, besides files next to it (`./`). */
const allowed: Record<string, RegExp> = {
  'packages/core': /^(node:|zod$)/,
  'packages/contracts': /^(zod|#core)$/,
  'packages/assets': /^(node:|zod$|#core$|#contracts$)/,
  'packages/audio': /^(node:|zod$|#core$|#contracts$)/,
  'packages/knowledge': /^(node:sqlite$|zod$|#core$|#contracts$)/,
  'packages/engine': /^(node:|@napi-rs\/canvas$|gl$|zod$|#core$|#contracts$|#sketch$)/,
  'packages/sketch': /^(zod$|#core$|#contracts$)/,
  'packages/models': /^(node:|zod$|#core$|@anthropic-ai\/sdk)/,
  blocks: /^(zod|#core|#contracts|#sketch)$/,
};

test('every package and block stays inside its borders', () => {
  assert.ok(files.length > 10, 'không tìm thấy file nào để kiểm tra');
  const crossings: string[] = [];
  for (const file of files) {
    const area = Object.keys(allowed).find(a => file.startsWith(a + '/'));
    if (!area) continue;
    for (const { from, typeOnly } of imports(file)) {
      if (from.startsWith('./') || allowed[area]!.test(from)) continue;
      if (area === 'blocks' && typeOnly && /^#(assets|audio|engine|knowledge)$/.test(from)) continue; // a tool's answer type, no code
      crossings.push(`${file} → ${from}`);
    }
  }
  assert.deepEqual(crossings, []);
});

test('blocks never open files, databases or the network', () => {
  const direct = files.filter(f => f.startsWith('blocks/')).filter(f => /\bfetch\(|process\.env|DatabaseSync/.test(readFileSync(root + f, 'utf8')));
  assert.deepEqual(direct, []);
});

test('every tool a block asks for is handed out by the program itself, not only by the tests', async () => {
  const program = readFileSync(`${root}apps/cli/services.ts`, 'utf8').replace(/^import .*$/gm, ''), given = new Set<string>();
  for (const file of files.filter(f => f.startsWith('packages/'))) {
    const text = readFileSync(root + file, 'utf8'), made = [...text.matchAll(/^export (?:const|function) (\w+)/gm)];
    for (const { 1: tool, index } of text.matchAll(/\bname: '([a-z]+\.[a-z]+)'/g)) {
      const maker = made.findLast(m => m.index < index)?.[1];
      if (maker && new RegExp(`\\b${maker}\\b`).test(program)) given.add(tool!);
    }
  }
  const blocks = await Promise.all(files.filter(f => /^blocks\/[^/]+\/block\.ts$/.test(f)).map(async f => (await import(`../${f}`)).default));
  assert.ok(blocks.length > 10 && given.size > 10);
  assert.deepEqual(blocks.flatMap(b => (b.tools ?? []).filter((t: string) => !given.has(t)).map((t: string) => `${b.id}: ${t}`)), []);
});
