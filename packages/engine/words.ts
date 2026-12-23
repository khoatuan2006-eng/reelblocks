import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, type SKRSContext2D as Context } from '@napi-rs/canvas';
import { VIEW, type Words } from '#contracts';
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
const STYLES: Record<Exclude<Words['kind'], 'sound'>, Style> = {
  speech: { weight: 600, size: 34, pad: [32, 20], fill: '#fffefa', text: INK },
  shout: { weight: 800, size: 42, pad: [48, 36], fill: '#fff8dc', text: INK },
  thought: { weight: 500, size: 32, pad: [40, 29], fill: '#f6f8fc', text: '#2b3140' },
  whisper: { weight: 500, size: 30, pad: [30, 18], fill: '#eef1f5', text: '#4a5260' },
  sign: { weight: 700, size: 34, pad: [30, 14], fill: 'rgba(13,15,21,0.8)', text: '#fdfaf0' },
};
const LINE = 1.24;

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
  const { weight, size, pad } = STYLES[words.kind], font = `${weight} ${size}px "${TALK}"`;
  const { lines, width } = wrap(font, words.text, words.width);
  return { font, size, lines, w: width + 2 * pad[0], h: lines.length * size * LINE + 2 * pad[1] };
}

/** The corners of what is drawn: left, top, right, bottom, in pixels of the picture. */
export function boxOf(words: Words): [number, number, number, number] {
  const { w, h } = lay(words), turn = (words.tilt * Math.PI) / 180, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
  const wide = (w * cos + h * sin) / 2, tall = (w * sin + h * cos) / 2;
  return [words.x - wide, words.y - tall, words.x + wide, words.y + tall];
}

type Point = readonly [number, number];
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

/** Draws the words with (0, 0) as their middle. `head` is where the speaker's head is from there. */
function bubble(ctx: Context, kind: Exclude<Words['kind'], 'sound'>, { w, h }: Laid, head: Point | null): void {
  const { fill } = STYLES[kind];
  ctx.fillStyle = fill;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  if (kind === 'sign') {
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = HEX.yellow;
    ctx.fillRect(-w / 2, -h / 2, 6, h);
    return;
  }
  ctx.lineWidth = kind === 'whisper' ? 2.5 : 3.5;
  const far = head ? Math.hypot(...head) : 0, angle = head ? Math.atan2(head[1], head[0]) : 0;
  const edge = 1 / (Math.abs((2 * Math.cos(angle)) / w) ** 4 + Math.abs((2 * Math.sin(angle)) / h) ** 4) ** 0.25;
  // Reaches toward the head, but stops short of the face.
  const reach = Math.min(edge + 70, edge + (far - edge) * 0.55), pointed = head !== null && far > edge + 24;

  if (kind === 'thought') {
    const round = rim(w, h, 13, 2.6);
    const cloud = () => {
      ctx.beginPath();
      for (const [i, [x, y]] of round.entries()) {
        const next = round[(i + 1) % round.length]!;
        if (!i) ctx.moveTo(x, y);
        ctx.quadraticCurveTo((x + next[0]) * 0.62, (y + next[1]) * 0.66, next[0], next[1]);
      }
      ctx.closePath();
    };
    cloud();
    ctx.stroke();
    ctx.fill();
    if (pointed) {
      for (const [along, r] of [[0.35, 9], [0.8, 5.5]] as const) {
        const d = edge * 1.12 + (reach - edge) * along;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * d, Math.sin(angle) * d, r, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fill();
      }
    }
    return;
  }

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
  if (kind === 'whisper') ctx.setLineDash([7, 6]);
  // Both outlines first, then both fills: the tail grows out of the body without a line between them.
  if (pointed) tail(), ctx.stroke();
  body();
  ctx.stroke();
  if (pointed) tail(), ctx.fill();
  body();
  ctx.fill();
  ctx.setLineDash([]);
}

/** `local` and `frames` count from the moment the words appear. `head` is in pixels of the picture. */
export function drawWords(ctx: Context, words: Words, head: Point | null, local: number, frames: number, last: boolean): void {
  const laid = lay(words), grown = Math.min(1, (local + 1) / 5), leaving = last ? 1 : Math.min(1, (frames - local) / 4);
  ctx.save();
  ctx.translate(words.x, words.y);
  ctx.globalAlpha = Math.max(0, Math.min(grown * 1.4, 1, leaving));
  const scale = words.kind === 'sound' ? 1 + 0.45 * (1 - grown) ** 2 : 0.86 + 0.14 * (1 - (1 - grown) ** 2);
  ctx.scale(scale, scale);
  ctx.rotate((words.tilt * Math.PI) / 180);
  ctx.font = laid.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (words.kind === 'sound') {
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
    // The head is seen from the turned bubble.
    const turn = (-words.tilt * Math.PI) / 180, dx = head ? head[0] - words.x : 0, dy = head ? head[1] - words.y : 0;
    bubble(ctx, words.kind, laid, head && [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)]);
    ctx.fillStyle = STYLES[words.kind].text;
    const top = (-laid.lines.length * laid.size * LINE) / 2;
    for (const [i, line] of laid.lines.entries()) ctx.fillText(line, 0, top + (i + 0.78) * laid.size * LINE);
  }
  ctx.restore();
}

const CAPTION = { size: 32, font: `600 32px "${TALK}"`, width: 900, bottom: 34 };
/** Longest caption of several phrases, in letters. A longer single phrase shows as two lines. */
const GLANCE = 44;

/** What shows at once: whole phrases, short enough to read at a glance. */
function captionsOf(quote: string): string[][] {
  const shown: string[] = [];
  for (const phrase of quote.replace(/\s+/g, ' ').trim().split(/(?<=[,.!?;:…]["”»’)]*) /)) {
    const last = shown.at(-1);
    if (last !== undefined && last.length + 1 + phrase.length <= GLANCE) shown[shown.length - 1] = `${last} ${phrase}`;
    else shown.push(phrase);
  }
  return shown.flatMap(text => {
    const { lines } = wrap(CAPTION.font, text, CAPTION.width);
    return Array.from({ length: Math.ceil(lines.length / 2) }, (_, i) => lines.slice(i * 2, i * 2 + 2));
  });
}

/** The part of `quote` being read when `along` (0 to 1) of it has been heard. */
export function captionAt(quote: string, along: number): string[] {
  const all = captionsOf(quote), lengths = all.map(rows => rows.join(' ').length), total = lengths.reduce((sum, l) => sum + l, 0);
  let heard = 0;
  return all.find((_, i) => along * total < (heard += lengths[i]!)) ?? all.at(-1) ?? [];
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
