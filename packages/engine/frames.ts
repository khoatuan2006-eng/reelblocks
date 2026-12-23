import { createCanvas, type Canvas, type SKRSContext2D as Context } from '@napi-rs/canvas';
import type { Files, Tool } from '#core';
import { VIEW, type Beat, type Taken } from '#contracts';
import { entry, Theatre } from './draw.ts';
import { at, gauge, lookAt, through, type Film } from './stage.ts';
import { boxOf, label } from './words.ts';

export interface FrameJob {
  film: Film;
  /** Whose words run along the bottom. */
  beats: Beat[];
  /** `moment` goes from 0, when nothing is left of the cut before, to 1, the last frame. */
  shots: { cut: string; moment: number; ruler?: boolean }[];
  /** All shots side by side on one picture, each with its cut and moment. Otherwise one picture each. */
  sheet: boolean;
}
export interface Frames {
  pictures: string[];
  /** Words that the edge of the picture cuts off. */
  cropped: { cut: string; text: string }[];
}

const jpeg = async (files: Files, canvas: Canvas): Promise<string> => files.put(await canvas.encode('jpeg', 90), 'jpg');

/** Tool `frames.draw`: moments of a scene as a viewer sees them. */
export const framesDrawTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'frames.draw',
    version: 1,
    needs: 'render',
    async call({ film, beats, shots, sheet }: FrameJob): Promise<Frames> {
      const across = !sheet ? 1 : shots.length <= 1 ? 1 : shots.length <= 4 ? 2 : shots.length <= 9 ? 3 : 4, width = VIEW.width / across, height = VIEW.height / across;
      const canvas = sheet ? createCanvas(VIEW.width, height * Math.ceil(shots.length / across)) : null, pictures: string[] = [];
      for (const [i, { cut: id, moment, ruler }] of shots.entries()) {
        const index = film.cuts.findIndex(c => c.id === id), cut = film.cuts[index];
        if (!cut) throw Error(`Không có cut ${id}`);
        const start = film.cuts.slice(0, index).reduce((sum, c) => sum + c.frames, 0), first = entry(cut);
        const local = Math.round(first + moment * (cut.frames - 1 - first));
        const frame = await stage.frame(film, start + local, sheet ? width : VIEW.width, beats);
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
      return { pictures, cropped };
    },
  };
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

/** Tool `cast.sheet`: every pose, or every face on its body, numbered in the order of the asset's own lists. */
export const castSheetTool = (files: Files): Tool => {
  const stage = new Theatre(files);
  return {
    name: 'cast.sheet',
    version: 1,
    needs: 'render',
    async call({ asset, show }: { asset: Taken; show: 'pictures' | 'faces' }): Promise<string[]> {
      const cells = asset[show], faces = show === 'faces', columns = faces ? 10 : cells.length <= 4 ? cells.length : cells.length <= 10 ? 5 : 7, rows = faces ? 6 : 4;
      const w = VIEW.width / columns, h = cells.length <= 4 ? 560 : faces ? 124 : 262, sheets: string[] = [];
      const usual = [...asset.faces].map(f => f.box[2] - f.box[0]).sort((a, b) => a - b)[Math.floor(asset.faces.length / 2)] ?? 0;
      const face = asset.faces.find(f => /微笑|平静|正常/.test(f.name)) ?? asset.faces[0], body = asset.pictures.find(p => /站立|站/.test(p.name)) ?? asset.pictures[0]!;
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
          label(ctx, String(from + i + 1), x + 3, y + 3, 16);
        }
        sheets.push(await jpeg(files, canvas));
      }
      return sheets;
    },
  };
};
