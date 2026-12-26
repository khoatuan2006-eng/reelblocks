import { CutDraft, type CutByNumber, type Mark, type ScenePack, type Taken } from '#contracts';

type Kind = 'pictures' | 'faces';
type Cast = ScenePack['cast'];

// A name in the library may promise another face than the one that is painted: "surprised" with angry brows. So the
// director never sees names. It picks a number off the pictures of cast.look, and here that becomes the name again.

const assetOf = (cast: Cast, need: string): Taken | undefined => cast.find(c => c.need.id === need)?.asset;
const numberOf = (asset: Taken | undefined, kind: Kind, name: string): number => (asset?.[kind].findIndex(p => p.name === name) ?? -1) + 1;

/** Which picture a mark is on, as the director counts them. */
export const numberOfMark = ({ what, picture }: Mark, cast: Cast): number => numberOf(assetOf(cast, what), 'pictures', picture);

/** The cut with names for the stage, and every number there is nothing for. */
export function named(cut: CutByNumber, cast: Cast): { cut: CutDraft; wrong: string[] } {
  const wrong: string[] = [];
  const nameOf = (need: string, kind: Kind, number: number, where: string): string => {
    const asset = assetOf(cast, need), found = asset?.[kind][number - 1];
    // Whoever is not in the scene at all is told apart, by the rules of a cut.
    if (asset && !found) wrong.push(`${where}: không có ${kind === 'faces' ? 'mặt' : 'hình'} số ${number}. ${asset[kind].length ? `Có từ 1 đến ${asset[kind].length}, xem bằng cast.look` : 'Mặt đã vẽ liền vào hình: để face là null'}`);
    return found?.name ?? `số ${number}`;
  };
  const look = <T extends { picture?: number; face?: number | null }>({ picture, face, ...rest }: T, need: string, where: string) => ({
    ...rest,
    ...(picture === undefined ? {} : { picture: nameOf(need, 'pictures', picture, where) }),
    ...(face === undefined ? {} : { face: face === null ? null : nameOf(need, 'faces', face, where) }),
  });
  const things = cut.things.map(t => ({ ...look(t, t.what, `"${t.name}"`), steps: t.steps.map(s => look(s, t.what, `"${t.name}"`)) }));
  return { cut: { ...cut, placePicture: nameOf(cut.place, 'pictures', cut.placePicture, 'placePicture'), things } as CutDraft, wrong };
}

/** Anything that names a picture and a face, the way the director wrote it. */
export const numbered = <T extends { what: string; picture: string; face: string | null }>(thing: T, cast: Cast) => {
  const asset = assetOf(cast, thing.what);
  return { ...thing, picture: numberOf(asset, 'pictures', thing.picture), face: thing.face === null ? null : numberOf(asset, 'faces', thing.face) };
};

export const cutNumbered = (cut: CutDraft, cast: Cast): CutByNumber => ({
  ...cut,
  placePicture: numberOf(assetOf(cast, cut.place), 'pictures', cut.placePicture),
  things: cut.things.map(t => ({
    ...numbered(t, cast),
    steps: t.steps.map(({ picture, face, ...rest }) => ({
      ...rest,
      ...(picture === undefined ? {} : { picture: numberOf(assetOf(cast, t.what), 'pictures', picture) }),
      ...(face === undefined ? {} : { face: face === null ? null : numberOf(assetOf(cast, t.what), 'faces', face) }),
    })),
  })),
});
