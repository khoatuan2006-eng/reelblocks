import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, type SKRSContext2D as Context } from '@napi-rs/canvas';
import { phrasesOf, VIEW, type Words } from '#contracts';
import { HEX, INK, seeThrough } from './colors.ts';

const TALK = 'Reel Talk', LETTERS = 'Reel Letters';
for (const [file, name] of [['baloo2-variable.ttf', TALK], ['pottaone-regular.ttf', LETTERS]] as const) {
  if (!GlobalFonts.registerFromPath(fileURLToPath(new URL(`fonts/${file}`, import.meta.url)), name)) throw Error(`Không mở được phông chữ ${file}`);
}

interface Style {
  weight: number;
  size: number;
  /** Room left and right, above and below the words. */
  pad: [number, number];
  fill: string;
  text: string;
}
type Plate = Bubble['kind'] | 'sign';
const STYLES: Record<Plate, Style> = {
  speech: { weight: 600, size: 34, pad: [32, 20], fill: '#fffefa', text: INK },
  shout: { weight: 800, size: 42, pad: [48, 36], fill: '#fff8dc', text: INK },
  sign: { weight: 700, size: 34, pad: [30, 14], fill: 'rgba(13,15,21,0.8)', text: '#fdfaf0' },
};
const LINE = 1.24;

export type Point = readonly [number, number];
/** What somebody says, piece after piece in one bubble that does not move or grow. (x, y) is its middle, in pixels of the picture. */
export interface Bubble {
  kind: 'speech' | 'shout';
  x: number;
  y: number;
  w: number;
  h: number;
  /** The lines of every piece, and those that show. */
  all: string[][];
  lines: string[];
}

const ruler = createCanvas(1, 1).getContext('2d');

function wrap(font: string, text: string, width: number): { lines: string[]; width: number } {
  ruler.font = font;
  const lines: string[] = [];
  for (const row of text.split('\n')) {
    let line = '';
    for (const word of row.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ruler.measureText(longer).width > width) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    if (line) lines.push(line);
  }
  return { lines, width: Math.max(...lines.map(l => ruler.measureText(l).width)) };
}

interface Laid {
  font: string;
  size: number;
  lines: string[];
  /** Full size, padding included. */
  w: number;
  h: number;
}

function lay(words: Words): Laid {
  if (words.kind === 'sound') {
    ruler.font = `100px "${LETTERS}"`;
    const size = Math.min(320, (100 * words.width) / ruler.measureText(words.text).width);
    return { font: `${size}px "${LETTERS}"`, size, lines: [words.text], w: words.width, h: size * 1.15 };
  }
  return plate(words.kind, [words.text], words.width)[0]!;
}

/** Each text laid out by itself, no line wider than `width`. */
function plate(kind: Plate, texts: string[], width: number): Laid[] {
  const { weight, size, pad } = STYLES[kind], font = `${weight} ${size}px "${TALK}"`;
  return texts.map(text => {
    const { lines, width: wide } = wrap(font, text, width);
    return { font, size, lines, w: wide + 2 * pad[0], h: lines.length * size * LINE + 2 * pad[1] };
  });
}

/** A bubble that has room for any one of the pieces. Where it goes is not known yet. */
export function bubbleOf(kind: Bubble['kind'], pieces: string[], width: number): Bubble {
  const laid = plate(kind, pieces, width), all = laid.map(l => l.lines);
  return { kind, x: 0, y: 0, w: Math.max(...laid.map(l => l.w)), h: Math.max(...laid.map(l => l.h)), all, lines: all[0]! };
}

/** The corners of what is drawn: left, top, right, bottom, in pixels of the picture. */
export function boxOf(words: Words): [number, number, number, number] {
  const { w, h } = lay(words), turn = (words.tilt * Math.PI) / 180, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
  const wide = (w * cos + h * sin) / 2, tall = (w * sin + h * cos) / 2;
  return [words.x - wide, words.y - tall, words.x + wide, words.y + tall];
}

const trace = (ctx: Context, points: readonly Point[]): void => {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  ctx.closePath();
};

/** Points on a round-cornered box around (0, 0), evenly spread. */
function rim(w: number, h: number, count: number, power = 4): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    const r = 1 / (Math.abs((2 * c) / w) ** power + Math.abs((2 * s) / h) ** power) ** (1 / power);
    return [c * r, s * r] as const;
  });
}

/** The body of a bubble with (0, 0) as its middle. `head` is where the speaker's head is from there. */
function balloon(ctx: Context, { kind, w, h }: Bubble, head: Point): void {
  ctx.fillStyle = STYLES[kind].fill;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  const far = Math.hypot(...head), angle = Math.atan2(head[1], head[0]);
  const edge = 1 / (Math.abs((2 * Math.cos(angle)) / w) ** 4 + Math.abs((2 * Math.sin(angle)) / h) ** 4) ** 0.25;
  // Reaches toward the head, but stops short of the face.
  const reach = Math.min(edge + 70, edge + (far - edge) * 0.55), pointed = far > edge + 24;
  const tail = (): void => {
    const side = angle + Math.PI / 2, half = Math.min(15, h / 4), root = edge * 0.8;
    const foot = (sign: number): Point => [Math.cos(angle) * root + Math.cos(side) * half * sign, Math.sin(angle) * root + Math.sin(side) * half * sign];
    trace(ctx, [foot(1), [Math.cos(angle) * reach, Math.sin(angle) * reach], foot(-1)]);
  };
  const body = (): void => {
    if (kind === 'shout') {
      const spikes = rim(w * 1.02, h * 1.04, 2 * Math.round((w + h) / 38), 3);
      trace(ctx, spikes.map(([x, y], i) => (i % 2 ? [x * 0.9, y * 0.84] : [x * (1.03 + 0.05 * ((i / 2) % 3)), y * (1.06 + 0.07 * ((i / 2) % 2))])));
    } else {
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, 30));
    }
  };
  // Both outlines first, then both fills: the tail grows out of the body without a line between them.
  if (pointed) tail(), ctx.stroke();
  body();
  ctx.stroke();
  if (pointed) tail(), ctx.fill();
  body();
  ctx.fill();
}

/** Lines under one another, around (0, 0). */
function write(ctx: Context, kind: Plate, lines: string[]): void {
  const { weight, size, text } = STYLES[kind], top = (-lines.length * size * LINE) / 2;
  ctx.font = `${weight} ${size}px "${TALK}"`;
  ctx.fillStyle = text;
  for (const [i, line] of lines.entries()) ctx.fillText(line, 0, top + (i + 0.78) * size * LINE);
}

/** How far something has come that shows from its first frame, `local` 0, for `frames` frames, and how much of it is seen. */
const coming = (local: number, frames: number, last: boolean): { grown: number; seen: number } => {
  const grown = Math.min(1, (local + 1) / 5), leaving = last ? 1 : Math.min(1, (frames - local) / 4);
  return { grown, seen: Math.max(0, Math.min(grown * 1.4, 1, leaving)) };
};
const opening = (grown: number): number => 0.86 + 0.14 * (1 - (1 - grown) ** 2);

/** A bubble at one of its frames. `head` is in pixels of the picture. */
export function drawBubble(ctx: Context, bubble: Bubble & { head: Point; local: number; frames: number; last: boolean }): void {
  const { x, y, head, local, frames, last, kind, lines } = bubble, { grown, seen } = coming(local, frames, last), scale = opening(grown);
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = seen;
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  balloon(ctx, bubble, [head[0] - x, head[1] - y]);
  write(ctx, kind, lines);
  ctx.restore();
}

/** Drawn noises and signs. `local` and `frames` count from the moment they appear. */
export function drawWords(ctx: Context, words: Words, local: number, frames: number, last: boolean): void {
  const laid = lay(words), { grown, seen } = coming(local, frames, last), scale = words.kind === 'sound' ? 1 + 0.45 * (1 - grown) ** 2 : opening(grown);
  ctx.save();
  ctx.translate(words.x, words.y);
  ctx.globalAlpha = seen;
  ctx.scale(scale, scale);
  ctx.rotate((words.tilt * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (words.kind === 'sound') {
    ctx.font = laid.font;
    ctx.lineJoin = 'round';
    const y = laid.size * 0.33;
    ctx.strokeStyle = INK;
    ctx.lineWidth = laid.size * 0.2;
    ctx.strokeText(words.text, laid.size * 0.045, y + laid.size * 0.055);
    ctx.lineWidth = laid.size * 0.15;
    ctx.strokeText(words.text, 0, y);
    ctx.fillStyle = HEX[words.color];
    ctx.fillText(words.text, 0, y);
  } else {
    ctx.fillStyle = STYLES.sign.fill;
    ctx.fillRect(-laid.w / 2, -laid.h / 2, laid.w, laid.h);
    ctx.fillStyle = HEX.yellow;
    ctx.fillRect(-laid.w / 2, -laid.h / 2, 6, laid.h);
    write(ctx, 'sign', laid.lines);
  }
  ctx.restore();
}

const CAPTION = { size: 32, font: `600 32px "${TALK}"`, width: 900, bottom: 34 };
/** Letters read at a glance. A longer single phrase of a caption shows as two lines. */
export const GLANCE = 44;

/** As many of the parts together as are still read at a glance. */
export function merged(parts: string[]): string[] {
  const shown: string[] = [];
  for (const part of parts) {
    const last = shown.at(-1);
    if (last !== undefined && last.length + 1 + part.length <= GLANCE) shown[shown.length - 1] = `${last} ${part}`;
    else shown.push(part);
  }
  return shown;
}

/** What shows at once: whole phrases, short enough to read at a glance. */
function captionsOf(quote: string): string[][] {
  return merged(phrasesOf(quote).map(p => p.text)).flatMap(text => {
    const { lines } = wrap(CAPTION.font, text, CAPTION.width);
    return Array.from({ length: Math.ceil(lines.length / 2) }, (_, i) => lines.slice(i * 2, i * 2 + 2));
  });
}

/** The part of `quote` being read when so many letters of it were heard. */
export function captionAt(quote: string, letters: number): string[] {
  const all = captionsOf(quote);
  let shown = 0;
  return all.find(rows => letters < (shown += rows.join(' ').length + 1)) ?? all.at(-1) ?? [];
}

export function drawCaption(ctx: Context, rows: string[]): void {
  ctx.save();
  ctx.font = CAPTION.font;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = seeThrough('#0b0d12', 0.92);
  ctx.fillStyle = '#ffffff';
  for (const [i, row] of rows.entries()) {
    const y = VIEW.height - CAPTION.bottom - (rows.length - 1 - i) * CAPTION.size * 1.26;
    ctx.strokeText(row, VIEW.width / 2, y);
    ctx.fillText(row, VIEW.width / 2, y);
  }
  ctx.restore();
}

/** A small tag for people and models who look at the work, never part of a film. */
export function label(ctx: Context, text: string, x: number, y: number, size: number): void {
  ctx.save();
  ctx.font = `700 ${size}px "${TALK}"`;
  ctx.fillStyle = 'rgba(10,12,18,0.85)';
  ctx.fillRect(x, y, ctx.measureText(text).width + size * 0.7, size * 1.35);
  ctx.fillStyle = '#ffe066';
  ctx.fillText(text, x + size * 0.35, y + size * 1.02);
  ctx.restore();
}
