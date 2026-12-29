// Whole canvases changed in one go.
import { createCanvas, type Canvas } from '@napi-rs/canvas';

/** A canvas as large as another, with something drawn on it. */
export function sheet({ width, height }: Canvas, draw: (ctx: ReturnType<Canvas['getContext']>) => void): Canvas {
  const canvas = createCanvas(width, height);
  draw(canvas.getContext('2d'));
  return canvas;
}

/** Every pixel of a layer in one colour, `amount` of the way. */
export const covered = (layer: Canvas, color: string, amount: number): Canvas => sheet(layer, ctx => {
  ctx.drawImage(layer, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = amount;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, layer.width, layer.height);
});

export const filtered = (layer: Canvas, filter: string): Canvas => sheet(layer, ctx => {
  ctx.filter = filter;
  ctx.drawImage(layer, 0, 0);
});

/** Lighter, dark colours more than light ones, so that skin does not burn out to white. Black lines stay. */
export function lifted(layer: Canvas, amount: number): Canvas {
  const lift = Uint8ClampedArray.from({ length: 256 }, (_, v) => v + Math.min(1, amount) * v * (1 - v / 255)), image = layer.getContext('2d').getImageData(0, 0, layer.width, layer.height), { data } = image;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) for (let c = i; c < i + 3; c++) data[c] = lift[data[c]!]!;
  return sheet(layer, ctx => ctx.putImageData(image, 0, 0));
}

/** Colours times a colour, so that drawn lines stay. */
export function tinted(layer: Canvas, color: string, amount: number): Canvas {
  const full = sheet(layer, ctx => {
    ctx.drawImage(layer, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, layer.width, layer.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(layer, 0, 0);
  });
  return amount >= 1 ? full : sheet(layer, ctx => {
    ctx.globalAlpha = 1 - amount;
    ctx.drawImage(layer, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = amount;
    ctx.drawImage(full, 0, 0);
  });
}

/** Blurred by `radius` pixels. */
export const softened = (layer: Canvas, radius: number): Canvas => {
  const small = softly(layer, radius);
  return sheet(layer, ctx => {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, layer.width, layer.height);
  });
};

/** Blurred by `radius` pixels and left on a smaller canvas, to be drawn as large as the layer was. Nobody can tell, and it costs a fraction. */
export function softly(layer: Canvas, radius: number): Canvas {
  const { width, height } = layer, less = Math.max(1, Math.min(8, Math.floor(radius / 3))), w = Math.ceil(width / less), h = Math.ceil(height / less), edge = Math.ceil((radius / less) * 3);
  const small = createCanvas(w + 2 * edge, h + 2 * edge), on = small.getContext('2d');
  on.imageSmoothingQuality = 'medium';
  on.drawImage(layer, edge, edge, w, h);
  // What lies past the edge of the picture is taken to go on as it is at the edge, or the edge would turn see-through.
  for (const [sx, sw, dx, dw] of [[0, 1, 0, edge], [0, width, edge, w], [width - 1, 1, edge + w, edge]] as const) {
    for (const [sy, sh, dy, dh] of [[0, 1, 0, edge], [0, height, edge, h], [height - 1, 1, edge + h, edge]] as const) if (dx !== edge || dy !== edge) on.drawImage(layer, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  const blurred = filtered(small, `blur(${(radius / less).toFixed(2)}px)`);
  const inner = createCanvas(w, h);
  inner.getContext('2d').drawImage(blurred, -edge, -edge);
  return inner;
}
