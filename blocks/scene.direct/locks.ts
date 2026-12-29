import type { Feedback } from '#core';
import type { ScenePack } from '#contracts';
import { beatOf, GONE, type Sketch, type TimedCut } from '#sketch';
import type { Draft } from './rules.ts';

type Cast = ScenePack['cast'];
/** Which card plays each need. */
export const cardsOf = (cast: Cast): Record<string, string> => Object.fromEntries(cast.map(c => [c.need.id, c.asset.card.id]));

/** The needs somebody else plays now than when the draft was written. */
export const recast = ({ cast: then }: Pick<Draft, 'cast'>, cast: Cast): string[] =>
  Object.entries(cardsOf(cast)).filter(([need, card]) => then[need] !== undefined && then[need] !== card).map(([need]) => need);

/** The needs that nothing played when the draft was written, with the beats that want them seen. A draft that names no cast says nothing about that. */
export const newcomers = ({ cast: then }: Pick<Draft, 'cast'>, { cast, scene }: ScenePack): { need: string; beats: string[] }[] =>
  Object.keys(then).length ? cast.filter(c => then[c.need.id] === undefined).map(({ need: { id } }) => ({ need: id, beats: scene.beats.filter(b => b.mustSee.some(m => m.uses.includes(id))).map(b => b.id) })) : [];

/** The sketch with every look of those needs taken out, and all that was arranged around them left as it was. */
export function undressed<S extends Sketch>(sketch: S, needs: string[], cast: Cast): S {
  const faceOf = (need: string) => (cast.some(c => c.need.id === need && c.asset.faces.length) ? GONE : null);
  const playedBy = (who: string, place?: string) => sketch.stages.filter(s => place === undefined || s.place === place).flatMap(s => s.things).find(t => t.name === who)?.what ?? '';
  return {
    ...sketch,
    stages: sketch.stages.map(s => ({ ...s, ...(needs.includes(s.place) && { placePicture: GONE }), things: s.things.map(t => (needs.includes(t.what) ? { ...t, picture: GONE, face: faceOf(t.what) } : t)) })),
    actions: sketch.actions.map(a => {
      const what = playedBy(a.who, a.place);
      return needs.includes(what) ? { ...a, ...(a.picture !== undefined && { picture: GONE }), ...(a.face !== undefined && { face: faceOf(what) }) } : a;
    }),
    marks: sketch.marks.filter(m => !needs.includes(m.what)),
  };
}

export const isUndressed = ({ placePicture, things }: Pick<TimedCut, 'placePicture' | 'things'>): boolean =>
  placePicture === GONE || things.some(t => [t.picture, t.face, ...t.steps.flatMap(s => [s.picture, s.face])].includes(GONE));

/**
 * The cuts that remarks are about: the one they are pinned to, or all of a beat, and every cut their words name. The page
 * shows the user "cut 3.1" for b3.1. A remark on a thing is about every cut that has it, and one that names nothing is about them all.
 */
export function meantBy(notes: readonly Feedback[], cuts: { id: string; place: string; things: { what: string }[] }[]): Set<string> {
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
