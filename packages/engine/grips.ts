// Where a thing may be held on a picture, found from its pixels, so that whoever marks a hand only picks a number.
import { createCanvas, loadImage, type SKRSContext2D as Context } from '@napi-rs/canvas';
import type { Files, Tool } from '#core';
import { VIEW, type Taken } from '#contracts';
import { Theatre } from './draw.ts';

/** A place a thing may be held, in pixels of the asset's canvas. `tilt` comes with the spots of a prop: towards its far end. */
export interface Grip {
  n: number;
  x: number;
  y: number;
  /** What it seems to be: `tay` for a hand, `ngực` for the chest of a role, `vật` for a place along a prop. */
  kind: 'tay' | 'ngực' | 'vật';
  /** Left or right of the picture as drawn, for a hand. */
  side?: 'trái' | 'phải';
  tilt?: number;
}

/** Pixels to look at along the longer side: enough for a hand, few enough to be quick. */
const SIDE = 360;
/** Colours this close to the skin are skin. */
const NEAR = 36;
const MOST = 11;

interface Mask { w: number; h: number; data: Uint8ClampedArray; on: (i: number) => boolean; toCanvas: (i: number) => [number, number] }

async function maskOf(files: Files, { picture, box }: Taken['pictures'][number]): Promise<Mask> {
  const image = await loadImage(files.pathOf(picture)), s = Math.min(1, SIDE / Math.max(image.width, image.height)), w = Math.max(1, Math.round(image.width * s)), h = Math.max(1, Math.round(image.height * s));
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data, [left, top, right, bottom] = box;
  return { w, h, data, on: i => data[4 * i + 3]! > 128, toCanvas: i => [left + (((i % w) + 0.5) / w) * (right - left), top + ((Math.floor(i / w) + 0.5) / h) * (bottom - top)] };
}

/** The usual colour of these pixels, dark lines left out. */
function usual(data: Uint8ClampedArray, pixels: number[]): [number, number, number] | null {
  const bins = new Map<number, { n: number; rgb: [number, number, number] }>();
  for (const i of pixels) {
    const [r, g, b] = [data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!];
    if (r + g + b < 300) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4), bin = bins.get(key) ?? bins.set(key, { n: 0, rgb: [r, g, b] }).get(key)!;
    bin.n++;
  }
  return [...bins.values()].sort((a, b) => b.n - a.n)[0]?.rgb ?? null;
}

/** Groups of touching pixels, largest first. */
function groups(w: number, h: number, member: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(w * h), found: number[][] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !member(start)) continue;
    const group: number[] = [], stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w;
      group.push(i);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && member(j)) (seen[j] = 1), stack.push(j);
    }
    found.push(group);
  }
  return found.sort((a, b) => b.length - a.length);
}

const middle = (points: [number, number][]): [number, number] => [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
const toward = (dx: number, dy: number) => Math.round((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;

/**
 * Places to hold on one picture. On a role: its hands, found by the colour of the skin of its face and by how far its
 * outline reaches out to either side and up, and the middle of its chest. On a prop: points along its longer side.
 */
export async function gripsOf(files: Files, asset: Taken, name: string): Promise<Grip[]> {
  const pose = asset.pictures.find(p => p.name === name);
  if (!pose) throw Error(`"${asset.card.name}" không có hình "${name}"`);
  const mask = await maskOf(files, pose), all = [...Array(mask.w * mask.h).keys()].filter(mask.on), points = all.map(mask.toCanvas);
  if (!points.length) return [];
  const [left, top, right, bottom] = pose.box, tall = bottom - top;
  if (asset.card.kind !== 'character') return alongOf(points);

  // The head: where the face goes, or else the top fifth.
  const face: [number, number, number, number] = asset.faces[0]?.box ?? [left + (right - left) * 0.3, top, left + (right - left) * 0.7, top + tall * 0.2];
  const pad = 0.25 * (face[3] - face[1]), head: [number, number, number, number] = [face[0] - pad, face[1] - pad, face[2] + pad, face[3] + pad * 0.6];
  const inHead = ([x, y]: [number, number]) => x >= head[0] && x <= head[2] && y >= head[1] && y <= head[3];
  const below = top + tall * 0.8, centre = (face[0] + face[2]) / 2, reach = tall * 0.045;
  const found: Omit<Grip, 'n'>[] = [];
  const hand = ([x, y]: [number, number]): Omit<Grip, 'n'> => ({ x: Math.round(x), y: Math.round(y), kind: 'tay', side: x >= centre ? 'phải' : 'trái' });

  // Skin outside the head, by the colour of the middle of the face, where hair seldom is.
  const fw = face[2] - face[0], fh = face[3] - face[1], cheek = ([x, y]: [number, number]) => x > face[0] + fw * 0.25 && x < face[2] - fw * 0.25 && y > face[1] + fh * 0.25 && y < face[3] - fh * 0.25;
  const skin = usual(mask.data, all.filter((_, k) => cheek(points[k]!)));
  if (skin) {
    const like = (i: number) => mask.on(i) && Math.hypot(mask.data[4 * i]! - skin[0], mask.data[4 * i + 1]! - skin[1], mask.data[4 * i + 2]! - skin[2]) < NEAR;
    const fewest = Math.max(6, all.length * 0.0015);
    for (const group of groups(mask.w, mask.h, like)) {
      if (group.length < fewest) break;
      const at = middle(group.map(mask.toCanvas));
      if (!inHead(at) && at[1] < below) found.push(hand(at));
    }
  }
  // How far the outline reaches out, between the head and the legs, and up beside the head: a sleeve or a glove too.
  const near = (at: [number, number]) => middle(points.filter(p => Math.hypot(p[0] - at[0], p[1] - at[1]) < reach));
  const band = points.filter(([x, y]) => y > face[3] && y < below);
  const ends = [band.reduce((a, b) => (b[0] < a[0] ? b : a), band[0]!), band.reduce((a, b) => (b[0] > a[0] ? b : a), band[0]!)];
  // Up beside the head, well clear of the hair, and above the middle of the face.
  const raised = points.filter(p => (p[0] < face[0] - fw * 0.35 || p[0] > face[2] + fw * 0.35) && p[1] < face[1] + fh * 0.5);
  for (const side of [raised.filter(p => p[0] < centre), raised.filter(p => p[0] >= centre)]) if (side.length) ends.push(side.reduce((a, b) => (b[1] < a[1] ? b : a)));
  for (const end of ends) if (end) found.push(hand(near(end)));
  found.push({ x: Math.round(centre), y: Math.round(face[3] + (face[3] - face[1])), kind: 'ngực' });

  const kept: Omit<Grip, 'n'>[] = [];
  for (const one of found) if (!kept.some(k => Math.hypot(k.x - one.x, k.y - one.y) < reach * 1.2)) kept.push(one);
  return kept.slice(0, MOST).map((g, i) => ({ n: i + 1, ...g }));
}

/** Points along the longer side of a prop, each pointing to the end that lies further away. */
function alongOf(points: [number, number][]): Grip[] {
  const [mx, my] = middle(points);
  let xx = 0, xy = 0, yy = 0;
  for (const [x, y] of points) (xx += (x - mx) ** 2), (xy += (x - mx) * (y - my)), (yy += (y - my) ** 2);
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy), [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const along = points.map(([x, y]) => (x - mx) * ux + (y - my) * uy), low = Math.min(...along), high = Math.max(...along), long = high - low;
  return [0.05, 0.14, 0.23, 0.32, 0.41, 0.5, 0.59, 0.68, 0.77, 0.86, 0.95].map((share, i) => {
    const t = low + share * long, slice = points.filter((_, k) => Math.abs(along[k]! - t) < long * 0.03), [x, y] = slice.length ? middle(slice) : [mx + t * ux, my + t * uy];
    const far = share < 0.5 ? high : low;
    return { n: i + 1, x: Math.round(x), y: Math.round(y), kind: 'vật' as const, tilt: toward((far - t) * ux, (far - t) * uy) };
  });
}

/** Tool `cast.grips`: the places to hold on one picture, numbered on it, close up. */
export const castGripsTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'cast.grips',
    version: 1,
    needs: 'look',
    async call({ asset, picture }: { asset: Taken; picture: string }): Promise<{ grips: Grip[]; picture: string }> {
      const grips = await gripsOf(files, asset, picture), pose = asset.pictures.find(p => p.name === picture)!, [l, t, r, b] = pose.box, tall = Math.max(r - l, b - t);
      // Close on the grips, but never so close that the body around them is lost.
      const xs = grips.map(g => g.x), ys = grips.map(g => g.y), pad = 0.12 * tall, least = 0.4 * tall;
      let [x0, y0, x1, y1] = grips.length ? [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] : [l, t, r, b];
      if (x1 - x0 < least) (x0 -= (least - (x1 - x0)) / 2), (x1 = x0 + least);
      if (y1 - y0 < least) (y0 -= (least - (y1 - y0)) / 2), (y1 = y0 + least);
      const scale = Math.min(VIEW.width / (x1 - x0), VIEW.height / (y1 - y0)), canvas = createCanvas(VIEW.width, VIEW.height), ctx = canvas.getContext('2d');
      const dx = VIEW.width / 2 - ((x0 + x1) / 2) * scale, dy = VIEW.height / 2 - ((y0 + y1) / 2) * scale;
      ctx.fillStyle = '#dfe3ea';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.save();
      ctx.transform(scale, 0, 0, scale, dx, dy);
      for (const part of [pose, ...(asset.card.kind === 'character' ? asset.faces.slice(0, 1) : []), ...asset.worn]) await stage.put(ctx, part);
      ctx.restore();
      for (const g of grips) numbered(ctx, g.n, g.x * scale + dx, g.y * scale + dy);
      return { grips, picture: files.put(await canvas.encode('jpeg', 88), 'jpg') };
    },
  };
};

function numbered(ctx: Context, n: number, x: number, y: number): void {
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, 2 * Math.PI);
  ctx.fillStyle = '#e00000';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(n), x, y + 1);
}
