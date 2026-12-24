// npm run film -- <truyện.txt> --voice=<giọng> [--speed=1] [--usd=5 | --ide=<model name> | --agy=<model name>]
// npm run film -- --example [--usd=2 | --ide=<model name> | --agy=<model name>]
// Runs a story through the film flow as far as it can, and waits at every gate for the user (BLUEPRINT 8.4).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Flow, type Step } from '#core';
import { Voice } from '#contracts';
import { openGateRoom } from '../ui/server.ts';
import { openExample } from './example.ts';
import { openServices, thinkingFrom, thinkingOptions } from './services.ts';
import { shelf } from './shelf.ts';
import { readStory } from './story-file.ts';

/** Frames of quiet after every beat, about a third of a second. */
const PAD = 10;

const { positionals, values } = parseArgs({ allowPositionals: true, options: { ...thinkingOptions, example: { type: 'boolean' }, voice: { type: 'string' }, speed: { type: 'string' } } });
const [path] = positionals;
if (!values.example === !path || (path && !values.voice)) throw Error('Cách dùng: npm run film -- <truyện.txt> --voice=<giọng>, hoặc npm run film -- --example. Thêm --usd=<trần chi phí>, --ide=<tên model trong IDE> hoặc --agy=<model của Antigravity>');

const flow = new Flow(JSON.parse(readFileSync(new URL(`../../flows/${values.example ? 'scene' : 'film'}.flow.json`, import.meta.url), 'utf8')), shelf);
const thinking = thinkingFrom(values), services = await openServices(thinking), { runner, files, purse } = services;
const room = await openGateRoom(runner, files);
try {
  const given = values.example ? await exampleOf() : { source: readStory(path!), voice: await heard(values.voice!, Number(values.speed ?? 1)) };
  // The browser gets the way in directly. Printing it would show it to whoever reads this window, an IDE too.
  showUser(room.door);
  console.log('Trang duyệt đã mở trong trình duyệt. Ctrl+C để dừng, chạy lại lệnh này thì đi tiếp từ chỗ đang dở.');
  if (thinking.usd === undefined && thinking.ide === undefined) console.log('Không có --usd, --ide hay --agy: chỉ dùng lại việc đã làm, không gọi model nào.');
  for (;;) {
    const sofar = new Map<string, Step>();
    const { done, steps } = await flow.run(runner, given, step => {
      sofar.set(step.at, step);
      room.show([...sofar.values()], true);
      if (step.state === 'failed') console.log(`HỎNG  ${step.at}: ${step.error}`);
    });
    room.show(steps, false);
    if (done) {
      const last = Object.values(steps.at(-1)!.outputs!)[0] as { file?: string };
      console.log(`Xong${purse.spent ? `, ${purse.spent.toFixed(4)} USD` : ''}.${last.file ? ` Video: ${files.pathOf(last.file)}` : ''}`);
      // The page still shows the film, and the user may still change their mind there.
      console.log('Đóng trang duyệt thì lệnh tự dừng.');
      if (await Promise.race([room.decided().then(() => false), room.left().then(() => true)])) break;
      continue;
    }
    console.log(`Chờ bạn trên trang duyệt: ${steps.filter(s => s.state === 'waiting').map(s => s.at).join(', ') || 'có việc hỏng'}`);
    await room.decided();
  }
} finally {
  room.close();
  services.close();
}

/** A wrong name or a service that is down shows now, before any model is paid. */
async function heard(id: string, speed: number): Promise<Voice> {
  const voice = Voice.schema.safeParse({ id, speed, pad: PAD });
  if (!voice.success) throw Error('--voice phải có dạng edge.vi-VN-HoaiMyNeural, --speed từ 0.5 tới 2');
  await runner.tool('voice.speak', { text: 'Xin chào.', voice: id, speed });
  return voice.data;
}

async function exampleOf(): Promise<Record<string, unknown>> {
  const { scene, casting, timing } = await openExample(services);
  return { scene, casting, timing, before: null };
}

function showUser(url: string): void {
  const [program, ...args] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(program!, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Không mở được trình duyệt trên máy này.')).unref();
}
