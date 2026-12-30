// npm run film -- <truyện.txt> --voice=<giọng> [--speed=1] [--series=<tên loạt phim>] [--usd=5 | --ide=<model name> | --agy=<model name> | --claude=<model name>]
// npm run film -- --example [--usd=2 | --ide=<model name> | --agy=<model name> | --claude=<model name>]
// Runs a story through the film flow as far as it can, to the end unless a scene has no place to be in, and then listens for remarks (BLUEPRINT 8.4).
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Flow, hashOf, type Step } from '#core';
import { CastingLock, Voice, type AddedAssets, type KeptAssets, type SceneState, type StorySource } from '#contracts';
import { ownAsset } from '#engine';
import { openGateRoom } from '../ui/server.ts';
import { showUser } from './browser.ts';
import { openExample } from './example.ts';
import { openServices, thinkingFrom, thinkingOptions } from './services.ts';
import { endingBefore, endingOf, endingsAfter, keptAfter, knownOf, type Endings } from './series.ts';
import { shelf } from './shelf.ts';
import { readStory } from './story-file.ts';

/** Frames of quiet after every beat, about a third of a second. */
const PAD = 10;

const { positionals, values } = parseArgs({ allowPositionals: true, options: { ...thinkingOptions, example: { type: 'boolean' }, voice: { type: 'string' }, speed: { type: 'string' }, series: { type: 'string' } } });
const [path] = positionals;
if (!values.example === !path || (path && !values.voice)) throw Error('Cách dùng: npm run film -- <truyện.txt> --voice=<giọng>, hoặc npm run film -- --example. Thêm --usd=<trần chi phí>, --ide=<tên model trong IDE>, --agy=<model của Antigravity> hoặc --claude=<model của Claude>');

const flow = new Flow(JSON.parse(readFileSync(new URL(`../../flows/${values.example ? 'scene' : 'film'}.flow.json`, import.meta.url), 'utf8')), shelf);
const thinking = thinkingFrom(values), services = await openServices(thinking), { runner, files, purse } = services;
let room: Awaited<ReturnType<typeof openGateRoom>> | undefined;
try {
  const given: Record<string, unknown> = values.example ? await exampleOf() : { source: readStory(path!), voice: await heard(values.voice!, Number(values.speed ?? 1)) };
  const film = { id: hashOf({ flow: flow.id, given }), title: values.example ? 'Cảnh mẫu tiệm sách' : (given as { source: { title: string } }).source.title };
  const memory = services.store.memoryOf(film.id), added = (): AddedAssets => memory.recall('ảnh thêm') ?? [];
  // An episode goes on from what the series had when it was first run, or every later episode would change it.
  const series = values.series?.trim() ? services.store.memoryOf(`loạt ${values.series.trim().normalize('NFC').toLowerCase()}`) : undefined, shared = (): KeptAssets => series?.recall('tranh') ?? [], endings = (): Endings => series?.recall('cuối tập') ?? [];
  if (series && !memory.recall('tập trước')) memory.remember('tập trước', shared()), memory.remember('cuối tập trước', endingBefore(endings(), film.title));
  // Undefined for an episode from before endings were kept: nobody knows its place among the others.
  const kept: KeptAssets = series ? memory.recall('tập trước') : [], left: SceneState | null | undefined = series ? memory.recall('cuối tập trước') : null;
  if (kept.length) (given.source as StorySource).known = knownOf(kept);
  if (series) console.log(kept.length ? `Loạt phim "${values.series!.trim()}": dùng lại ${kept.map(k => k.name).join(', ')}.${left?.places.length ? ` Cảnh đầu nối từ cuối tập trước, ở ${left.places.map(p => kept.find(k => k.need === p.place)?.name ?? p.place).join(', ')}.` : ''}` : `Loạt phim "${values.series!.trim()}" chưa có tập nào. Tranh của tập này sẽ được nhớ cho tập sau.`);
  let casting: CastingLock | undefined, fresh = false;
  const pictures = {
    added: () => new Map(added().map(a => [a.need, a.asset.pictures[0]!.picture])),
    async add(id: string, bytes: Uint8Array | null) {
      const need = casting?.choices.find(c => c.need.id === id)?.need;
      if (!need) throw Error('Chưa chọn xong tài nguyên, hãy thử lại sau');
      const asset = bytes && (await ownAsset(files, need, bytes));
      memory.remember('ảnh thêm', [...added().filter(a => a.need !== id), ...(asset ? [{ need: id, asset }] : [])]);
      fresh = true;
    },
  };
  room = await openGateRoom({ files, store: services.store, now: { pictures, runner, film: film.id, title: film.title, drawn: flow.drawn, desk: services.desk, called: thinking.called } });
  runner.note('film', flow.id, film);
  // The browser gets the way in directly. Printing it would show it to whoever reads this window, an IDE too.
  showUser(room.door);
  console.log('Trang phim đã mở trong trình duyệt. Ctrl+C để dừng, chạy lại lệnh này thì đi tiếp từ chỗ đang dở.');
  if (thinking.usd === undefined && thinking.ide === undefined) console.log('Không có --usd, --ide, --agy hay --claude: chỉ dùng lại việc đã làm, không gọi model nào.');
  for (;;) {
    const sofar = new Map<string, Step>();
    fresh = false;
    const { done, steps } = await flow.run(runner, { ...given, ...(!values.example && { added: added(), kept, before: left ?? null }) }, step => {
      sofar.set(step.at, step);
      if (step.at === 'join' && step.state === 'done') casting = step.outputs!.casting as CastingLock;
      room!.show([...sofar.values()], true);
      if (step.state === 'failed') console.log(`HỎNG  ${step.at}: ${step.error}`);
    }, { memory, hold: () => fresh });
    // A picture came while a scene was being made. It goes in now, before the next one.
    if (fresh) continue;
    room.show(steps, false);
    if (done) {
      if (series && casting) series.remember('tranh', keptAfter(shared(), casting));
      const ending = endingOf(steps);
      if (series && ending && left !== undefined) series.remember('cuối tập', endingsAfter(endings(), film.title, ending));
      const last = Object.values(steps.at(-1)!.outputs!)[0] as { file?: string };
      console.log(`Xong${purse.spent ? `, ${purse.spent.toFixed(4)} USD` : ''}.${last.file ? ` Video: ${files.pathOf(last.file)}` : ''}`);
      // The page still shows the film, and the user may still change their mind there.
      console.log('Muốn sửa cảnh nào thì bấm vào cảnh đó trên trang. Đóng trang thì lệnh tự dừng.');
      if (await Promise.race([room.decided().then(() => false), room.left().then(() => true)])) break;
      continue;
    }
    console.log(`Chờ bạn trên trang: ${steps.filter(s => s.state === 'waiting').map(s => s.at).join(', ') || 'có việc hỏng'}`);
    await room.decided();
  }
} finally {
  room?.close();
  services.close();
}

/** A wrong name or a service that is down shows now, before any model is paid. */
async function heard(id: string, speed: number): Promise<Voice> {
  const voice = Voice.schema.safeParse({ id, speed, pad: PAD });
  if (!voice.success) throw Error('--voice phải có dạng capcut.mai hay edge.vi-VN-HoaiMyNeural, --speed từ 0.5 tới 2');
  await runner.tool('voice.speak', { text: 'Xin chào.', voice: id, speed });
  return voice.data;
}

async function exampleOf(): Promise<Record<string, unknown>> {
  const { scene, casting, timing } = await openExample(services);
  return { scene, casting, timing, before: null };
}
