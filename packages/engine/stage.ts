import { VIEW, type Box, type Cut, type Cutout, type Mark, type Step, type Taken, type Thing, type TimingLock } from '#contracts';

/** A cut as far as eyes are concerned. */
export type Shot = Omit<Cut, 'sounds'>;

/** What is needed to draw any frame of one scene. `cast` goes by need id. */
export interface Film {
  cuts: Shot[];
  cast: Record<string, Taken>;
  /** The spots by which things are held. */
  marks: Mark[];
  timing: TimingLock;
}

/** Canvas order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = readonly [number, number, number, number, number, number];

/** How far eyes are shut. */
export type Lid = 'half' | 'shut';

/** One thing at one moment. `matrix` takes a point of its asset's canvas into the place. */
export interface Shown {
  thing: Thing;
  parts: Cutout[];
  /** In a blink: how far the eyes of `face` are shut, and the set of faces it is one of. */
  blink: { lid: Lid; face: Cutout; set: Cutout[] } | null;
  matrix: Matrix;
  opacity: number;
  /** In the place: where its head is, or its centre for a thing without one. */
  head: readonly [number, number];
  /** In the place: the middle of its lower edge. */
  foot: readonly [number, number];
  /** Height off the ground, as a part of its size. */
  lift: number;
  /** Width by height of the asset at rest, 1 unit of `size` being its height (a role) or longer side (a prop). */
  shape: readonly [number, number];
  /** Who holds it at this moment, at which spot, and whether they are drawn over it. */
  on: string | null;
  spot: string | null;
  behind: boolean;
}

/** Which cut frame `n` of the scene falls into, and the frame counted from the start of that cut. */
export function cutAt(film: Film, n: number): { index: number; cut: Shot; local: number; start: number } {
  let start = 0;
  for (const [index, cut] of film.cuts.entries()) {
    if (n < start + cut.frames) return { index, cut, local: n - start, start };
    start += cut.frames;
  }
  throw Error(`Cảnh chỉ có ${start} khung hình, không có khung ${n}`);
}

/** A moment of a cut (0 to 1) as a frame counted from its start. */
export const frameOf = (cut: { frames: number }, moment: number): number => moment * (cut.frames - 1);

const curve: Record<Step['how'], (p: number) => number> = {
  steady: p => p,
  ease: p => p * p * (3 - 2 * p),
  rush: p => 1 - (1 - p) ** 4,
  walk: p => p,
  run: p => p,
  hop: p => p,
  fall: p => p * p,
  pop: p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
};

interface State {
  picture: string;
  face: string | null;
  mirror: boolean;
  x: number;
  y: number;
  size: number;
  tilt: number;
  opacity: number;
  lift: number;
  wide: number;
  tall: number;
}

const NUMBERS = ['x', 'y', 'size', 'tilt', 'opacity'] as const;

const inTime = (steps: readonly Step[]): Step[] => [...steps].sort((a, b) => a.at - b.at);
const handsOver = (step: Step): boolean => step.on !== undefined || step.spot !== undefined;

/** A thing as its steps have left it by `frame`, without the little movements of life. */
function moved(thing: Thing, cut: Shot, frame: number): State {
  const now: State = { picture: thing.picture, face: thing.face, mirror: thing.mirror, x: thing.x, y: thing.y, size: thing.size, tilt: thing.tilt, opacity: thing.opacity, lift: 0, wide: 1, tall: 1 };
  for (const step of inTime(thing.steps)) {
    const from = frameOf(cut, step.at), until = frameOf(cut, step.until);
    if (frame < from) break;
    const p = until > from ? Math.min(1, (frame - from) / (until - from)) : 1, along = curve[step.how](p);
    if (step.picture !== undefined && step.picture !== now.picture) {
      now.picture = step.picture;
      // A new pose lands softly instead of blinking in.
      const settling = Math.max(0, 1 - (frame - from) / 6) ** 1.5;
      now.wide *= 1 + 0.03 * settling;
      now.tall *= 1 - 0.03 * settling;
    }
    if (step.face !== undefined) now.face = step.face;
    if (step.mirror !== undefined) now.mirror = step.mirror;
    const aside = Math.sign((step.x ?? now.x) - now.x);
    for (const key of NUMBERS) if (step[key] !== undefined) now[key] += (step[key] - now[key]) * along;
    if (p >= 1) continue;
    const passed = frame - from;
    if (step.how === 'walk') {
      now.lift += 0.018 * Math.abs(Math.sin((Math.PI * passed) / 14));
      now.tilt += 1.1 * Math.sin((Math.PI * passed) / 14);
    } else if (step.how === 'run') {
      now.lift += 0.035 * Math.abs(Math.sin((Math.PI * passed) / 8));
      now.tilt += 4 * aside;
    } else if (step.how === 'hop') {
      const hops = Math.max(1, Math.round((until - from) / 14));
      now.lift += 0.1 * Math.sin(Math.PI * ((p * hops) % 1));
    }
  }
  now.opacity = Math.min(1, Math.max(0, now.opacity));
  now.size = Math.max(1, now.size);
  return now;
}

/** Counted over the whole scene, so that a cut never makes anyone start breathing anew. */
function live(thing: Thing, now: State, sceneFrame: number): void {
  const own = numberOf(thing), turn = 2 * Math.PI;
  if (thing.life === 'breathe') now.tall *= 1 + 0.006 * (1 - Math.cos(turn * (sceneFrame / (72 + (own % 19)) + own / 9973)));
  if (thing.life === 'talk') {
    now.tall *= 1 + 0.011 * Math.abs(Math.sin(sceneFrame / 4.6) + 0.5 * Math.sin(sceneFrame / 2.9));
    now.tilt += 0.7 * Math.sin(sceneFrame / 11);
  }
  if (thing.life === 'tremble') {
    now.x += now.size * 0.004 * jitter(own, sceneFrame);
    now.tilt += 0.3 * jitter(own + 1, sceneFrame);
  }
  if (thing.life === 'float') now.lift += 0.02 * (1 + Math.sin(turn * (sceneFrame / 90 + own / 9973)));
}

/** Tells things apart, so that no two breathe or blink as one. */
const numberOf = ({ name }: Thing): number => [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);

/** A blink, frame by frame. */
const BLINK: readonly Lid[] = ['half', 'shut', 'shut', 'shut', 'half'];
/** One blink in every so many frames, each at a moment of its own: 1.2 to 5 seconds apart. */
const EVERY = 96;

/** Eyes shut while one face gives way to another, and now and then on whoever is alive. Counted over the whole scene, like breathing. */
function lidOf(thing: Thing, cut: Shot, local: number, sceneFrame: number): Lid | null {
  const faces = [{ from: 0, face: thing.face }, ...inTime(thing.steps).flatMap(s => (s.face === undefined ? [] : [{ from: Math.ceil(frameOf(cut, s.at)), face: s.face }]))];
  const changes = faces.filter(({ from, face }, i) => i > 0 && face !== faces[i - 1]!.face && from > 2).map(c => c.from);
  // The new face is there from its own frame on, behind shut eyes.
  const changing = changes.find(from => local >= from - 2 && local <= from + 2);
  if (changing !== undefined) return BLINK[local - changing + 2]!;
  if (thing.life === 'still' || changes.some(from => Math.abs(local - from) < 20)) return null;
  const own = numberOf(thing), turn = Math.floor((sceneFrame + own) / EVERY), begins = turn * EVERY - own + Math.round((jitter(own, turn * 2) + 1) * 30);
  return BLINK[sceneFrame - begins] ?? null;
}

/** The same every time, in [-1, 1], new every 2 frames. */
export function jitter(seed: number, frame: number): number {
  const x = Math.sin((Math.floor(frame / 2) + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

const middle = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** How an asset is measured: the point that is put at (x, y), the length that `size` stands for, and where its head and foot are. */
export function gauge(asset: Taken, picture: string): { pivot: [number, number]; length: number; head: [number, number]; foot: [number, number]; shape: [number, number] } {
  const boxes = asset.pictures.map(p => p.box);
  if (asset.card.kind === 'character') {
    // All poses share one canvas and the head stays put on it, so one measure serves them all.
    const top = middle(boxes.map(b => b[1])), foot = middle(boxes.map(b => b[3])), length = foot - top;
    // An arm held out widens a pose to one side. The narrowest one has its middle over the feet.
    const slim = boxes.reduce((a, b) => (b[2] - b[0] < a[2] - a[0] ? b : a)), x = (slim[0] + slim[2]) / 2;
    const faces = asset.faces.map(f => f.box);
    const head: [number, number] = faces.length ? [middle(faces.map(b => (b[0] + b[2]) / 2)), middle(faces.map(b => (b[1] + b[3]) / 2))] : [x, top + length * 0.12];
    return { pivot: [x, foot], length, head, foot: [x, foot], shape: [(slim[2] - slim[0]) / length, 1] };
  }
  const box = (asset.pictures.find(p => p.name === picture) ?? asset.pictures[0]!).box;
  const w = box[2] - box[0], h = box[3] - box[1], length = Math.max(w, h), centre: [number, number] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  return { pivot: centre, length, head: centre, foot: [centre[0], box[3]], shape: [w / length, h / length] };
}

export const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const undo = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const over = a * d - b * c;
  return [d / over, -b / over, -c / over, a / over, (c * f - d * e) / over, (b * e - a * f) / over];
};
export const at = (m: Matrix, [x, y]: readonly [number, number]): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function matrixOf(state: State, { pivot, length }: { pivot: [number, number]; length: number }): Matrix {
  const scale = state.size / length, turn = (state.tilt * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const w = scale * state.wide * (state.mirror ? -1 : 1), h = scale * state.tall;
  return times([cos * w, sin * w, -sin * h, cos * h, state.x, state.y - state.lift * state.size], [1, 0, 0, 1, -pivot[0], -pivot[1]]);
}

/** How much a matrix enlarges. The little squash of someone who has just moved keeps the area, so it does not count. */
const sizeOf = (m: Matrix): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** The other way round: the numbers that put a thing where a matrix has it. */
function numbersOf(m: Matrix, { pivot, length }: { pivot: [number, number]; length: number }): Pick<State, 'x' | 'y' | 'size' | 'tilt' | 'mirror'> {
  const [x, y] = at(m, pivot);
  return { x, y, size: sizeOf(m) * length, tilt: (Math.atan2(-m[2], m[3]) * 180) / Math.PI, mirror: m[0] * m[3] < m[1] * m[2] };
}

function partsOf(asset: Taken, thing: Thing, { picture, face }: State): { parts: Cutout[]; mask: Taken['faces'][number] | null } {
  const pose = asset.pictures.find(p => p.name === picture);
  if (!pose) throw Error(`"${thing.name}" không có hình "${picture}"`);
  if (face === null) return { parts: [pose, ...asset.worn], mask: null };
  const mask = asset.faces.find(f => f.name === face);
  if (!mask) throw Error(`"${thing.name}" không có mặt "${face}"`);
  return { parts: [pose, mask, ...asset.worn], mask };
}

interface Placed {
  /** As if it had been held the way it is now from the start of the cut. */
  thing: Thing;
  state: State;
  matrix: Matrix;
  opacity: number;
  lift: number;
}

/** One thing of a cut at one frame, moved along with whatever holds it. */
export function thingAt(film: Film, cut: Shot, start: number, name: string, local: number, below: string[] = []): Shown {
  const thing = cut.things.find(t => t.name === name);
  if (!thing) throw Error(`${cut.id} không có "${name}"`);
  if (below.includes(name)) throw Error(`${cut.id}: "${name}" gắn vòng tròn vào chính nó`);
  const asset = assetOf(film, cut, thing), { thing: { on, spot }, state, matrix, opacity, lift } = place(film, cut, start, thing, local, [...below, name]);
  const measure = gauge(asset, state.picture), { parts, mask } = partsOf(asset, thing, state), lid = mask && lidOf(thing, cut, local, start + local);
  const behind = inTime(thing.steps).findLast(s => s.behind !== undefined && local >= frameOf(cut, s.at))?.behind ?? thing.behind;
  return { thing, parts, blink: lid && { lid, face: mask, set: asset.faces.filter(f => f.set === mask.set) }, matrix, opacity, head: at(matrix, measure.head), foot: at(matrix, measure.foot), lift, shape: measure.shape, on, spot, behind };
}

function assetOf(film: Film, cut: Shot, { what }: Thing): Taken {
  const asset = film.cast[what];
  if (!asset) throw Error(`${cut.id}: chưa có tài nguyên cho "${what}"`);
  return asset;
}

function place(film: Film, cut: Shot, start: number, thing: Thing, local: number, below: string[]): Placed {
  const last = inTime(thing.steps).findLastIndex(s => handsOver(s) && local >= frameOf(cut, s.at));
  if (last >= 0) return handedOver(film, cut, start, thing, last, local, below);
  const state = moved(thing, cut, local), measure = gauge(assetOf(film, cut, thing), state.picture);
  live(thing, state, start + local);
  if (thing.on === null) return { thing, state, matrix: matrixOf(state, measure), opacity: state.opacity, lift: state.lift };
  const holder = thingAt(film, cut, start, thing.on, local, below);
  const matrix = thing.spot === null ? times(times(holder.matrix, undo(restOf(film, cut, thing.on))), matrixOf(state, measure)) : heldAt(film, cut, holder, thing, state, measure);
  return { thing, state, matrix, opacity: state.opacity * holder.opacity, lift: state.lift + holder.lift };
}

/** Units of the place that one pixel of a thing's canvas takes, as it is written down. */
const scaleOf = (film: Film, cut: Shot, thing: Thing): number => thing.size / gauge(assetOf(film, cut, thing), thing.picture).length;

/** The grip of a thing laid on the spot of its holder. Spots are marked on the canvas, so whatever becomes of the holder becomes of them. */
function heldAt(film: Film, cut: Shot, holder: Shown, thing: Thing, state: State, { pivot, length }: { pivot: [number, number]; length: number }): Matrix {
  const marked = (what: string, picture: string, spot: string): Mark => {
    const mark = film.marks.find(m => m.what === what && m.picture === picture && m.spot === spot);
    if (!mark) throw Error(`${cut.id}: hình "${picture}" của "${what}" chưa đánh dấu chỗ "${spot}"`);
    return mark;
  };
  const spot = marked(holder.thing.what, holder.parts[0]!.name, thing.spot!), grip = thing.grip === null ? null : marked(thing.what, state.picture, thing.grip), unit = 1 / scaleOf(film, cut, holder.thing);
  const own = matrixOf({ ...state, tilt: state.tilt + spot.tilt - (grip?.tilt ?? 0) }, { pivot: grip ? [grip.x, grip.y] : pivot, length });
  return times(times(holder.matrix, [unit, 0, 0, unit, spot.x, spot.y]), own);
}

/** A thing after step `last`, by which it was let go or came into other hands: from where it was the frame before, as its holder may take another pose at that very moment, and at its size of then. */
function handedOver(film: Film, cut: Shot, start: number, thing: Thing, last: number, local: number, below: string[]): Placed {
  const steps = inTime(thing.steps), { on, spot, ...step } = steps[last]!, later = steps.slice(last + 1), from = frameOf(cut, step.at), until = frameOf(cut, step.until);
  const earlier = steps.slice(0, last), just = Math.max(0, from - 1, ...earlier.filter(handsOver).map(s => frameOf(cut, s.at)));
  const was = place(film, cut, start, { ...thing, steps: earlier }, just, below), asset = assetOf(film, cut, thing);
  const { picture, face } = was.state, there = numbersOf(was.matrix, gauge(asset, picture));
  if (on === null) {
    const turns = 360 * Math.round((step.tilt! - there.tilt) / 360);
    return place(film, cut, start, { ...was.thing, ...there, tilt: there.tilt + turns, picture, face, opacity: was.opacity, on, spot: null, steps: [step, ...later] }, local, below);
  }
  const by = on ?? was.thing.on;
  if (by === null) throw Error(`${cut.id}: "${thing.name}" đang không ở trên ai để đổi chỗ`);
  const holder = thingAt(film, cut, start, by, from, below), grown = sizeOf(holder.matrix) / scaleOf(film, cut, holder.thing);
  const { x = 0, y = 0, tilt = 0, mirror = false, size = there.size / grown, ...rest } = step;
  const now = place(film, cut, start, { ...was.thing, x, y, tilt, mirror, size, picture, face, opacity: was.state.opacity, on: by, spot: spot!, steps: [rest, ...later] }, local, below);
  if (local >= until) return now;
  // On the way: between where it was and where the spot is by now, turning the short way round. If it ends up mirrored, it is flipped about its own length, which hardly shows, and turned the rest.
  const p = curve[step.how]((local - from) / (until - from)), measure = gauge(asset, now.state.picture), goal = numbersOf(now.matrix, measure);
  const { grip, what } = was.thing, points = film.marks.find(m => m.what === what && m.picture === now.state.picture && m.spot === grip)?.tilt ?? (measure.shape[0] > measure.shape[1] ? 90 : 0);
  const facing = there.tilt + (goal.mirror === there.mirror ? 0 : goal.mirror ? 2 * points : -2 * points), turn = ((((goal.tilt - facing + 180) % 360) + 360) % 360) - 180, between = (a: number, b: number) => a + (b - a) * p;
  return { ...now, matrix: matrixOf({ ...now.state, x: between(there.x, goal.x), y: between(there.y, goal.y), size: between(there.size, goal.size), tilt: facing + turn * p, mirror: goal.mirror, lift: 0, wide: 1, tall: 1 }, measure) };
}

/** From the back to the front, each with the names of whom it is the first of, with all they hold at spots, and the names whose covers come right after it. What sits at a spot goes right before its holder or right behind, wherever it is written. */
export function stacked(shown: Shown[]): { one: Shown; first: string[]; covered: string[] }[] {
  const around = (one: Shown): { one: Shown; first: string[]; covered: string[] }[] => {
    const held = shown.filter(s => s.spot !== null && s.on === one.thing.name);
    const group = [...held.filter(h => h.behind).flatMap(around), { one, first: [] as string[], covered: [] as string[] }, ...held.filter(h => !h.behind).flatMap(around)];
    group[0]!.first.push(one.thing.name);
    group.at(-1)!.covered.push(one.thing.name);
    return group;
  };
  return shown.filter(s => s.spot === null).flatMap(around);
}

/** Where a thing is written down to be, before anything moves. Things on it were placed against this. */
function restOf(film: Film, cut: Shot, name: string): Matrix {
  const thing = cut.things.find(t => t.name === name)!;
  return matrixOf(moved({ ...thing, steps: [] }, cut, 0), gauge(film.cast[thing.what]!, thing.picture));
}

/** Pixels of a thing that have to be inside the picture, each way, for anyone to notice it. */
const NOTICED = 24;

/** Whether anything of a thing is to be seen at one frame of its cut. What stands before it is not reckoned with. */
export function inPicture(film: Film, cut: Shot, start: number, name: string, local: number): boolean {
  const { parts, matrix, opacity } = thingAt(film, cut, start, name, local), view = times(through(lookAt(cut, local)), matrix);
  if (opacity < 0.05) return false;
  const corners = parts.flatMap(({ box: [l, t, r, b] }) => ([[l, t], [r, t], [r, b], [l, b]] as const).map(p => at(view, p)));
  const inside = (axis: 0 | 1, full: number) => Math.min(full, Math.max(...corners.map(c => c[axis]))) - Math.max(0, Math.min(...corners.map(c => c[axis])));
  return inside(0, VIEW.width) >= NOTICED && inside(1, VIEW.height) >= NOTICED;
}

/** The faces in the picture at one frame of a cut, in the units of `VIEW`. Whoever looks away has none. What stands before a face is not reckoned with. */
export function facesAt(film: Film, cut: Shot, start: number, local: number): { who: string; face: string; box: Box }[] {
  const look = through(lookAt(cut, local));
  return cut.things.flatMap(({ name, what }) => {
    const asset = film.cast[what]!;
    if (asset.card.kind !== 'character') return [];
    const { parts, matrix, opacity } = thingAt(film, cut, start, name, local), mask = parts.find(p => (asset.faces as Cutout[]).includes(p)), pose = parts[0]!;
    if (opacity < 0.05 || (asset.faces.length && !mask)) return [];
    // A face drawn into the pose is where a head is.
    const { head: [x, y], length } = gauge(asset, pose.name), half = length * 0.1, [l, t, r, b] = mask?.box ?? [x - half, y - half, x + half, y + half];
    const corners = ([[l, t], [r, t], [r, b], [l, b]] as const).map(p => at(times(look, matrix), p)), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round) as Box, [cx, cy] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    return cx > 0 && cy > 0 && cx < VIEW.width && cy < VIEW.height ? [{ who: name, face: (mask ?? pose).name, box }] : [];
  });
}

export interface Look {
  x: number;
  y: number;
  zoom: number;
}

export function lookAt({ camera, frames }: Shot, local: number): Look {
  const { from, to, how } = camera;
  if (!to || frames < 2) return from;
  const p = curve[how](local / (frames - 1));
  return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, zoom: from.zoom * (to.zoom / from.zoom) ** p };
}

/** From the place into the picture, both counted in the units of `VIEW`. */
export const through = ({ x, y, zoom }: Look): Matrix => [zoom, 0, 0, zoom, VIEW.width / 2 - x * zoom, VIEW.height / 2 - y * zoom];

/** From the canvas of a place's asset into the place, which the picture covers without gaps, however large its canvas is. */
export function placeMatrix({ box: [left, top, right, bottom] }: Cutout): Matrix {
  const scale = Math.max(VIEW.width / (right - left), VIEW.height / (bottom - top));
  return [scale, 0, 0, scale, VIEW.width / 2 - ((left + right) / 2) * scale, VIEW.height / 2 - ((top + bottom) / 2) * scale];
}
