import type { Feedback } from '#core';
import type { CutDraft, Mark, ScenePack, Thing } from '#contracts';
import { beatOf, type Draft } from './rules.ts';

/** Stands where a picture of a replaced asset was. No asset has it, so the cut cannot be handed in before a new one is chosen. */
const GONE = '(tranh cũ)';

type Cast = ScenePack['cast'];
/** Which card plays each need. */
export const cardsOf = (cast: Cast): Record<string, string> => Object.fromEntries(cast.map(c => [c.need.id, c.asset.card.id]));

/** The needs somebody else plays now than when the draft was written. */
export const recast = ({ cast: then }: Pick<Draft, 'cast'>, cast: Cast): string[] =>
  Object.entries(cardsOf(cast)).filter(([need, card]) => then[need] !== undefined && then[need] !== card).map(([need]) => need);

/** The draft with every look of those needs taken out, and all that was arranged around them left as it was. */
export function undressed({ cuts, marks }: Pick<Draft, 'cuts' | 'marks'>, needs: string[], cast: Cast): { cuts: CutDraft[]; marks: Mark[] } {
  const hasFaces = (need: string) => cast.some(c => c.need.id === need && c.asset.faces.length);
  const strip = (t: Thing): Thing => ({
    ...t, picture: GONE, face: hasFaces(t.what) ? GONE : null,
    steps: t.steps.map(({ picture, face, ...rest }) => ({ ...rest, ...(picture !== undefined && { picture: GONE }), ...(face !== undefined && { face: hasFaces(t.what) ? GONE : null }) })),
  });
  return {
    cuts: cuts.map(c => ({ ...c, ...(needs.includes(c.place) && { placePicture: GONE }), things: c.things.map(t => (needs.includes(t.what) ? strip(t) : t)) })),
    marks: marks.filter(m => !needs.includes(m.what)),
  };
}

export const isUndressed = ({ placePicture, things }: CutDraft): boolean =>
  placePicture === GONE || things.some(t => [t.picture, t.face, ...t.steps.flatMap(s => [s.picture, s.face])].includes(GONE));

/**
 * The cuts that remarks are about: the one they are pinned to, or all of a beat, and every cut their words name. The page
 * shows the user "cut 3.1" for b3.1. A remark on a thing is about every cut that has it, and one that names nothing is about them all.
 */
export function meantBy(notes: readonly Feedback[], cuts: CutDraft[]): Set<string> {
  const all = cuts.map(c => c.id), of = (beat: string) => all.filter(id => beatOf(id) === beat);
  return new Set(notes.flatMap(({ about, text }) => {
    const pinned = about === null ? [] : all.includes(about) ? [about] : of(beatOf(about));
    const named = [...text.matchAll(/\b(?:b|cut )(\d+\.\d+)/g)].map(m => `b${m[1]}`).filter(id => all.includes(id));
    if (pinned.length || named.length) return [...pinned, ...named];
    const beats = [...text.matchAll(/\bb\d+/g)].flatMap(m => of(m[0]));
    if (beats.length) return beats;
    const having = cuts.filter(c => c.place === about || c.things.some(t => t.what === about)).map(c => c.id);
    return having.length ? having : all;
  }));
}
