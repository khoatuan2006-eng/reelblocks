// npm run exam -- <block> [--usd=0.5 | --ide=<model name> | --agy=<model name>] [--tries=3] [--only=<text>]
// Runs a block on its exam with nothing reused and prints every mistake. A block with a thinker is asked each question
// several times, because its answers differ (BLUEPRINT 13.2). A question the provider would not take is no mistake of the
// block: it is counted apart, and the exam is not passed until it has been asked.
import { existsSync, globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Unbilled, type Block, type EachResult, type Ports, type Question } from '#core';
import type { ExamGiven } from '#contracts';
import assetIndex from '../../blocks/asset.index/block.ts';
import assetSheet from '../../blocks/asset.sheet/block.ts';
import faceSheet from '../../blocks/face.sheet/block.ts';
import { openExample } from './example.ts';
import { astray } from './astray.ts';
import { openServices, thinkingFrom, thinkingOptions } from './services.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { ...thinkingOptions, tries: { type: 'string' }, only: { type: 'string' } } });
const blocks = new URL('../../blocks/', import.meta.url);
// An exam may be written before its block.
const known = globSync('*/exam/exam.ts', { cwd: fileURLToPath(blocks) }).map(p => p.split(/[\\/]/)[0]!).filter(b => existsSync(new URL(`${b}/block.ts`, blocks)));
const id = positionals[0] ?? '';
if (!known.includes(id)) throw Error(`Cách dùng: npm run exam -- <block>. Block có đề thi: ${known.join(', ')}`);

const thinking = thinkingFrom(values);
const block: Block<Ports, Ports> = (await import(new URL(`${id}/block.ts`, blocks).href)).default;
const exam: (given: ExamGiven) => Question<Ports, Ports>[] | Promise<Question<Ports, Ports>[]> = (await import(new URL(`${id}/exam/exam.ts`, blocks).href)).default;
if (block.kind === 'agent' && thinking.usd === undefined && thinking.ide === undefined) throw Error(`${id} cần model: thêm --usd=<trần chi phí>, --ide=<tên model trong IDE> hoặc --agy=<model của Antigravity>`);

// Code that reads the library or asks a voice service is examined with empty caches. No block ever gets to reuse its own answers.
const services = await openServices({ fresh: block.tools.some(t => t.startsWith('psd.') || t === 'voice.speak'), redraw: true, ...thinking });
try {
  const { files } = services.library;
  const index = async (fileId: string) => {
    const file = files.find(f => f.id === fileId);
    if (!file) throw Error(`Kho PSD không có ${fileId}`);
    return (await services.runner.run(assetIndex, { file })).outputs.index;
  };
  const questions = (
    await exam({
      files,
      index,
      async look(fileId) {
        const found = await index(fileId);
        return { index: found, sheet: (await services.runner.run(assetSheet, { index: found })).outputs.sheet };
      },
      async faces(id, set) {
        return (await services.runner.run(faceSheet, { index: await index(id), of: { id, set } })).outputs.sheet;
      },
      cut: card => services.runner.tool('assets.cut', { card, faces: null }),
      colours: pictures => services.runner.tool('pictures.colours', { pictures }),
      example: name => openExample(services, name),
      astray: (video, approved) => astray(services.files, video, approved),
    })
  ).filter(q => q.about.includes(values.only ?? ''));

  const tries = Number(values.tries ?? (block.kind === 'agent' && !thinking.ide ? 3 : 1)), started = Date.now();
  const rounds = await Promise.all(Array.from({ length: tries }, () => services.forgetfulRunner().runEach(block, questions.map(q => q.input), { redo: questions.map(q => q.redo) })));
  const refused = (r: EachResult<Ports>): boolean => !r.ok && r.thrown instanceof Unbilled;
  let passed = 0, unasked = 0, why = '';
  for (const [i, q] of questions.entries()) {
    const turned = rounds.map(r => r[i]!).filter(refused), asked = rounds.map(r => r[i]!).filter(r => !refused(r));
    // What was handed in is shown with its mistakes, so that nobody has to pay again to learn why.
    const mistakes = await Promise.all(asked.map(async r => {
      const found = r.ok ? await q.mistakes(r.outputs) : [r.error];
      return found.length && r.ok && r.draft !== undefined ? [...found, `  bài nộp: ${JSON.stringify(r.draft).slice(0, 900)}`] : found;
    }));
    const good = mistakes.filter(m => !m.length).length;
    passed += good;
    unasked += turned.length;
    for (const r of turned) if (!r.ok) why ||= r.error.split('\n')[0]!.slice(0, 200);
    if (good < asked.length) console.log(`${good ? `${good}/${asked.length}  ` : 'TRƯỢT'}  ${q.about}\n       ${[...new Set(mistakes.flat())].join('\n       ')}`);
  }
  const total = questions.length * tries;
  console.log(`${id}: đạt ${passed}/${total - unasked}${tries > 1 ? ` lượt (${questions.length} câu, mỗi câu ${tries} lần)` : ' câu'}, ${Math.round((Date.now() - started) / 1000)} giây${services.purse.spent ? `, ${services.purse.spent.toFixed(4)} USD` : ''}`);
  if (unasked) console.log(`CHƯA THI XONG: ${unasked} lượt chưa hỏi được. ${why}`);
  if (passed < total) process.exitCode = 1;
} finally {
  services.close();
}
