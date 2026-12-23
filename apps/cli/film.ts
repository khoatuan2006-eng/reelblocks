// npm run film -- <truyện.txt> --voice=<giọng> [--speed=1] [--usd=5 | --ide=<model name>]
// npm run film -- --example [--usd=2 | --ide=<model name>]
// Runs a story through the film flow as far as it can, and waits at every gate for the user (BLUEPRINT 8.4).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Flow, type BlockShelf, type Contract, type Step } from '#core';
import type { StorySource, Voice } from '#contracts';
import assetCast from '../../blocks/asset.cast/block.ts';
import castingJoin from '../../blocks/casting.join/block.ts';
import gate from '../../blocks/gate.approve/block.ts';
import sceneDirect from '../../blocks/scene.direct/block.ts';
import scenePack from '../../blocks/scene.pack/block.ts';
import sceneRender from '../../blocks/scene.render/block.ts';
import sceneReview from '../../blocks/scene.review/block.ts';
import videoRender from '../../blocks/video.render/block.ts';
import { openGateRoom } from '../ui/server.ts';
import { openExample } from './example.ts';
import { openServices, thinkingFrom, thinkingOptions } from './services.ts';

const shelf: BlockShelf = {
  'gate.approve': ({ item, ...show }) => gate(item as Contract, show),
  'asset.cast': assetCast, 'casting.join': castingJoin, 'scene.pack': scenePack, 'scene.direct': sceneDirect,
  'scene.review': sceneReview, 'scene.render': sceneRender, 'video.render': videoRender,
};

const { positionals, values } = parseArgs({ allowPositionals: true, options: { ...thinkingOptions, example: { type: 'boolean' }, voice: { type: 'string' }, speed: { type: 'string' } } });
const [path] = positionals;
if (!values.example === !path || (path && !values.voice)) throw Error('Cách dùng: npm run film -- <truyện.txt> --voice=<giọng>, hoặc npm run film -- --example. Thêm --usd=<trần chi phí> hoặc --ide=<tên model trong IDE>');

const flow = new Flow(JSON.parse(readFileSync(new URL(`../../flows/${values.example ? 'scene' : 'film'}.flow.json`, import.meta.url), 'utf8')), shelf);
const services = await openServices(thinkingFrom(values)), { runner, files, purse } = services;
const room = await openGateRoom(runner, files);
try {
  const given = values.example ? await exampleOf() : { source: { title: basename(path!, extname(path!)), text: readFileSync(resolve(path!), 'utf8') } satisfies StorySource, voice: { id: values.voice!, speed: Number(values.speed ?? 1), pad: 4 } satisfies Voice };
  // The browser gets the way in directly. Printing it would show it to whoever reads this window, an IDE too.
  showUser(room.door);
  console.log('Trang duyệt đã mở trong trình duyệt. Ctrl+C để dừng, chạy lại lệnh này thì đi tiếp từ chỗ đang dở.');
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
      break;
    }
    console.log(`Chờ bạn trên trang duyệt: ${steps.filter(s => s.state === 'waiting').map(s => s.at).join(', ') || 'có việc hỏng'}`);
    await room.decided();
  }
} finally {
  room.close();
  services.close();
}

async function exampleOf(): Promise<Record<string, unknown>> {
  const { scene, casting, timing } = await openExample(services);
  return { scene, casting, timing, before: null };
}

function showUser(url: string): void {
  const [program, ...args] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(program!, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Không mở được trình duyệt trên máy này.')).unref();
}
