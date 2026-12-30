// Shapes carried over from the old repository (BLUEPRINT 12.2), drawn another way (BLUEPRINT 19.12). Works on a 1920 x 1080 canvas.
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { drawPolygonPts, hash01 } from './helpers.mjs';

/** Shapes already blurred. There are 22 in all, and none depends on the frame or the film. */
const kept = new Map();

/**
 * A shape blurred once and kept, since blurring is what costs. Frames only move it, turn it and let it fade.
 * `paint` draws around (0, 0), and the shape reaches from there to `left`, `top`, `right` and `bottom`.
 */
function blurred(name, blur, [left, top, right, bottom], paint) {
  let one = kept.get(name);
  if (!one) {
    const room = blur * 4, x = Math.floor(left - room), y = Math.floor(top - room);
    const picture = createCanvas(Math.ceil(right + room) - x, Math.ceil(bottom + room) - y), on = picture.getContext('2d');
    on.filter = `blur(${blur}px)`;
    on.translate(-x, -y);
    paint(on);
    kept.set(name, (one = { picture, x, y }));
  }
  return one;
}

/** Each gives the shapes of one frame: what, where, how far turned, how solid. */
const FRONTS = {
  'leaves-edge': t => Array.from({ length: 14 }, (_, i) => {
    const left = i % 2 === 0, len = 160 + hash01(990 + i) * 190, wid = len * (0.34 + hash01(1020 + i) * 0.12);
    return {
      shape: blurred(`leaf ${i}`, 5, [-wid, -len, wid, 0], on => {
        const shade = Math.round(14 + hash01(1080 + i) * 26);
        on.fillStyle = `rgba(${shade},${shade + 24},${shade + 12},${0.74 + hash01(1110 + i) * 0.2})`;
        on.fill(new Path2D(`M 0 0 C ${wid} ${-len * 0.3}, ${wid} ${-len * 0.75}, 0 ${-len} C ${-wid} ${-len * 0.75}, ${-wid} ${-len * 0.3}, 0 0 Z`));
      }),
      x: left ? -40 + hash01(900 + i) * 430 : 1500 + hash01(900 + i) * 460,
      y: -50 + hash01(930 + i) * 300 + (i > 9 ? hash01(960 + i) * 280 : 0),
      turn: ((left ? 35 : -35) + (hash01(1050 + i) - 0.5) * 70 + Math.sin(t * 0.035 + i) * 3.2) * Math.PI / 180,
      alpha: 1,
    };
  }),
  sunbeams: t => [[120, 150], [420, 110], [760, 190], [1180, 100]].map(([x, wide], i) => ({
    shape: blurred(`beam ${i}`, 10, [0, 0, wide + 520, 1200], on => {
      const light = on.createLinearGradient(0, 0, 0, 1200);
      light.addColorStop(0, 'rgba(255,244,205,0.34)');
      light.addColorStop(1, 'rgba(255,244,205,0)');
      on.fillStyle = light;
      drawPolygonPts(on, [[0, 0], [wide, 0], [wide + 520, 1200], [300, 1200]]);
      on.fill();
    }),
    x,
    y: -60,
    turn: 0,
    alpha: (0.78 + 0.22 * Math.sin(t * 0.02)) * (0.7 + 0.3 * Math.sin(t * 0.015 + i)),
  })),
  'mist-low': t => Array.from({ length: 4 }, (_, i) => {
    const wide = 620 + i * 40, tall = 105 + (i % 2) * 30;
    return {
      shape: blurred(`mist ${i}`, 22, [-wide, -tall, wide, tall], on => {
        on.fillStyle = `rgba(226,232,240,${0.2 + (i % 2) * 0.06})`;
        on.beginPath();
        on.ellipse(0, 0, wide, tall, 0, 0, Math.PI * 2);
        on.fill();
      }),
      x: 300 + i * 480 + Math.sin(t * 0.012 + i * 1.7) * 140,
      y: 1045 - (i % 2) * 35,
      turn: 0,
      alpha: 1,
    };
  }),
};

export function drawForeground(ctx, { preset, opacity, frame }) {
  if (opacity <= 0.001) return;
  for (const { shape, x, y, turn, alpha } of FRONTS[preset](frame)) {
    ctx.save();
    ctx.globalAlpha = opacity * alpha;
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.drawImage(shape.picture, shape.x, shape.y);
    ctx.restore();
  }
}
