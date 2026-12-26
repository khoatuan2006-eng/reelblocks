import { createCanvas, type Canvas, type Image, type ImageData } from '@napi-rs/canvas';
import type { Box } from '#contracts';
import type { Lid } from './stage.ts';

/** A face and where it lies on the canvas of its asset. */
export interface Mask {
  image: Image;
  box: Box;
}
/** A face with its eyes half shut and shut. Both pictures lie in `box`. */
export type Lids = Record<Lid, Canvas> & { box: Box };

/** Which faces of a set tell how it blinks: one at rest, and those that may have their eyes shut. Artists name them alike everywhere, but the strokes have the last word: names mislead. */
export function guides<T extends { name: string }>(faces: readonly T[]): { calm: T | undefined; shut: T[] } {
  return { calm: faces.find(f => f.name.startsWith('微笑')) ?? faces[0], shut: faces.filter(f => f.name.startsWith('闭眼')) };
}

/** Strokes that hang together, soft edges aside, are one. */
const SOLID = 90;
/** Red, green and blue of dark ink together are less than this. */
const DARK = 300;
/** Smaller than this many pixels is dirt. */
const DIRT = 6;
/** Measured on 974 faces of the ten commonest kinds: eyes that are shut or crossed out share at most 0.51 of their ink with the open eye of the calm face. */
const ALIKE = 0.53;
/** More than this hanging on an eye, in parts of its size, and a blink would be seen to take it away. */
const LOOSE = 0.15;
/** How flat an eye is while half shut. */
const HALF = 0.55;

interface Stroke {
  area: number;
  box: Box;
  /** Where its dark ink is, which lids, lashes and outlines are made of. A blush that hangs on an eye has none. */
  dark: Box | null;
}
interface Drawing extends Mask {
  pixels: ImageData;
  /** For every pixel the number of its stroke, or -1. */
  of: Int32Array;
  strokes: Stroke[];
}

const wide = (b: Box): number => b[2] - b[0];
const tall = (b: Box): number => b[3] - b[1];
const midX = (b: Box): number => (b[0] + b[2]) / 2;
const midY = (b: Box): number => (b[1] + b[3]) / 2;
const around = (boxes: Box[]): Box => [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
/** Whether the middle of `inner` is in `outer`, made larger by a part of its size. */
const within = (inner: Box, outer: Box, more: number): boolean =>
  Math.abs(midX(inner) - midX(outer)) <= wide(outer) * (0.5 + more) && Math.abs(midY(inner) - midY(outer)) <= tall(outer) * (0.5 + more);
const grow = (b: Box, x: number, y: number): void => {
  if (x < b[0]) b[0] = x;
  if (y < b[1]) b[1] = y;
  if (x >= b[2]) b[2] = x + 1;
  if (y >= b[3]) b[3] = y + 1;
};

/** Takes a face apart into its strokes. */
function drawingOf({ image, box }: Mask): Drawing {
  const { width: w, height: h } = image, canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h), { data } = pixels, of = new Int32Array(w * h).fill(-1), strokes: Stroke[] = [];
  const sx = wide(box) / w, sy = tall(box) / h;
  // The vein of an angry face often touches an eye, and is red all over.
  const red = (p: number) => data[p * 4]! > 180 && data[p * 4 + 1]! < 75 && data[p * 4 + 2]! < 95;
  for (let first = 0; first < w * h; first++) {
    if (of[first]! >= 0 || data[first * 4 + 3]! <= SOLID) continue;
    const id = strokes.length, color = red(first), stack = [first];
    let area = 0;
    const all: Box = [w, h, 0, 0], ink: Box = [w, h, 0, 0];
    of[first] = id;
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p - x) / w;
      area++;
      grow(all, x, y);
      if (data[p * 4]! + data[p * 4 + 1]! + data[p * 4 + 2]! < DARK) grow(ink, x, y);
      for (let Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) {
        for (let X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) {
          const q = Y * w + X;
          if (of[q]! < 0 && data[q * 4 + 3]! > SOLID && red(q) === color) (of[q] = id), stack.push(q);
        }
      }
    }
    const placed = ([l, t, r, b]: Box): Box => [box[0] + l * sx, box[1] + t * sy, box[0] + r * sx, box[1] + b * sy];
    strokes.push({ area, box: placed(all), dark: ink[2] ? placed(ink) : null });
  }
  // Soft edges and glows go with the stroke next to them.
  let edge = [...of.keys()].filter(p => of[p]! >= 0);
  while (edge.length) {
    const next: number[] = [];
    for (const p of edge) {
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && of[q]! < 0 && data[q * 4 + 3]! > 0) (of[q] = of[p]!), next.push(q);
    }
    edge = next;
  }
  return { image, box, pixels, of, strokes };
}

/** The eyes of a calm face: the two largest strokes that are level with each other and alike in size. */
function eyesOf({ strokes }: Drawing): [Box, Box] | null {
  let best: { least: number; eyes: [Box, Box] } | null = null;
  for (const a of strokes) {
    for (const b of strokes) {
      const least = Math.min(a.area, b.area), high = Math.max(tall(a.box), tall(b.box));
      if (a.box[2] >= b.box[0] || least < 40 || least <= (best?.least ?? 0)) continue;
      if (least < 0.45 * Math.max(a.area, b.area) || Math.abs(midY(a.box) - midY(b.box)) > 0.35 * high) continue;
      if (a.dark && b.dark) best = { least, eyes: [a.dark, b.dark] };
    }
  }
  return best && best.eyes;
}

/** How far the strokes of an eye may reach beyond the eye of the calm face, in parts of its longer side: to either side, up and down. Shut lids run wider than a round eye. */
const REACH = { open: [0.35, 0.2, 0.5], shut: [0.6, 0, 0.5] } as const;

interface Eye {
  ids: Set<number>;
  /** Where its dark ink is. */
  dark: Box;
  /** Ink that hangs on it but is outside of that, such as a blush, in parts of its size. */
  loose: number;
}

/** The eye at `place`. Nothing, when it hangs together with something that has to stay: a brow, a shadow, the other eye. */
function eyeAt({ strokes, pixels: { data }, of, image, box }: Drawing, place: Box, reach: keyof typeof REACH): Eye | null {
  const all = strokes.map((s, id) => ({ ...s, id })).filter(s => s.area >= DIRT);
  const main = all.filter(s => s.dark && within(s.dark, place, 0.3)).reduce<(typeof all)[number] | null>((a, b) => (a && a.area >= b.area ? a : b), null);
  if (!main?.dark || wide(main.dark) < 0.4 * wide(place)) return null;
  const { dark } = main, [aside, up, down] = REACH[reach].map(part => part * Math.max(wide(place), tall(place))) as [number, number, number];
  // What lies inside of it is its own as well. A vein right below it is not.
  const own = all.filter(s => s === main || within(s.box, dark, 0));
  if (own.some(({ box: [l, t, r, b] }) => l < place[0] - aside || t < place[1] - up || r > place[2] + aside || b > place[3] + down)) return null;
  // Something else that goes around the eye would be left standing without it.
  if (all.some(s => !own.includes(s) && within(dark, s.box, -0.2) && wide(s.box) > wide(dark) && tall(s.box) > 0.7 * tall(dark))) return null;
  const ids = new Set(own.map(s => s.id)), sx = wide(box) / image.width, sy = tall(box) / image.height;
  let loose = 0;
  for (let p = 0; p < of.length; p++) {
    if (!ids.has(of[p]!) || data[p * 4 + 3]! < 40) continue;
    const x = box[0] + ((p % image.width) + 0.5) * sx, y = box[1] + (Math.floor(p / image.width) + 0.5) * sy;
    if (x < dark[0] - 1 || x > dark[2] + 1 || y < dark[1] - 1 || y > dark[3] + 1) loose++;
  }
  return { ids, dark, loose: (loose * sx * sy) / (wide(place) * tall(place)) };
}

/** Whether a point is on the ink of an eye, counted from its middle. */
const inkOf = ({ of, image, box, pixels: { data } }: Drawing, { ids, dark }: Eye) => (dx: number, dy: number): boolean => {
  if (Math.abs(dx) > wide(dark) / 2 || Math.abs(dy) > tall(dark) / 2) return false;
  const x = Math.floor(((midX(dark) + dx - box[0]) / wide(box)) * image.width), y = Math.floor(((midY(dark) + dy - box[1]) / tall(box)) * image.height);
  const p = y * image.width + x;
  return x >= 0 && y >= 0 && x < image.width && y < image.height && ids.has(of[p]!) && data[p * 4 + 3]! > SOLID;
};
/** Points spread evenly over a box around the middle. */
const over = (w: number, h: number): [number, number][] => Array.from({ length: 1600 }, (_, i) => [((i % 40) + 0.5) / 40 - 0.5, (Math.floor(i / 40) + 0.5) / 40 - 0.5]).map(([x, y]) => [x! * w, y! * h]);
const share = <T>(all: T[], test: (one: T) => boolean): number => all.filter(test).length / Math.max(1, all.length);

/** Of all the ink that two eyes have when one is laid over the other, the part they share. */
function likeness(one: Drawing, its: Eye, other: Drawing, theirs: Eye): number {
  const [a, b] = [inkOf(one, its), inkOf(other, theirs)], points = over(Math.max(wide(its.dark), wide(theirs.dark)), Math.max(tall(its.dark), tall(theirs.dark)));
  return share(points.filter(p => a(...p) || b(...p)), p => a(...p) && b(...p));
}
/** Only some strokes of a drawing, or all but those. */
function only({ pixels, of, image }: Drawing, ids: Set<number>, wanted: boolean): Canvas {
  const canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d'), kept = ctx.createImageData(image.width, image.height);
  for (let p = 0; p < of.length; p++) if (ids.has(of[p]!) === wanted) kept.data.set(pixels.data.subarray(p * 4, p * 4 + 4), p * 4);
  ctx.putImageData(kept, 0, 0);
  return canvas;
}

const bothEyes = (drawing: Drawing, places: [Box, Box], reach: keyof typeof REACH): [Eye, Eye] | null => {
  const [a, b] = [eyeAt(drawing, places[0], reach), eyeAt(drawing, places[1], reach)];
  return a && b && ![...a.ids].some(id => b.ids.has(id)) ? [a, b] : null;
};

/** Whether there is a brow over an eye. One that touches the eye would go when the eye does. */
const browed = ({ strokes }: Drawing, { ids, dark }: Eye): boolean =>
  strokes.some((s, id) => !ids.has(id) && s.area >= DIRT && midY(s.box) < midY(dark) && wide(s.box) > 0.4 * wide(dark) && Math.abs(midX(s.box) - midX(dark)) < 0.6 * Math.max(wide(dark), tall(dark)));

/** What a set of faces needs in order to blink: the open eyes of a face at rest, and shut ones from the first face that really has its eyes shut. */
export interface Sleep {
  calm: Drawing;
  open: [Eye, Eye];
  image: Canvas;
  box: Box;
}

export function sleepOf(rest: Mask, tries: readonly Mask[]): Sleep | null {
  const calm = drawingOf(rest), places = eyesOf(calm), open = places && bothEyes(calm, places, 'open');
  if (!open) return null;
  for (const mask of tries) {
    const drawing = drawingOf(mask), shut = bothEyes(drawing, places, 'shut');
    if (shut?.every((eye, i) => tall(eye.dark) < 0.55 * tall(open[i]!.dark))) return { calm, open, image: only(drawing, new Set(shut.flatMap(e => [...e.ids])), true), box: mask.box };
  }
  return null;
}

/** How a face blinks. Nothing for one whose eyes are not open the usual way (shut, crossed out, behind a hand) or cannot be told from what is around them: it had better hold still. */
export function lidsOf(face: Mask, sleep: Sleep): Lids | null {
  const drawing = drawingOf(face), eyes = bothEyes(drawing, sleep.open.map(e => e.dark) as [Box, Box], 'open');
  if (!eyes?.every((eye, i) => (browed(drawing, eye) || !browed(sleep.calm, sleep.open[i]!)) && eye.loose < sleep.open[i]!.loose + LOOSE && likeness(drawing, eye, sleep.calm, sleep.open[i]!) > ALIKE)) return null;
  const all = new Set(eyes.flatMap(e => [...e.ids])), rest = only(drawing, all, false), open = only(drawing, all, true);
  const box = around([face.box, sleep.box]), sx = face.image.width / wide(face.box), sy = face.image.height / tall(face.box);
  const lids = around(eyes.map(e => e.dark)), low = lids[1] * 0.35 + lids[3] * 0.65;
  const drawn = (lid: Canvas, at: Box) => {
    const canvas = createCanvas(Math.ceil(wide(box) * sx), Math.ceil(tall(box) * sy)), ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / wide(box), canvas.height / tall(box));
    ctx.translate(-box[0], -box[1]);
    for (const [image, [l, t, r, b]] of [[rest, face.box], [lid, at]] as const) ctx.drawImage(image, l, t, r - l, b - t);
    return canvas;
  };
  const flat = (y: number) => low + (y - low) * HALF;
  return { half: drawn(open, [face.box[0], flat(face.box[1]), face.box[2], flat(face.box[3])]), shut: drawn(sleep.image, sleep.box), box };
}
