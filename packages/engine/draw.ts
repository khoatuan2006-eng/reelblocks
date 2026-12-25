import { createCanvas, loadImage, Path2D, type Canvas, type Image, type SKRSContext2D as Context } from '@napi-rs/canvas';
import type { Files } from '#core';
import { EFFECTS, entryOf, FPS, lettersBy, VIEW, type Beat, type Box, type Cutout, type Effect } from '#contracts';
import { HEX, mix, seeThrough } from './colors.ts';
import {
  buildMoodFilterCss, compileLightingOverlay, compileMoodOverlay, drawEmote, drawForeground, drawImpact, drawLighting, drawLightning,
  drawLines, drawMood, drawParticles, drawSlashWave, LINE_PRESETS, PARTICLE_PRESETS,
} from './effects/index.mjs';
import { guides, lidsOf, sleepOf, type Lids, type Mask, type Sleep } from './lids.ts';
import { at, cutAt, frameOf, jitter, lookAt, placeMatrix, stacked, thingAt, through, type Film, type Look, type Shot, type Shown } from './stage.ts';
import { captionAt, drawCaption, drawWords } from './words.ts';

/** The carried-over effects count in these, 1.5 times the units of `VIEW`. */
const WIDE = 1920, TALL = 1080, MORE = WIDE / VIEW.width;
/** Pictures kept open at once. */
const OPEN = 60;

/** Draws frames. Holds the pictures it opened, so keep one for as long as frames are wanted. */
export class Theatre {
  readonly #files: Files;
  readonly #open = new Map<string, Image>();
  readonly #blinks: boolean;
  /** By the picture of a face at rest, and of any face. */
  readonly #sleep = new Map<string, Promise<Sleep | null>>();
  readonly #lids = new Map<string, Promise<Lids | null>>();

  /** `blinks` is for moving pictures: a still might be taken with the eyes shut. */
  constructor(files: Files, { blinks = false } = {}) {
    this.#files = files;
    this.#blinks = blinks;
  }

  /** `beats` are the words to run along the bottom; none for a picture without captions. */
  async frame(film: Film, n: number, width: number, beats: readonly Beat[] = []): Promise<Canvas> {
    const now = cutAt(film, n), scale = width / WIDE, canvas = createCanvas(width, Math.round((width * TALL) / WIDE)), ctx = canvas.getContext('2d');
    const entering = entryOf(now.cut);
    if (now.local < entering) await this.#enter(ctx, film, now, (now.local + 1) / (entering + 1), scale);
    else ctx.drawImage(await this.#cut(film, now.cut, now.start, now.local, scale), 0, 0);
    ctx.setTransform(scale * MORE, 0, 0, scale * MORE, 0, 0);
    const read = now.cut.caption ? readingAt(film, n, beats) : [];
    if (read.length) drawCaption(ctx, read);
    return canvas;
  }

  async #enter(ctx: Context, film: Film, { index, cut, local, start }: ReturnType<typeof cutAt>, p: number, scale: number): Promise<void> {
    const { width, height } = ctx.canvas, before = film.cuts[index - 1];
    const next = await this.#cut(film, cut, start, local, scale);
    ctx.fillStyle = cut.enter === 'white' ? '#ffffff' : '#000000';
    ctx.fillRect(0, 0, width, height);
    const old = before && (await this.#cut(film, before, start - before.frames, before.frames - 1, scale));
    if (cut.enter === 'black' || cut.enter === 'white') {
      const picture = p < 0.5 ? old : next;
      ctx.globalAlpha = Math.abs(2 * p - 1);
      if (picture) ctx.drawImage(picture, 0, 0);
    } else {
      if (old) ctx.drawImage(old, 0, 0);
      if (cut.enter === 'dissolve') ctx.globalAlpha = p;
      else {
        const eased = p * p * (3 - 2 * p), edge = Math.round(width * eased);
        ctx.beginPath();
        ctx.rect(cut.enter === 'wipe-left' ? width - edge : 0, 0, edge, height);
        ctx.clip();
      }
      ctx.drawImage(next, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  /** One cut by itself: place, things, effects and bubbles. */
  async #cut(film: Film, cut: Shot, start: number, local: number, scale: number): Promise<Canvas> {
    const canvas = createCanvas(Math.round(WIDE * scale), Math.round(TALL * scale)), ctx = canvas.getContext('2d');
    const running = cut.effects.flatMap(effect => {
      const from = frameOf(cut, effect.at), until = Math.max(from + 1, frameOf(cut, effect.until));
      return local >= from && local <= until ? [{ effect, local: local - from, frames: until - from, p: (local - from) / (until - from), frame: start + local }] : [];
    });
    const named = (name: Effect['name']) => running.filter(r => r.effect.name === name);
    let look = lookAt(cut, local);
    for (const { effect, p } of named('shake')) look = shaken(look, 10 * effect.strength * (1 - p), start + local);

    // Everything in the place, through the camera.
    const view = through(look), unit = scale * MORE;
    const scene = () => ctx.setTransform(unit * view[0], 0, 0, unit * view[3], unit * view[4], unit * view[5]);
    const place = film.cast[cut.place];
    const picture = place?.pictures.find(p => p.name === cut.placePicture);
    if (!place || !picture) throw Error(`${cut.id}: bối cảnh "${cut.place}" không có hình "${cut.placePicture}"`);
    const drawPlace = () => (ctx.transform(...placeMatrix(picture)), this.put(ctx, picture));
    scene();
    await drawPlace();

    const shown = cut.things.map(t => thingAt(film, cut, start, t.name, local));
    for (const { one, covered } of stacked(shown)) {
      if (one.thing.shadow) scene(), drawShadow(ctx, one);
      const mine = running.filter(r => r.effect.on === one.thing.name);
      for (const r of mine) {
        if (r.effect.name === 'aura') scene(), await this.#aura(ctx, one, r);
        if (r.effect.name !== 'trail') continue;
        for (const ago of [9, 6, 3]) {
          if (ago > local) continue;
          scene();
          await this.#sprite(ctx, thingAt(film, cut, start, one.thing.name, local - ago), HEX[r.effect.color], (0.5 - ago * 0.035) * Math.min(1, r.effect.strength));
        }
      }
      scene();
      const dark = mine.find(r => r.effect.name === 'silhouette');
      await this.#sprite(ctx, one, dark ? HEX[dark.effect.color] : null, 1, dark ? Math.min(1, dark.effect.strength) * swell(dark) : 1);
      for (const { points } of cut.covers.filter(c => covered.includes(c.over))) {
        ctx.save();
        scene();
        ctx.beginPath();
        for (const [x, y] of points) ctx.lineTo(x, y);
        ctx.clip();
        await drawPlace();
        ctx.restore();
      }
    }

    // Everything on top of the picture.
    const whole = () => ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const r of running) {
      const { name } = r.effect;
      whole();
      ctx.save();
      if (name === 'memory' || name === 'cold-memory') filtered(ctx, buildMoodFilterCss({ preset: MOODS[name], opacity: Math.min(1, r.effect.strength) * swell(r) }));
      else if (name === 'negative') filtered(ctx, 'grayscale(1) contrast(3) invert(1)');
      ctx.restore();
      ctx.save();
      if ((EFFECTS.spot as readonly string[]).includes(name)) {
        const [x, y] = at(view, [r.effect.x, r.effect.y]);
        spot(ctx, r, x * MORE, y * MORE, r.effect.size * look.zoom * MORE, scale);
      } else if ((EFFECTS.screen as readonly string[]).includes(name)) screen(ctx, r);
      else if (name in MARKS) {
        const one = shown.find(s => s.thing.name === r.effect.on);
        if (one) mark(ctx, r, one, at(view, one.head), look.zoom, scale);
      }
      ctx.restore();
    }

    ctx.setTransform(unit, 0, 0, unit, 0, 0);
    for (const words of cut.words) {
      const from = frameOf(cut, words.at), until = frameOf(cut, words.until);
      if (local < from || local > until) continue;
      const speaker = shown.find(s => s.thing.name === words.by);
      drawWords(ctx, words, speaker ? at(view, speaker.head) : null, local - from, until - from + 1, words.until === 1);
    }
    return canvas;
  }

  /** A picture where its asset's canvas is now. */
  async put(ctx: Context, { picture, box }: Cutout): Promise<void> {
    lay(ctx, await this.#picture(picture), box);
  }

  /** One part of a thing, with its eyes shut as far as they are. */
  async #part(ctx: Context, part: Cutout, blink: Shown['blink']): Promise<void> {
    const lids = this.#blinks && blink?.face === part ? await this.#lidsOf(part, blink.set) : null;
    if (lids) lay(ctx, lids[blink!.lid], lids.box);
    else await this.put(ctx, part);
  }

  #lidsOf(face: Cutout, set: Cutout[]): Promise<Lids | null> {
    const mask = async ({ picture, box }: Cutout): Promise<Mask> => ({ image: await this.#picture(picture), box });
    const once = <T>(all: Map<string, Promise<T>>, key: string, make: () => Promise<T>) => all.get(key) ?? all.set(key, make()).get(key)!;
    return once(this.#lids, face.picture, async () => {
      const { calm, shut } = guides(set);
      const sleep = calm && (await once(this.#sleep, calm.picture, async () => sleepOf(await mask(calm), await Promise.all(shut.map(mask)))));
      return sleep ? lidsOf(await mask(face), sleep) : null;
    });
  }

  /** `paint` covers `covered` of the thing with one colour. */
  async #sprite(ctx: Context, { parts, blink, matrix, opacity }: Shown, paint: string | null, strength: number, covered = 1): Promise<void> {
    const alpha = opacity * strength;
    if (alpha <= 0.002) return;
    ctx.transform(...matrix);
    if (!paint && alpha > 0.998) {
      for (const part of parts) await this.#part(ctx, part, blink);
      return;
    }
    // Drawn aside in one piece, or the body would show through the face.
    const aside = createCanvas(ctx.canvas.width, ctx.canvas.height), on = aside.getContext('2d');
    on.setTransform(ctx.getTransform());
    for (const part of parts) await this.#part(on, part, blink);
    on.setTransform(1, 0, 0, 1, 0, 0);
    if (paint) {
      on.globalCompositeOperation = 'source-atop';
      on.globalAlpha = covered;
      on.fillStyle = paint;
      on.fillRect(0, 0, aside.width, aside.height);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(aside, 0, 0);
    ctx.globalAlpha = 1;
  }

  /** Light that licks up around the outline of a thing. */
  async #aura(ctx: Context, one: Shown, run: Running): Promise<void> {
    const { width, height } = ctx.canvas, color = HEX[run.effect.color], place = ctx.getTransform(), strength = run.effect.strength * swell(run);
    const outline = createCanvas(width, height), on = outline.getContext('2d');
    on.setTransform(place);
    await this.#sprite(on, { ...one, opacity: 1 }, color, 1);
    const [x, y] = at([place.a, place.b, place.c, place.d, place.e, place.f], one.foot), size = one.thing.size * place.a, beat = Math.floor(run.frame / 3) * 3;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Dark light would vanish if it were added to the picture.
    if (run.effect.color !== 'black') ctx.globalCompositeOperation = 'screen';
    for (const [i, grow] of [0.2, 0.13, 0.07, 0.03].entries()) {
      const tall = 1 + grow * (1 + 0.35 * jitter(31 + i, beat)), wide = 1 + grow * 0.8;
      ctx.setTransform(wide, 0.0, 0.05 * jitter(47 + i, beat) * grow * 5, tall, x - wide * x - 0.05 * jitter(47 + i, beat) * grow * 5 * y, y - tall * y);
      ctx.filter = `blur(${(size * grow * 0.13 + 1).toFixed(1)}px) brightness(${(1 + i * 0.25).toFixed(2)})`;
      ctx.globalAlpha = Math.min(1, strength * (0.4 + i * 0.16)) * one.opacity;
      ctx.drawImage(outline, 0, 0);
    }
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  async #picture(name: string): Promise<Image> {
    let image = this.#open.get(name);
    if (image) this.#open.delete(name);
    else image = await loadImage(this.#files.pathOf(name));
    this.#open.set(name, image);
    if (this.#open.size > OPEN) this.#open.delete(this.#open.keys().next().value!);
    return image;
  }
}

function lay(ctx: Context, image: Image | Canvas, [x0, y0, x1, y1]: Box): void {
  const { a, b } = ctx.getTransform();
  // Bicubic skips pixels when a picture is made much smaller; the other way averages them.
  ctx.imageSmoothingQuality = (Math.hypot(a, b) * (x1 - x0)) / image.width < 0.6 ? 'medium' : 'high';
  ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0);
}

/** The words of the beat being read at frame `n`. */
function readingAt(film: Film, n: number, beats: readonly Beat[]): string[] {
  let start = 0;
  for (const read of film.timing.beats) {
    const heard = n - start - read.before;
    if (n < start + read.frames) {
      const quote = beats.find(b => b.id === read.beat)?.quote;
      return quote && heard >= 0 && heard <= read.sound ? captionAt(quote, lettersBy(read, quote, heard / FPS)) : [];
    }
    start += read.frames;
  }
  return [];
}

interface Running {
  effect: Effect;
  /** Counted from where it starts. */
  local: number;
  frames: number;
  p: number;
  /** Counted over the scene. */
  frame: number;
}

const helpers = { Path2DCtor: Path2D };
const MOODS = { tension: 'tension', danger: 'danger', memory: 'flashback', 'cold-memory': 'flashback-cold' } as const;
const FRONT = { mist: 'mist-low', sunbeams: 'sunbeams', leaves: 'leaves-edge' } as const;
const LINES = { 'speed-lines': 'speed-horiz', 'focus-lines': 'focus' } as const;
const MARKS = { shock: 'shock', question: 'question', anger: 'anger', sweat: 'sweat', idea: 'spark', silence: 'silence' } as const;
const SLASHES = { slash: 'diagonal-slash', 'cross-slash': 'cross-slash', claw: 'claw-slash', shockwave: 'shockwave' } as const;
/** Times more bits than the old film engine drew, which were lost in a busy place. */
const THICK = { rain: 4, dust: 1.6, smoke: 1.4, sparks: 3.5, embers: 3.5, wind: 2.5 };
const mapped = <T extends object>(map: T, name: string): T[keyof T] | undefined => (map as Record<string, T[keyof T]>)[name];

/** Comes and goes softly instead of blinking. What lasts to the edge of a cut is already there, and goes on: rain does not stop for a cut. */
const swell = ({ effect, local, frames }: Running): number => {
  const soft = Math.min(8, frames / 4);
  return Math.max(0, Math.min(1, effect.at === 0 ? 1 : (local + 1) / soft, effect.until === 1 ? 1 : (frames - local + 1) / soft));
};

/** Closer by just as much as it swings, so that no edge of the place comes into view. */
const shaken = ({ x, y, zoom }: Look, far: number, frame: number): Look => ({
  x: x + (far * jitter(11, frame)) / zoom,
  y: y + (far * 0.56 * jitter(23, frame)) / zoom,
  zoom: zoom * (1 + (2.2 * far) / VIEW.width),
});

function filtered(ctx: Context, filter: string): void {
  if (!filter) return;
  const { width, height } = ctx.canvas, copy = createCanvas(width, height);
  copy.getContext('2d').drawImage(ctx.canvas, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = filter;
  ctx.drawImage(copy, 0, 0);
  ctx.filter = 'none';
}

function drawShadow(ctx: Context, { thing, foot: [x, y], lift, shape, opacity }: Shown): void {
  const wide = thing.size * Math.min(0.9, shape[0]) * 0.5 * (1 - Math.min(0.5, lift * 2));
  ctx.save();
  ctx.globalAlpha = opacity * (1 - Math.min(0.7, lift * 4));
  ctx.translate(x, y + lift * thing.size);
  ctx.scale(1, 0.2);
  const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, wide);
  fill.addColorStop(0, 'rgba(4,6,12,0.5)');
  fill.addColorStop(0.55, 'rgba(4,6,12,0.28)');
  fill.addColorStop(1, 'rgba(4,6,12,0)');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, wide, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

function mark(ctx: Context, { effect, local, frames }: Running, one: Shown, [x, y]: [number, number], zoom: number, scale: number): void {
  const size = (Math.max(0.5, Math.min(2.6, (one.thing.size * zoom) / 420)) * effect.strength * MORE);
  const grown = Math.min(1, (local + 1) / 6), side = x > VIEW.width * 0.8 ? -1 : 1;
  ctx.translate(x * MORE + side * 58 * size, y * MORE - 58 * size);
  ctx.scale(size, size);
  drawEmote(ctx, { preset: mapped(MARKS, effect.name), left: -38, top: -38, opacity: Math.min(1, (frames - local + 1) / 5), scale: 1 + 0.4 * Math.sin(grown * Math.PI) * (1 - grown), rotateDeg: side * 8, local }, helpers, scale * size);
}

/** (x, y) and `size` are in 1920 x 1080. */
function spot(ctx: Context, run: Running, x: number, y: number, size: number, scale: number): void {
  const { effect, local, frames, p, frame } = run, color = HEX[effect.color];
  if (effect.name === 'lamp' || effect.name === 'spotlight') {
    const lit = { preset: effect.name === 'lamp' ? 'point' : 'spotlight', from: 0, to: frames, x, y, radius: size / 2, intensity: 1, darkness: Math.min(0.92, 0.6 * effect.strength), color: seeThrough(mix(color, '#fff3c4', 0.4), effect.name === 'lamp' ? 0.42 : 0.24) };
    return drawLighting(ctx, { ...compileLightingOverlay(lit, local), opacity: swell(run) });
  }
  const put = (native: number) => {
    ctx.translate(x, y);
    ctx.scale(size / native, size / native);
    ctx.globalAlpha = Math.min(1, effect.strength);
  };
  const slash = mapped(SLASHES, effect.name);
  if (slash) {
    put(slash === 'shockwave' ? WIDE : 2000);
    drawSlashWave(ctx, { style: slash, colors: { core: mix(color, '#ffffff', 0.9), edge: color, accent: mix(color, '#ffffff', 0.35) }, cx: 0, cy: 0, angle: effect.angle, p, local, dur: frames, frame }, helpers, scale);
  } else if (effect.name === 'impact') {
    put(740);
    drawImpact(ctx, { p, cx: 0, cy: 0, color });
  } else if (effect.name === 'debris') {
    put(560);
    drawParticles(ctx, { preset: { ...PARTICLE_PRESETS.debris, color: mix(color, '#ffffff', 0.5), accent: color }, x: 0, y: 0, frame, local, dur: frames, opacity: Math.min(1, effect.strength) });
  } else if (effect.name === 'lightning') {
    // Strikes down to (x, y).
    ctx.translate(x, y);
    ctx.scale(size / TALL, size / TALL);
    ctx.translate(0, -TALL);
    // It flickers, but never goes out: whoever looks at one frame has to find it.
    ctx.globalAlpha = Math.min(1, effect.strength) * (Math.floor(local / 3) % 3 === 2 ? 0.45 : 1);
    drawLightning(ctx, { x: 0, color, frame });
  }
}

function screen(ctx: Context, run: Running): void {
  const { effect, local, frames, p, frame } = run, opacity = Math.min(1, effect.strength) * swell(run), { name } = effect;
  const front = mapped(FRONT, name), lines = mapped(LINES, name), mood = mapped(MOODS, name);
  const bits = PARTICLE_PRESETS[name];
  // Strength is how much of it there is, more than how solid it looks.
  if (bits) drawParticles(ctx, { preset: { ...bits, count: Math.round(bits.count * THICK[name as keyof typeof THICK] * effect.strength) }, frame, local: frame, dur: frames, opacity: swell(run) });
  else if (front) drawForeground(ctx, { preset: front, opacity, frame, ox: 0, oy: 0, sc: 1 }, helpers);
  else if (lines) drawLines(ctx, { preset: LINE_PRESETS[lines], color: seeThrough(HEX[effect.color], 0.5), opacity, frame });
  else if (mood) drawMood(ctx, compileMoodOverlay({ preset: mood, from: 0, opacity }, local));
  else if (name === 'sunset' || name === 'night' || name === 'alarm') drawLighting(ctx, { ...compileLightingOverlay({ preset: name, from: 0, to: frames }, local), opacity: opacity * (name === 'alarm' ? 0.6 + 0.4 * Math.sin(frame * 0.28) : 1) });
  else if (name === 'flash' || name === 'darken') {
    ctx.globalAlpha = name === 'flash' ? Math.min(1, effect.strength) * (1 - p) ** 1.5 : 0.6 * opacity;
    ctx.fillStyle = name === 'flash' ? HEX[effect.color] : '#05070d';
    ctx.fillRect(0, 0, WIDE, TALL);
  }
}
