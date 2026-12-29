// What the episodes of one series share: whoever and whatever has a picture keeps it, and an episode starts where the one before it ended (BLUEPRINT 7.3).
import type { Step } from '#core';
import type { CastingLock, KeptAssets, SceneState, StorySource } from '#contracts';

/** Everything the series has a picture of once this episode is done. What was cast last stands, so a change of mind goes on into the next one. */
export function keptAfter(kept: KeptAssets, { choices }: CastingLock): KeptAssets {
  const now = new Map(kept.map(k => [k.need, k]));
  for (const { need, asset } of choices) if (asset) now.set(need.id, { need: need.id, kind: need.kind, name: need.name, looks: need.looks, asset });
  return [...now.values()];
}

/** The same without the pictures, for whoever reads the next story. */
export const knownOf = (kept: KeptAssets): NonNullable<StorySource['known']> => kept.map(({ need, kind, name, looks }) => ({ id: need, kind, name, looks }));

/** How each episode of a series ended, in the order they were first made. */
export type Endings = { title: string; state: SceneState }[];

/** Where everybody stood when the last scene ended, as if in a scene before the first. Whom it left behind in another place is long gone from there. */
export function endingOf(steps: readonly Step[]): SceneState | null {
  const last = steps.findLast(s => /^scene\/.+\/direct$/.test(s.at)), state = last?.outputs?.state as SceneState | undefined;
  return state ? { marks: state.marks, places: state.places.filter(p => p.scene === last!.at.split('/')[1]).map(p => ({ ...p, scene: 'S00' })) } : null;
}

export const endingsAfter = (all: Endings, title: string, state: SceneState): Endings =>
  all.some(e => e.title === title) ? all.map(e => (e.title === title ? { title, state } : e)) : [...all, { title, state }];

/** How the episode before this one ended. One that is made again does not go on from itself. */
export function endingBefore(all: Endings, title: string): SceneState | null {
  const mine = all.findIndex(e => e.title === title);
  return (mine < 0 ? all.at(-1) : all[mine - 1])?.state ?? null;
}
