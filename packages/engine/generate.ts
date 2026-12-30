import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Files, Tool } from '#core';
import { Drawing, type GeneratedPicture } from '#contracts';

// Only emit geometry and solid paints. Model text never becomes raw XML or executable code.
function svgOf({ width, height, layers }: Drawing) {
  const groups = layers.map(layer => {
    const shapes = layer.shapes.map(s => {
      const paint = `fill="${s.fill ?? 'none'}" stroke="${s.stroke ?? 'none'}" stroke-width="${s.width}"`;
      if ('path' in s) return `<path d="${s.path}" ${paint}/>`;
      if ('ellipse' in s) {
        const [cx, cy, rx, ry] = s.ellipse;
        return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${paint}/>`;
      }
      const [x, y, w, h] = s.rect;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${s.radius}" ${paint}/>`;
    });
    return `<g id="${layer.name}">${shapes.join('')}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" stroke-linejoin="round" stroke-linecap="round">${groups.join('')}</svg>`;
}

export const picturesGenerateTool = (files: Files): Tool => ({
  name: 'pictures.generate',
  version: 1,
  needs: 'render',
  async call(input: unknown): Promise<GeneratedPicture> {
    const drawing = Drawing.parse(input), { width, height } = drawing;
    const source = Buffer.from(svgOf(drawing));
    const canvas = createCanvas(width, height), c = canvas.getContext('2d');
    c.drawImage(await loadImage(source), 0, 0);
    const pixels = canvas.data();
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!pixels[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
    if (!right) throw Error('Ảnh trống. Kiểm tra tọa độ và màu tô.');
    const cut = createCanvas(right - left, bottom - top);
    cut.getContext('2d').drawImage(canvas, -left, -top);
    return { source: files.put(source, 'svg'), picture: files.put(cut.toBuffer('image/png'), 'png'),
      canvas: [width, height], box: [left, top, right, bottom] };
  },
});

