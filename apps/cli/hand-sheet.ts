// Every pose of an asset side by side with the spots marked on it, to be looked over and approved by eye.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Files } from '#core';
import type { Taken } from '#contracts';
import type { HandMark } from '#knowledge';

const CELL = 300, TALL = 420, TEXT = 54, PAD = 0.06;
const COLOR = { user: '#059669', director: '#d97706' } as const;

/** A PNG: each picture with its number and name, the usual face on it, and its marks: green approved, orange the director's. */
export async function drawHandSheet(files: Files, asset: Taken, marks: Pick<HandMark, 'picture' | 'spot' | 'x' | 'y' | 'tilt' | 'by'>[]): Promise<Buffer> {
  const columns = Math.min(asset.pictures.length, 6), rows = Math.ceil(asset.pictures.length / columns);
  const canvas = createCanvas(columns * CELL, rows * (TALL + TEXT)), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const over = asset.card.kind === 'character' ? [...asset.faces.slice(0, 1), ...asset.worn] : [];
  for (const [i, picture] of asset.pictures.entries()) {
    const [left, top, right, bottom] = picture.box, pad = PAD * Math.max(right - left, bottom - top), cx = (i % columns) * CELL, cy = Math.floor(i / columns) * (TALL + TEXT);
    const scale = Math.min((CELL - 10) / (right - left + 2 * pad), (TALL - 10) / (bottom - top + 2 * pad));
    const at = (x: number, y: number): [number, number] => [cx + CELL / 2 + (x - (left + right) / 2) * scale, cy + TALL / 2 + (y - (top + bottom) / 2) * scale];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx + 4, cy + 4, CELL - 8, TALL + TEXT - 8);
    for (const part of [picture, ...over]) {
      const [l, t, r, b] = part.box, [x, y] = at(l, t);
      ctx.drawImage(await loadImage(files.pathOf(part.picture)), x, y, (r - l) * scale, (b - t) * scale);
    }
    const here = marks.filter(m => m.picture === picture.name);
    for (const m of here) {
      const [x, y] = at(m.x, m.y), turn = (m.tilt * Math.PI) / 180;
      for (const [width, color] of [[7, '#ffffff'], [3, COLOR[m.by]]] as const) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 40 * Math.sin(turn), y - 40 * Math.cos(turn));
        ctx.stroke();
      }
      ctx.fillStyle = COLOR[m.by];
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.font = 'bold 15px sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(m.spot, x + 10, y + 5);
      ctx.fillText(m.spot, x + 10, y + 5);
    }
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${i + 1}. ${picture.name}`, cx + 12, cy + TALL + 18);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = here.length ? '#374151' : '#b45309';
    ctx.fillText(here.length ? here.map(m => `${m.spot}${m.by === 'director' ? ' (đạo diễn)' : ''}`).join(', ') : 'chưa đánh dấu', cx + 12, cy + TALL + 38);
  }
  return canvas.toBuffer('image/png');
}
