import { CutDraft, FPS, type CastingLock, type ExampleScene, type Taken, type TimingLock } from '#contracts';
import { framesOf } from '../../blocks/scene.direct/bench.ts';
import scenePack from '../../blocks/scene.pack/block.ts';
import example from '../../examples/bookshop.json' with { type: 'json' };
import type { Services } from './services.ts';

/** Builds the example scene. `voices` are recordings of its beats, in order; without them it is silent. */
export async function openExample({ runner, files }: Services, voices: (Uint8Array | undefined)[] = []): Promise<ExampleScene> {
  const { scene, music } = example as Pick<ExampleScene, 'scene' | 'music'>;
  const choices = await Promise.all(
    (example.cast as { need: CastingLock['choices'][number]['need']; card: string }[]).map(async ({ need, card }) => ({ need, asset: await runner.tool<Taken>('assets.cut', { card, faces: null }), why: 'chọn tay cho cảnh mẫu', passed: [] })),
  );
  const casting: CastingLock = { choices, gaps: [], remarks: [] };
  const beats = example.beats.map((b, i) => ({ ...b, file: files.put(voices[i] ?? Buffer.from(`không có tiếng ${b.beat}`), 'mp3') }));
  const timing: TimingLock = { scene: scene.id, fps: FPS, voice: { id: 'none.example', speed: 1, pad: 0 }, beats, frames: beats.reduce((sum, b) => sum + b.frames, 0) };
  const { pack, brief } = (await runner.run(scenePack, { scene, casting, timing })).outputs;
  // A place has one picture, named by whoever described it.
  const cuts = example.cuts.map(c => CutDraft.parse({ ...c, placePicture: choices.find(x => x.need.id === c.place)!.asset.pictures[0]!.name }));
  return { scene, casting, timing, pack, brief, cuts, music, show: cuts => framesOf(runner, cuts, pack) };
}
