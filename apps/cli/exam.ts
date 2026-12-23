// npm run exam -- <block>     run a block on its exam with nothing reused, print every mistake
import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Block, Ports, Question } from '#core';
import type { Library } from '#assets';
import { openServices } from './services.ts';

const blocks = new URL('../../blocks/', import.meta.url);
const known = globSync('*/exam/exam.ts', { cwd: fileURLToPath(blocks) }).map(p => p.split(/[\\/]/)[0]!);
const id = process.argv[2] ?? '';
if (!known.includes(id)) throw Error(`Cách dùng: npm run exam -- <block>. Block có đề thi: ${known.join(', ')}`);

const block: Block<Ports, Ports> = (await import(new URL(`${id}/block.ts`, blocks).href)).default;
const exam: (library: Library) => Question<Ports, Ports>[] = (await import(new URL(`${id}/exam/exam.ts`, blocks).href)).default;

const services = openServices({ fresh: true });
try {
  const questions = exam(services.library);
  const results = await services.runner.runEach(block, questions.map(q => q.input));
  let passed = 0;
  for (const [i, q] of questions.entries()) {
    const r = results[i]!;
    const mistakes = r.ok ? q.mistakes(r.outputs) : [r.error];
    if (!mistakes.length) passed++;
    else console.log(`TRƯỢT  ${q.about}\n       ${mistakes.join('\n       ')}`);
  }
  console.log(`${id}: đạt ${passed}/${questions.length} câu`);
  if (passed < questions.length) process.exitCode = 1;
} finally {
  services.close();
}
