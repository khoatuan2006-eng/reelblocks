import { CutDraft, FPS, type Approved, type CastingLock, type ExampleName, type ExampleScene, type Taken, type TimingLock } from '#contracts';
import { timed } from '#sketch';
import { framesOf, planOf } from '../../blocks/scene.direct/bench.ts';
import scenePack from '../../blocks/scene.pack/block.ts';
import sceneRender from '../../blocks/scene.render/block.ts';
import bookshop from '../../examples/bookshop.json' with { type: 'json' };
import schoolGate from '../../examples/school-gate.json' with { type: 'json' };
import type { Services } from './services.ts';

const examples = { bookshop, 'school-gate': schoolGate } satisfies Record<ExampleName, unknown>;

/** Builds an example scene. `voices` are recordings of its beats, in order; without them somebody hums. */
export async function openExample({ runner, files }: Services, name: ExampleName = 'bookshop', voices: (Uint8Array | undefined)[] = []): Promise<ExampleScene> {
  const example = examples[name], { scene, music } = example as Pick<ExampleScene, 'scene' | 'music'>, read = example.beats as Omit<TimingLock['beats'][number], 'file'>[];
  const choices = await Promise.all(
    (example.cast as { need: CastingLock['choices'][number]['need']; card: string }[]).map(async ({ need, card }) => ({ need, asset: await runner.tool<Taken>('assets.cut', { card, faces: null }), why: 'chọn tay cho cảnh mẫu', mend: null, before: null, passed: [] })),
  );
  const casting: CastingLock = { choices, gaps: [], nowhere: [], remarks: [] };
  const beats = read.map((b, i) => ({ ...b, file: voices[i] ? files.put(voices[i], 'mp3') : files.put(hum(b.sound / FPS), 'wav') }));
  const timing: TimingLock = { scene: scene.id, fps: FPS, voice: { id: 'none.example', speed: 1, pad: 0 }, beats, frames: beats.reduce((sum, b) => sum + b.frames, 0) };
  const { pack, brief } = (await runner.run(scenePack, { scene, casting, timing })).outputs;
  // A place has one picture, named by whoever described it.
  const cuts = example.cuts.map(c => CutDraft.parse({ ...c, placePicture: choices.find(x => x.need.id === c.place)!.asset.pictures[0]!.name }));
  const plan = await planOf(runner, { cuts: timed(cuts, pack), marks: [], music }, pack);
  const show = (cuts: CutDraft[]) => framesOf(runner, { cuts: timed(cuts, pack), marks: [] }, pack);
  const approved = async (): Promise<Approved[]> => {
    let from = 0;
    return (await show(cuts)).cuts.flatMap(({ cut, shots }, i) => {
      const start = from, { frames } = plan.cuts[i]!;
      from += frames;
      return shots.filter(s => s.moment === 0.5 || s.moment === 1).map(({ moment, picture }) => ({ cut, frame: start + Math.round(moment * (frames - 1)), picture }));
    });
  };
  return { scene, casting, timing, pack, brief, cuts, music, plan, show, approved, film: async () => (await runner.run(sceneRender, { pack, plan })).outputs.video };
}

/** Something to hear for as long as a voice would speak: a WAV of a low note that swells with every syllable. */
export function hum(seconds: number): Uint8Array {
  const rate = 24000, count = Math.round(seconds * rate), wav = Buffer.alloc(44 + 2 * count);
  wav.write('RIFF', 0), wav.writeUInt32LE(36 + 2 * count, 4), wav.write('WAVEfmt ', 8), wav.writeUInt32LE(16, 16), wav.writeUInt16LE(1, 20), wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24), wav.writeUInt32LE(2 * rate, 28), wav.writeUInt16LE(2, 32), wav.writeUInt16LE(16, 34), wav.write('data', 36), wav.writeUInt32LE(2 * count, 40);
  for (let i = 0; i < count; i++) {
    const t = i / rate, swell = Math.abs(Math.sin(Math.PI * 4 * t));
    wav.writeInt16LE(Math.round(6000 * swell * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 720 * t))), 44 + 2 * i);
  }
  return wav;
}
