import { createCanvas, type Canvas, type SKRSContext2D as Context } from '@napi-rs/canvas';
import type { Files, Tool } from '#core';
import { entryOf, VIEW, type Box, type Mark, type Taken } from '#contracts';
import { Theatre } from './draw.ts';
import { at, facesAt, frameOf, inPicture, lookAt, through, type Film } from './stage.ts';
import type { Told } from './talk.ts';
import { gauge } from '#sketch';
import { boxOf, label } from './words.ts';

export interface FrameJob {
  film: Film;
  /** Whose words run along the bottom. */
  beats: Told[];
  /** `moment` goes from 0 to 1, the last frame. While something is left of the cut before, the first clear frame is shown instead. */
  shots: { cut: string; moment: number; ruler?: boolean }[];
  /** All shots side by side on one picture, each with its cut and moment. Otherwise one picture each. */
  sheet: boolean;
}
export interface Frames {
  pictures: string[];
  /** Words that the edge of the picture cuts off. */
  cropped: { cut: string; text: string }[];
  /** For every shot, whose faces are in it and where. */
  faces: { who: string; face: string; box: Box }[][];
}

const jpeg = async (files: Files, canvas: Canvas): Promise<string> => files.put(await canvas.encode('jpeg', 85), 'jpg');

/** Tool `frames.draw`: moments of a scene as a viewer sees them. */
export const framesDrawTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'frames.draw',
    version: 6,
    needs: 'look',
    async call({ film, beats, shots, sheet }: FrameJob): Promise<Frames> {
      const across = !sheet ? 1 : shots.length <= 1 ? 1 : shots.length <= 4 ? 2 : shots.length <= 9 ? 3 : 4, width = VIEW.width / across, height = VIEW.height / across;
      const canvas = sheet ? createCanvas(VIEW.width, height * Math.ceil(shots.length / across)) : null, pictures: string[] = [], faces: Frames['faces'] = [];
      for (const [i, { cut: id, moment, ruler }] of shots.entries()) {
        const index = film.cuts.findIndex(c => c.id === id), cut = film.cuts[index];
        if (!cut) throw Error(`Không có cut ${id}`);
        const start = startOf(film, index), local = Math.max(entryOf(cut), Math.round(frameOf(cut, moment)));
        const frame = await stage.frame(film, start + local, sheet ? width : VIEW.width, beats);
        faces.push(facesAt(film, cut, start, local));
        if (ruler) drawRuler(frame.getContext('2d'), film, index, local);
        if (!canvas) {
          pictures.push(await jpeg(files, frame));
          continue;
        }
        const ctx = canvas.getContext('2d'), x = (i % across) * width, y = Math.floor(i / across) * height;
        ctx.drawImage(frame, x, y);
        label(ctx, `${id} · ${moment}`, x + 4, y + 4, 17);
      }
      if (canvas) pictures.push(await jpeg(files, canvas));
      const drawn = new Set(shots.map(s => s.cut));
      const cropped = film.cuts.filter(c => drawn.has(c.id)).flatMap(c => c.words.filter(cutOff).map(w => ({ cut: c.id, text: w.text })));
      return { pictures, cropped, faces };
    },
  };
};

const startOf = (film: Film, index: number): number => film.cuts.slice(0, index).reduce((sum, c) => sum + c.frames, 0);

/** Tool `frames.seen`: for every cut the names of the things that come into the picture at some time. Nothing is drawn. */
export const framesSeenTool: Tool = {
  name: 'frames.seen',
  version: 2,
  async call({ film }: { film: Film }): Promise<Record<string, string[]>> {
    const moments = Array.from({ length: 11 }, (_, i) => i / 10);
    return Object.fromEntries(film.cuts.map((cut, i) => [cut.id, cut.things.map(t => t.name).filter(name => moments.some(m => inPicture(film, cut, startOf(film, i), name, frameOf(cut, m))))]));
  },
};

const cutOff = (words: Parameters<typeof boxOf>[0]): boolean => {
  const [left, top, right, bottom] = boxOf(words);
  return left < 0 || top < 0 || right > VIEW.width || bottom > VIEW.height;
};

/** Lines every 100 units of the place, so that a position seen can be written down. */
function drawRuler(ctx: Context, film: Film, index: number, local: number): void {
  const view = through(lookAt(film.cuts[index]!, local)), scale = ctx.canvas.width / VIEW.width;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  for (const [axis, end] of [[0, VIEW.width], [1, VIEW.height]] as const) {
    for (let v = 0; v <= end; v += 100) {
      const spot = Math.round(at(view, axis ? [0, v] : [v, 0])[axis]) + 0.5;
      if (spot < 0 || spot > end) continue;
      ctx.beginPath();
      if (axis) ctx.moveTo(0, spot), ctx.lineTo(VIEW.width, spot);
      else ctx.moveTo(spot, 0), ctx.lineTo(spot, VIEW.height);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (axis) label(ctx, `y ${v}`, 4, Math.min(spot + 2, VIEW.height - 24), 15);
      else label(ctx, `x ${v}`, Math.min(spot + 2, VIEW.width - 56), VIEW.height - 24, 15);
    }
  }
}

export interface SheetJob {
  asset: Taken;
  show: 'pictures' | 'faces';
  /** Which of them, counted from 0. All when left out. */
  only?: number[];
}

/** Tool `cast.sheet`: poses, or faces on their body, each with its number in the asset's own list. */
export const castSheetTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'cast.sheet',
    version: 4,
    needs: 'look',
    async call({ asset, show, only }: SheetJob): Promise<string[]> {
      const all = asset[show], numbers = only ?? all.map((_, i) => i), cells = numbers.map(i => all[i]!), faces = show === 'faces', columns = faces ? 8 : cells.length <= 4 ? cells.length : cells.length <= 10 ? 5 : 7, rows = faces ? 5 : 4;
      const w = VIEW.width / columns, h = cells.length <= 4 ? 560 : faces ? 155 : 262, sheets: string[] = [];
      const usual = [...asset.faces].map(f => f.box[2] - f.box[0]).sort((a, b) => a - b)[Math.floor(asset.faces.length / 2)] ?? 0;
      const [face] = asset.faces, body = asset.pictures[0]!;
      for (let from = 0; from < cells.length; from += columns * rows) {
        const shown = cells.slice(from, from + columns * rows), canvas = createCanvas(VIEW.width, h * Math.ceil(shown.length / columns)), ctx = canvas.getContext('2d');
        ctx.fillStyle = '#dfe3ea';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (const [i, cell] of shown.entries()) {
          const x = (i % columns) * w, y = Math.floor(i / columns) * h, { head } = gauge(asset, cell.name), [left, top, right, bottom] = cell.box;
          // A face is seen close by, on its body; a pose whole.
          const span = faces ? usual * 2.1 : Math.max(right - left, ((bottom - top) * w) / h) * 1.04, scale = w / span;
          const [cx, cy] = faces ? head : [(left + right) / 2, (top + bottom) / 2];
          ctx.save();
          ctx.beginPath();
          ctx.rect(x + 1, y + 1, w - 2, h - 2);
          ctx.clip();
          ctx.translate(x + w / 2, y + h / 2);
          ctx.scale(scale, scale);
          ctx.translate(-cx, -cy);
          for (const part of faces ? [body, cell, ...asset.worn] : [cell, ...(face ? [face] : []), ...asset.worn]) await stage.put(ctx, part);
          ctx.restore();
          label(ctx, String(numbers[from + i]! + 1), x + 3, y + 3, 16);
        }
        sheets.push(await jpeg(files, canvas));
      }
      return sheets;
    },
  };
};

/** What of a mark belongs to one picture. */
export type Spot = Pick<Mark, 'spot' | 'x' | 'y' | 'tilt'>;

/** Tool `cast.spots`: one picture of an asset, large, with a ruler in pixels of its canvas and the spots marked on it so far. */
export const castSpotsTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'cast.spots',
    version: 1,
    needs: 'look',
    async call({ asset, picture, spots }: { asset: Taken; picture: string; spots: Spot[] }): Promise<string> {
      const canvas = createCanvas(VIEW.width, VIEW.height), ctx = canvas.getContext('2d'), pose = asset.pictures.find(p => p.name === picture)!, [left, top, right, bottom] = pose.box;
      const scale = Math.min((VIEW.width * 0.9) / (right - left), (VIEW.height * 0.9) / (bottom - top)), dx = VIEW.width / 2 - ((left + right) / 2) * scale, dy = VIEW.height / 2 - ((top + bottom) / 2) * scale;
      ctx.fillStyle = '#dfe3ea';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.transform(scale, 0, 0, scale, dx, dy);
      for (const part of [pose, ...asset.faces.slice(0, 1), ...asset.worn]) await stage.put(ctx, part);
      ctx.restore();
      // A line about every 90 pixels, at round numbers.
      const rough = 90 / scale, ten = 10 ** Math.floor(Math.log10(rough)), step = ten * [1, 2, 5, 10].find(n => n * ten >= rough)!;
      for (const [axis, end, off] of [[0, VIEW.width, dx], [1, VIEW.height, dy]] as const) {
        for (let v = Math.ceil(-off / scale / step) * step; v * scale + off <= end; v += step) {
          const at = Math.round(v * scale + off) + 0.5;
          stroke(ctx, axis ? [0, at, VIEW.width, at] : [at, 0, at, VIEW.height], 'rgba(0,0,0,0.45)', 1);
          if (axis) label(ctx, `y ${v}`, 4, Math.min(at + 2, VIEW.height - 24), 15);
          else label(ctx, `x ${v}`, Math.min(at + 2, VIEW.width - 60), VIEW.height - 24, 15);
        }
      }
      for (const { spot, x, y, tilt } of spots) {
        const [cx, cy, turn] = [x * scale + dx, y * scale + dy, (tilt * Math.PI) / 180], line = [cx, cy, cx + 60 * Math.sin(turn), cy - 60 * Math.cos(turn)] as const;
        stroke(ctx, line, '#ffffff', 7);
        stroke(ctx, line, '#e00000', 3);
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, 2 * Math.PI);
        ctx.fillStyle = '#e00000';
        ctx.fill();
        label(ctx, spot, cx + 10, cy + 6, 16);
      }
      return jpeg(files, canvas);
    },
  };
};

function stroke(ctx: Context, [x1, y1, x2, y2]: readonly [number, number, number, number], color: string, width: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
