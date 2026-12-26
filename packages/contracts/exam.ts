import type { AssetIndex } from './asset-index.ts';
import type { AssetSheet } from './asset-sheet.ts';
import type { CastingLock, Cutout, Taken } from './casting.ts';
import type { FaceSheet } from './faces.ts';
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
  /** What asset.index makes of a library file. */
  index(id: string): Promise<AssetIndex>;
  /** What asset.index and asset.sheet make of it. */
  look(id: string): Promise<{ index: AssetIndex; sheet: AssetSheet }>;
  /** The pictures of one set of its faces. */
  faces(id: string, set: string): Promise<FaceSheet>;
  /** One card of the described library, cut out. */
  cut(card: string): Promise<Taken>;
  /** The main colours of some pictures together, the largest first. */
  colours(pictures: Cutout[]): Promise<{ hex: string; share: number }[]>;
  /** A scene of `examples/`, the bookshop unless named, with its cast taken from the described library. */
  example(name?: ExampleName): Promise<ExampleScene>;
  /** Frames of a video that do not show what was approved for them, in words. */
  astray(video: string, approved: Approved[]): Promise<string[]>;
}

/** What frame `frame` of a video, counted from 0, has to show. */
export interface Approved {
  cut: string;
  frame: number;
  picture: string;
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
  /** The good staging as a video, and what the middle and the last frame of every cut have to look like in it. */
  film(): Promise<SceneVideo>;
  approved(): Promise<Approved[]>;
}
