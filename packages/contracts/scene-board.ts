import { z } from 'zod';
import { contract, type Of } from '#core';
import type { ScenePack } from './scene-pack.ts';
import { CutId } from './scene-plan.ts';
import { NeedId, SceneId } from './story-facts.ts';
import { FPS, secondOf, spoken } from './timing-lock.ts';

const Text = z.string().trim().min(1);
const Spot = z.number().min(-4000).max(8000);
/** Names a thing on stage, the same through the whole scene. Written like the id of a need. */
const Name = NeedId;

const Stood = z.object({
  name: Name,
  what: NeedId,
  /** One of the names the asset gives its pictures. */
  picture: Text,
  /** Where a role puts its feet, or the centre of a prop, in the place. Outside of it: not there yet. */
  x: Spot,
  y: Spot,
  /** Height of a role standing upright, or the longer side of a prop. */
  size: z.number().min(4).max(6000),
  mirror: z.boolean().default(false),
  /** Name of the thing that holds it, which it goes along with. */
  on: Name.nullable().default(null),
});

export const BoardCut = z.object({
  id: CutId,
  /** The word of its beat it starts with, counted from 1. It lasts until the next cut. */
  from: z.number().int().min(1),
  place: NeedId,
  view: z.enum(['wide', 'medium', 'close', 'detail']),
  /** Names of what the viewer has to look at. Nobody: the place itself. */
  on: z.array(Name).max(8),
  tells: Text,
  /** In words: whoever stages the cut finds the face for it. */
  feels: z.array(z.object({ who: Name, what: Text })).max(8).default([]),
  /** Who has gone where when the cut is over. */
  moves: z.array(z.object({ who: Name, x: Spot, y: Spot })).max(8).default([]),
});
export type BoardCut = z.infer<typeof BoardCut>;

/** How things stand when the scene first comes to a place, from the back to the front. */
export const Layout = z.object({ place: NeedId, picture: Text, things: z.array(Stood).max(24) });
export type Layout = z.infer<typeof Layout>;

/** What the lead director writes. */
export const BoardDraft = z.object({
  /** Where the scene comes from and where it goes. */
  idea: Text,
  places: z.array(Layout).min(1, 'chưa bố trí nơi nào'),
  cuts: z.array(BoardCut).min(1, 'chưa có cut nào'),
});
export type BoardDraft = z.infer<typeof BoardDraft>;
/** What the lead director wants of a scene, before anybody stages it. */
export const SceneBoard = contract('SceneBoard', 1, BoardDraft.extend({ scene: SceneId }));
export type SceneBoard = Of<typeof SceneBoard>;

const Note = z.object({
  cut: CutId.nullable(),
  /** wrong: the cut does not tell what it is there for. better: it could be nicer. */
  weight: z.enum(['wrong', 'better']),
  /** What is really in the picture there. */
  sees: Text,
  wants: Text,
});
export const NotesDraft = z.object({ notes: z.array(Note).max(12) });
/** What the lead director says to the staged frames. */
export const DirectorNotes = contract('DirectorNotes', 1, NotesDraft.extend({ scene: SceneId }));
export type DirectorNotes = Of<typeof DirectorNotes>;

/** The words of a quote, each with the place of its first letter. A pause lies before an opening mark, not after it. */
export const wordsOf = (quote: string): { word: string; letter: number }[] =>
  [...spoken(quote).matchAll(/\S+/g)].map(({ 0: word, index }) => ({ word, letter: index + Math.max(0, word.search(/[\p{L}\p{N}]/u)) }));

/** Frames of every cut, and the words heard over it. A beat's first cut also has the quiet before the voice. */
export function boardFrames(cuts: readonly Pick<BoardCut, 'id' | 'from'>[], { scene, timing }: Pick<ScenePack, 'scene' | 'timing'>): Map<string, { frames: number; heard: string }> {
  return new Map(scene.beats.flatMap(({ id, quote }) => {
    const read = timing.beats.find(b => b.beat === id)!, words = wordsOf(quote), mine = cuts.filter(c => c.id.startsWith(`${id}.`)).sort((a, b) => a.from - b.from);
    const starts = mine.map(({ from }, i) => (i === 0 ? 0 : from > words.length ? read.frames : Math.min(read.frames, Math.floor(read.before + secondOf(read, quote, words[from - 1]!.letter) * FPS))));
    return mine.map(({ id, from }, i): [string, { frames: number; heard: string }] => [id, {
      frames: (starts[i + 1] ?? read.frames) - starts[i]!,
      heard: words.slice(i === 0 ? 0 : from - 1, mine[i + 1] ? mine[i + 1]!.from - 1 : undefined).map(w => w.word).join(' '),
    }]);
  }));
}
