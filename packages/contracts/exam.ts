import type { AssetIndex } from './asset-index.ts';
import type { AssetSheet } from './asset-sheet.ts';
import type { CastingLock } from './casting.ts';
import type { LibraryFile } from './library-file.ts';
import type { SceneBrief, ScenePack } from './scene-pack.ts';
import type { CutDraft, FrameSet, MusicDraft, ScenePlan } from './scene-plan.ts';
import type { Scene } from './story-facts.ts';
import type { TimingLock } from './timing-lock.ts';
import type { SceneVideo } from './video.ts';

/** The scenes in `examples/`. */
export type ExampleName = 'bookshop' | 'school-gate';

/** What an exam may ask for. Blocks do not know each other, so the steps before the one examined are done for it. */
export interface ExamGiven {
  readonly files: LibraryFile[];
  /** What asset.index and asset.sheet make of a library file. */
  look(id: string): Promise<{ index: AssetIndex; sheet: AssetSheet }>;
  /** A scene of `examples/`, the bookshop unless named, with its cast taken from the described library. */
  example(name?: ExampleName): Promise<ExampleScene>;
}

/** One finished scene, up to a staging that a person looked at and found good. */
export interface ExampleScene {
  scene: Scene;
  casting: CastingLock;
  timing: TimingLock;
  pack: ScenePack;
  brief: SceneBrief;
  cuts: CutDraft[];
  music: MusicDraft;
  /** What scene.direct would hand on for this staging. */
  plan: ScenePlan;
  /** The frames of a staging, such as the good one with a mistake put in. */
  show(cuts: CutDraft[]): Promise<FrameSet>;
  /** The good staging as a video. */
  film(): Promise<SceneVideo>;
}
