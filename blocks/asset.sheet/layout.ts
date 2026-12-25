import type { DrawCell } from '#assets';
import type { AssetIndex, LayerRef, SheetCell } from '#contracts';

type Index = Extract<AssetIndex, { status: 'ok' }>;
type Face = Index['faces'][number];
type Box = LayerRef['box'];

/** A cell before it is drawn: what the sheet will say about it, and what the drawing tool needs. */
export type PlannedCell = Pick<SheetCell, 'shows' | 'name'> & DrawCell;
export interface PlannedPage {
  width: number;
  height: number;
  cells: PlannedCell[];
}
type Content = Omit<PlannedCell, 'n' | 'at'>;

const WIDTH = 1280;
const PER_PAGE = 20;
/** Width of the picture that shows nothing but the bare head. */
const HEAD = 640;
/** Every file with more items than this is one animation, each item a frame. A page of them shows what it is. */
const MOST_ITEMS = 40;
const SCENE_PARTS = 12;

/** A calm face for the poses, then faces that differ most from one another. Nearly every character has them all. */
const FACES = ['微笑', '生气', '大哭', '惊讶', '大笑', '叹气'];
/** Standing first: it becomes the large cell. The rest show the clothes from other sides. */
const POSES = [/^站/, /坐/, /跑/, /叉腰/, /摊/, /抱胸|指/];

export function layout(index: Index): PlannedPage[] {
  if (index.shape === 'character') return index.poses.length ? characterPages(index) : gridPages(faceSamples(index, PER_PAGE).map(closeUp));
  if (index.shape === 'merged') return gridPages([whole]);
  if (index.shape === 'scene') return [scenePage(index.items)];
  const items = index.items.length > MOST_ITEMS ? pick(index.items, [], PER_PAGE) : index.items;
  return gridPages(items.map(item));
}

/**
 * One large pose at the left; at the right five more poses, then five faces. The bare head comes on a picture of its own:
 * among the others a model took the eyes of the next cell for its own (measured 2026-12-25).
 */
function characterPages(index: Index): PlannedPage[] {
  const close: (LayerRef & { set?: string })[] = index.sampleFace ? [index.sampleFace] : faceSamples(index, 5);
  const face = close[0];
  const shifts = new Map(index.faceSets.map(s => [s.name, s.shift]));
  const worn = (f: LayerRef & { set?: string }) => ({ path: f.path, shift: shifts.get(f.set ?? '') ?? STAY });
  const poses = pick(index.poses, POSES, 6);
  const dressed = poses.map((pose): Content => ({
    shows: 'pose',
    name: pose.name,
    // A character's loose layers are things it wears: a mask, glasses, a helmet, even its hair.
    layers: [asFiled(pose), ...(face ? [worn(face)] : []), ...index.items.map(asFiled)],
    crop: null,
  }));
  const crop = face ? headAround(face.box, 293 / 215) : null, body = asFiled(poses[0]!);
  const zoomed = close.map((f): Content => ({ shows: 'face', name: nameOf(f), layers: [body, worn(f)], crop }));
  const places: Box[] = [
    [0, 0, 400, 760],
    ...Array.from({ length: 5 }, (_, i): Box => [400 + i * 176, 0, 576 + i * 176, 330]),
    ...Array.from({ length: 5 }, (_, i): Box => cellAt(i, 3, 293, 215, 400, 330)),
  ];
  const contents = [...dressed, ...zoomed], at = [...places.slice(0, dressed.length), ...places.slice(6, 6 + zoomed.length)];
  const [width, height] = [HEAD, Math.round((HEAD * 215) / 293)], head: PlannedCell = { shows: 'head', name: '', layers: [body], crop, n: contents.length + 1, at: [0, 0, width, height] };
  return [{ width: WIDTH, height: 760, cells: contents.map((c, i) => ({ ...c, n: i + 1, at: at[i]! })) }, ...(face ? [{ width, height, cells: [head] }] : [])];
}

/** The scene as a whole, then its largest parts, because some hold a second picture under the first. */
function scenePage(items: LayerRef[]): PlannedPage {
  const area = ({ box: [l, t, r, b] }: LayerRef) => (r - l) * (b - t);
  const parts = items.length < 2 ? [] : items.toSorted((a, b) => area(b) - area(a)).slice(0, SCENE_PARTS);
  return {
    width: WIDTH,
    height: 720 + Math.ceil(parts.length / 4) * 180,
    cells: [
      { ...whole, n: 1, at: [0, 0, WIDTH, 720] },
      ...parts.map((p, i) => ({ ...item(p), n: i + 2, at: cellAt(i, 4, 320, 180, 0, 720) })),
    ],
  };
}

/** Equal cells, as large as their number allows. */
function gridPages(contents: Content[]): PlannedPage[] {
  const pages: PlannedPage[] = [];
  for (let from = 0; from < contents.length; from += PER_PAGE) {
    const part = contents.slice(from, from + PER_PAGE);
    const columns = Math.ceil(Math.sqrt(part.length)), width = WIDTH / columns;
    const height = Math.round(width * (columns === 1 ? 0.5625 : 0.8));
    pages.push({
      width: WIDTH,
      height: height * Math.ceil(part.length / columns),
      cells: part.map((c, i) => ({ ...c, n: from + i + 1, at: cellAt(i, columns, width, height, 0, 0) })),
    });
  }
  return pages;
}

const STAY: [number, number] = [0, 0];
const asFiled = (l: LayerRef) => ({ path: l.path, shift: STAY });
const whole: Content = { shows: 'whole', name: '', layers: null, crop: null };
const item = (l: LayerRef): Content => ({ shows: 'item', name: l.name, layers: [asFiled(l)], crop: null });
const closeUp = (f: Face): Content => ({ shows: 'face', name: nameOf(f), layers: [asFiled(f)], crop: null });
const nameOf = (f: LayerRef & { set?: string }): string => (f.set ? `${f.set}/${f.name}` : f.name);

/** One face of every set first, since sets differ in eye colour or style, then more of the main set. */
function faceSamples({ faces, faceSets }: Index, count: number): Face[] {
  const sets = faceSets.map(({ name }) => faces.filter(f => f.set === name));
  const wanted = sets.map(own => pick(own, FACES.map(name => new RegExp(`^${name}$`)), count));
  const [main = [], ...others] = wanted;
  return [...main.slice(0, 1), ...others.flatMap(o => o.slice(0, 1)), ...main.slice(1), ...others.flatMap(o => o.slice(1))].slice(0, count);
}

/** The first layer matching each wish, then others spread over the file until there are `count`. */
function pick<T extends LayerRef>(from: T[], wishes: RegExp[], count: number): T[] {
  const chosen = new Set<T>();
  for (const wish of wishes) {
    const match = from.find(l => !chosen.has(l) && wish.test(l.name));
    if (match && chosen.size < count) chosen.add(match);
  }
  const rest = from.filter(l => !chosen.has(l)), missing = Math.min(count - chosen.size, rest.length);
  for (let i = 0; i < missing; i++) chosen.add(rest[Math.floor((i * rest.length) / missing)]!);
  return [...chosen];
}

/** The part of the canvas around a face that shows the whole head. */
function headAround([l, t, r, b]: Box, ratio: number): Box {
  const width = (r - l) * 2.6, height = width / ratio, x = (l + r) / 2, y = (t + b) / 2 - height * 0.05;
  return [x - width / 2, y - height / 2, x + width / 2, y + height / 2].map(Math.round) as Box;
}

function cellAt(i: number, columns: number, width: number, height: number, left: number, top: number): Box {
  const x = left + (i % columns) * width, y = top + Math.floor(i / columns) * height;
  return [x, y, x + width, y + height].map(Math.round) as Box;
}
