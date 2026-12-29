// How a step runs, and how a picture is measured. The stage draws by these, and a camera is pointed by them.
import type { Step, Taken } from '#contracts';

/** The numbers of a thing that a step leads over little by little. */
export const NUMBERS = ['x', 'y', 'size', 'tilt', 'opacity'] as const;

/** How far a step has got, when so much of its time has passed. */
export const curve: Record<Step['how'], (p: number) => number> = {
  steady: p => p,
  ease: p => p * p * (3 - 2 * p),
  rush: p => 1 - (1 - p) ** 4,
  walk: p => p,
  run: p => p,
  hop: p => p,
  fall: p => p * p,
  pop: p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
};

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
