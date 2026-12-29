// What the episodes of one series share: whoever and whatever has a picture keeps it (BLUEPRINT 7.3).
import type { CastingLock, KeptAssets, StorySource } from '#contracts';

/** Everything the series has a picture of once this episode is done. What was cast last stands, so a change of mind goes on into the next one. */
export function keptAfter(kept: KeptAssets, { choices }: CastingLock): KeptAssets {
  const now = new Map(kept.map(k => [k.need, k]));
  for (const { need, asset } of choices) if (asset) now.set(need.id, { need: need.id, kind: need.kind, name: need.name, looks: need.looks, asset });
  return [...now.values()];
}

/** The same without the pictures, for whoever reads the next story. */
export const knownOf = (kept: KeptAssets): NonNullable<StorySource['known']> => kept.map(({ need, kind, name, looks }) => ({ id: need, kind, name, looks }));
