import type { Mark, ScenePack, Taken } from '#contracts';
import type { Sketch, SketchByNumber } from './sketch.ts';

type Kind = 'pictures' | 'faces';
type Cast = ScenePack['cast'];
type Look = { picture?: number; face?: number | null };
type Named = { picture?: string; face?: string | null };

// A name in the library may promise another face than the one that is painted: "surprised" with angry brows. So the
// director never sees names. It picks a number off the pictures of cast.look, and here that becomes the name again.

/** Stands where a picture of a replaced asset was. No asset has it, so nothing can be handed in before a new one is chosen. */
export const GONE = '(tranh cũ)';

const assetOf = (cast: Cast, need: string | undefined): Taken | undefined => cast.find(c => c.need.id === need)?.asset;
const numberOf = (asset: Taken | undefined, kind: Kind, name: string): number => (asset?.[kind].findIndex(p => p.name === name) ?? -1) + 1;

/** Which picture a mark is on, as the director counts them. */
export const numberOfMark = ({ what, picture }: Mark, cast: Cast): number => numberOf(assetOf(cast, what), 'pictures', picture);

/** Which need somebody on a stage is played by. */
const whatOf = ({ stages }: { stages: { place: string; things: { name: string; what: string }[] }[] }, { who, place }: { who: string; place?: string }): string | undefined =>
  stages.filter(s => place === undefined || s.place === place).flatMap(s => s.things).find(t => t.name === who)?.what;

/** The sketch with names for the stage, and every number there is nothing for. */
export function named(told: SketchByNumber, cast: Cast): { sketch: Sketch; wrong: string[] } {
  const wrong: string[] = [];
  const nameOf = (need: string | undefined, kind: Kind, number: number, where: string): string => {
    const asset = assetOf(cast, need), found = asset?.[kind][number - 1];
    if (number === 0) return GONE;
    // Whoever is not in the scene at all is told apart, by the rules of a stage.
    if (asset && !found) wrong.push(`${where}: không có ${kind === 'faces' ? 'mặt' : 'hình'} số ${number}. ${asset[kind].length ? `Có từ 1 đến ${asset[kind].length}, xem bằng cast.look` : 'Mặt đã vẽ liền vào hình: để face là null'}`);
    return found?.name ?? `số ${number}`;
  };
  const look = <T extends Look>({ picture, face, ...rest }: T, need: string | undefined, where: string) => ({
    ...rest,
    ...(picture === undefined ? {} : { picture: nameOf(need, 'pictures', picture, where) }),
    ...(face === undefined ? {} : { face: face === null ? null : nameOf(need, 'faces', face, where) }),
  });
  const stages = told.stages.map(s => ({ ...s, placePicture: nameOf(s.place, 'pictures', s.placePicture, `${s.place}, placePicture`), things: s.things.map(t => look(t, t.what, `"${t.name}"`)) }));
  const actions = told.actions.map(a => look(a, whatOf(told, a), `hành động ${a.id}`));
  return { sketch: { ...told, stages, actions } as Sketch, wrong };
}

/** Anything that names a picture and a face, the way the director writes it. */
export const numbered = <T extends Named>({ picture, face, ...rest }: T, cast: Cast, what: string | undefined) => {
  const asset = assetOf(cast, what);
  return {
    ...rest,
    ...(picture === undefined ? {} : { picture: numberOf(asset, 'pictures', picture) }),
    ...(face === undefined ? {} : { face: face === null ? null : numberOf(asset, 'faces', face) }),
  };
};

export const byNumber = (sketch: Sketch, cast: Cast): SketchByNumber => ({
  ...sketch,
  stages: sketch.stages.map(s => ({ ...s, placePicture: numberOf(assetOf(cast, s.place), 'pictures', s.placePicture), things: s.things.map(t => numbered(t, cast, t.what)) })),
  actions: sketch.actions.map(a => numbered(a, cast, whatOf(sketch, a))),
}) as SketchByNumber;
