import { createCanvas, loadImage, Path2D, type Canvas, type Image, type SKRSContext2D as Context } from '@napi-rs/canvas';
import type { Files } from '#core';
import { entryOf, FPS, kindOf, layersOf, lettersBy, VIEW, type Beat, type Box, type Cutout, type Effect } from '#contracts';
import { brighter, HEX, mix, seeThrough } from './colors.ts';
import {
  compileLightingOverlay, compileMoodOverlay, drawEmote, drawForeground, drawImpact, drawLighting, drawLightning,
  drawLines, drawMood, drawParticles, drawSlashWave, LINE_PRESETS, PARTICLE_PRESETS,
} from './effects/index.mjs';
import { drawAir } from './air.ts';
import type { Area } from './gpu.ts';
import { faded } from './fades.ts';
import { around, reachOf, swell, type Running } from './layers.ts';
import { looked } from './looks.ts';
import { drawMark, drawSeeingStars } from './marks.ts';
import { covered, softly } from './sheets.ts';
import { drawSpot } from './spots.ts';
import { drawWhole } from './whole.ts';
import { guides, lidsOf, sleepOf, type Lids, type Mask, type Sleep } from './lids.ts';
import { at, boxAround, cutAt, frameOf, jitter, lookAt, placeMatrix, stacked, thingAt, through, type Film, type Look, type Matrix, type Shot, type Shown } from './stage.ts';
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
  /** By the faces they are made from and where those lie: people of one kind share pictures, not places. */
  readonly #sleep = new Map<string, Promise<Sleep | null>>();
  readonly #lids = new Map<string, Promise<Lids | null>>();
  /** The place of the last frame, with its looks, once it is wanted a second time. */
  #ground: { key: string | false; canvas: Canvas | null } = { key: false, canvas: null };

  /** `blinks` is for moving pictures: a still might be taken with the eyes shut. */
  constructor(files: Files, { blinks = false } = {}) {
    this.#files = files;
    this.#blinks = blinks;
  }

  /** `beats` are the words to run along the bottom; none for a picture without captions. */
  async frame(film: Film, n: number, width: number, beats: readonly Pick<Beat, 'id' | 'quote'>[] = []): Promise<Canvas> {
    const now = cutAt(film, n), scale = width / WIDE, entering = entryOf(now.cut);
    const canvas = now.local < entering ? await this.#enter(film, now, (now.local + 1) / (entering + 1), scale) : await this.#cut(film, now.cut, now.start, now.local, scale), ctx = canvas.getContext('2d');
    ctx.setTransform(scale * MORE, 0, 0, scale * MORE, 0, 0);
    const read = now.cut.caption ? readingAt(film, n, beats) : [];
    if (read.length) drawCaption(ctx, read);
    return canvas;
  }

  async #enter(film: Film, { index, cut, local, start }: ReturnType<typeof cutAt>, p: number, scale: number): Promise<Canvas> {
    const width = Math.round(WIDE * scale), height = Math.round(TALL * scale), canvas = createCanvas(width, height), ctx = canvas.getContext('2d'), before = film.cuts[index - 1];
    const next = await this.#cut(film, cut, start, local, scale);
    ctx.save();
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
    ctx.restore();
    return canvas;
  }

  /** One cut by itself: place, things, effects and bubbles. */
  async #cut(film: Film, cut: Shot, start: number, local: number, scale: number): Promise<Canvas> {
    const canvas = createCanvas(Math.round(WIDE * scale), Math.round(TALL * scale)), ctx = canvas.getContext('2d');
    const shown = cut.things.map(t => thingAt(film, cut, start, t.name, local)), order = stacked(shown);
    // Whoever holds a thing by now, not at the start of the cut. In the order they are drawn.
    const layers = order.map(({ one }) => ({ name: one.thing.name, on: one.on }));
    const running = cut.effects.flatMap((effect): Lying[] => {
      const from = frameOf(cut, effect.at), until = Math.max(from + 1, frameOf(cut, effect.until));
      return local >= from && local <= until ? [{ effect, local: local - from, frames: until - from, p: (local - from) / (until - from), frame: start + local, kind: kindOf(effect.name), on: layersOf(effect, layers) }] : [];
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
    const layer = () => createCanvas(canvas.width, canvas.height), flat = (from: Context, picture: Canvas, alpha = 1) => {
      from.setTransform(1, 0, 0, 1, 0, 0);
      from.globalAlpha = alpha;
      from.drawImage(picture, 0, 0);
      from.globalAlpha = 1;
    };
    scene();
    const toPlace = ctx.getTransform(), near = unit * view[0], inPlace = [toPlace.a, toPlace.b, toPlace.c, toPlace.d, toPlace.e, toPlace.f] as const;
    const plain = async (on: Context) => (on.transform(...placeMatrix(picture)), this.put(on, picture)), changed = running.filter(r => r.kind === 'look' && r.on.place);
    // Under a camera that holds still the place is the same in every frame, and takes longer to draw than all that stands in it.
    const steady = changed.every(r => STEADY.has(r.effect.name)) && JSON.stringify([picture, inPlace, canvas.width, changed.map(r => [r.effect.name, r.effect.color, r.effect.strength * swell(r)])]);
    const again = steady !== false && steady === this.#ground.key;
    let ground = again ? this.#ground.canvas : null;
    if (!ground && (changed.length || again)) {
      const own = layer(), on = own.getContext('2d');
      on.setTransform(toPlace);
      await plain(on);
      ground = looked(own, changed, near);
    }
    this.#ground = { key: steady, canvas: ground };
    /** Under the transform of the place. */
    const drawPlace = async () => (ground ? flat(ctx, ground) : plain(ctx));
    await drawPlace();

    /** What some things cover together, in one colour, on a layer of just that part of the picture. */
    const shapeOf = async (some: Shown[], color: string, [left, top, wide, tall]: Area) => {
      const own = createCanvas(wide, tall), on = own.getContext('2d'), { a, b, c, d, e, f } = toPlace;
      for (const one of some) on.setTransform(a, b, c, d, e - left, f - top), await this.#sprite(on, { ...one, opacity: 1 }, color, 1);
      return own;
    };
    const inFront = (r: Lying) => {
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (r.kind === 'spot') {
        const [x, y] = at(view, [r.effect.x, r.effect.y]);
        spot(ctx, r, x * MORE, y * MORE, r.effect.size * look.zoom * MORE, scale);
      } else if (r.kind === 'mark') {
        for (const one of shown.filter(s => r.on.names.includes(s.thing.name))) ctx.save(), mark(ctx, r, one, at(view, one.head), look.zoom, scale), ctx.restore();
      } else screen(ctx, r);
      ctx.restore();
    };

    for (const { one, first, covered: over } of order) {
      const { name } = one.thing, mine = running.filter(r => r.on.names.includes(name));
      for (const r of running) if (r.effect.behind !== null && first.includes(r.effect.behind)) inFront(r);
      if (one.thing.shadow) scene(), drawShadow(ctx, one);
      // Light around some things together lies under the one furthest back.
      for (const r of mine.filter(r => r.kind === 'around' && r.on.names[0] === name)) {
        const group = shown.filter(s => r.on.names.includes(s.thing.name) && s.opacity >= 0.05), there = Math.max(0, ...group.map(s => s.opacity));
        if (!group.length) continue;
        const tall = Math.max(...group.map(s => s.thing.size)) * near, room = r.effect.name === 'aura' ? 3 * auraBlur(tall, AURA[0]) : reachOf(r.effect, near);
        // Nearly all of a picture is empty around one thing, and softening emptiness takes as long as softening light.
        const box: Area | null = room === null ? [0, 0, canvas.width, canvas.height] : boxAround(group, inPlace, room, canvas);
        if (!box) continue;
        const shape = await shapeOf(group, HEX[r.effect.color], box);
        if (r.effect.name === 'aura') {
          const foot = [group.reduce((sum, s) => sum + s.foot[0], 0) / group.length, Math.max(...group.map(s => s.foot[1]))] as const;
          aura(ctx, shape, box, r, at(inPlace, foot), tall, there);
        } else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = there;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(around(shape, r, near), ...box);
          ctx.globalAlpha = 1;
        }
      }
      for (const { effect } of mine.filter(r => r.effect.name === 'trail')) for (const ago of [9, 6, 3]) {
        if (ago > local) continue;
        scene();
        await this.#sprite(ctx, thingAt(film, cut, start, name, local - ago), HEX[effect.color], (0.5 - ago * 0.035) * Math.min(1, effect.strength));
      }
      const looks = mine.filter(r => r.kind === 'look' || r.effect.name === 'bevel'), dark = mine.find(r => r.effect.name === 'silhouette'), fading = one.opacity < 1 && mine.find(r => r.kind === 'fade');
      scene();
      if (one.opacity <= 0.002 || (!looks.length && !dark && !fading)) await this.#sprite(ctx, one, null, 1);
      else {
        let own = layer();
        const on = own.getContext('2d');
        on.setTransform(toPlace);
        await this.#sprite(on, { ...one, opacity: 1 }, null, 1);
        const area = areaOf(one, inPlace, near);
        own = looked(own, looks, near, area);
        if (dark) own = covered(own, HEX[dark.effect.color], Math.min(1, dark.effect.strength) * swell(dark));
        flat(ctx, fading ? faded(fading.effect.name, own, one.opacity, inPlace, area) : own, fading ? 1 : one.opacity);
      }
      for (const { points } of cut.covers.filter(c => over.includes(c.over))) {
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
    for (const r of running.filter(r => r.effect.behind === null)) {
      if (r.kind === 'look' && r.effect.over === 'picture') flat(ctx, looked(canvas, [r], unit));
      if (['air', 'spot', 'whole', 'mark'].includes(r.kind) || (r.kind === 'look' && r.effect.over === 'picture')) inFront(r);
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
    const { calm, shut } = guides(set), named = (some: Cutout[]) => JSON.stringify(some.map(f => [f.picture, f.box])), asleep = named(calm ? [calm, ...shut] : []);
    return once(this.#lids, named([face]) + asleep, async () => {
      const sleep = calm && (await once(this.#sleep, asleep, async () => sleepOf(await mask(calm), await Promise.all(shut.map(mask)))));
      return sleep ? lidsOf(await mask(face), sleep) : null;
    });
  }

  /** A thing, or its shape in one colour. */
  async #sprite(ctx: Context, one: Shown, paint: string | null, strength: number): Promise<void> {
    const { parts, blink, matrix, opacity } = one, alpha = opacity * strength;
    if (alpha <= 0.002) return;
    if (!paint && alpha > 0.998) {
      ctx.transform(...matrix);
      for (const part of parts) await this.#part(ctx, part, blink);
      return;
    }
    // Drawn aside in one piece, or the body would show through the face.
    const { a, b, c, d, e, f } = ctx.getTransform(), box = boxAround([one], [a, b, c, d, e, f], 2, ctx.canvas);
    if (!box) return;
    const [left, top, wide, tall] = box, aside = createCanvas(wide, tall), on = aside.getContext('2d');
    on.setTransform(a, b, c, d, e - left, f - top);
    on.transform(...matrix);
    for (const part of parts) await this.#part(on, part, blink);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(paint ? covered(aside, paint, 1) : aside, left, top);
    ctx.globalAlpha = 1;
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
function readingAt(film: Film, n: number, beats: readonly Pick<Beat, 'id' | 'quote'>[]): string[] {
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

/** Where on the canvas a thing is, with room around it for arms and for what spills over. */
function areaOf({ thing: { size }, foot, shape: [wide, tall] }: Shown, place: Matrix, near: number): Area {
  const [x, y] = at(place, foot), w = (size * Math.max(wide, 0.4) + 0.5 * size) * near, h = size * (tall + 0.36) * near;
  return [Math.round(x - w / 2), Math.round(y - h + 0.18 * size * near), Math.ceil(w), Math.ceil(h)];
}

/** An effect at one frame, with what it lies on. */
interface Lying extends Running {
  kind: ReturnType<typeof kindOf>;
  on: ReturnType<typeof layersOf>;
}

/** Looks that depend on nothing but how strong they are at a frame. */
const STEADY = new Set(['darken', 'brighten', 'gray', 'tint', 'negative', 'blur', 'memory', 'cold-memory']);
const helpers = { Path2DCtor: Path2D };
const MOODS = { tension: 'tension', danger: 'danger', memory: 'flashback', 'cold-memory': 'flashback-cold' } as const;
const FRONT = { mist: 'mist-low', sunbeams: 'sunbeams', leaves: 'leaves-edge' } as const;
const LINES = { 'speed-lines': 'speed-horiz', 'focus-lines': 'focus' } as const;
const MARKS = { shock: 'shock', question: 'question', anger: 'anger', sweat: 'sweat', idea: 'spark', silence: 'silence' } as const;
const SLASHES = { slash: 'diagonal-slash', 'cross-slash': 'cross-slash', claw: 'claw-slash', shockwave: 'shockwave' } as const;
/** Times more bits than the old film engine drew, which were lost in a busy place. */
const THICK = { rain: 4, dust: 1.6, smoke: 1.4, sparks: 3.5, embers: 3.5, wind: 2.5 };
const mapped = <T extends object>(map: T, name: string): T[keyof T] | undefined => (map as Record<string, T[keyof T]>)[name];

/** Closer by just as much as it swings, so that no edge of the place comes into view. */
const shaken = ({ x, y, zoom }: Look, far: number, frame: number): Look => ({
  x: x + (far * jitter(11, frame)) / zoom,
  y: y + (far * 0.56 * jitter(23, frame)) / zoom,
  zoom: zoom * (1 + (2.2 * far) / VIEW.width),
});

/** How much larger than the shape each layer of an aura is, the furthest first, and how soft for a thing so many pixels tall. */
const AURA = [0.2, 0.13, 0.07, 0.03] as const;
const auraBlur = (size: number, grow: number) => size * grow * 0.13 + 1;

/** Light that licks up around a shape, which is given as the part of the picture it lies in. (x, y) is where it stands and `size` how tall it is, in pixels. */
function aura(ctx: Context, shape: Canvas, box: Area, run: Running, [x, y]: readonly [number, number], size: number, there: number): void {
  const strength = run.effect.strength * swell(run), beat = Math.floor(run.frame / 3) * 3;
  // Dark light would vanish if it were added to the picture.
  if (run.effect.color !== 'black') ctx.globalCompositeOperation = 'screen';
  ctx.imageSmoothingQuality = 'high';
  for (const [i, grow] of AURA.entries()) {
    const light = softly(shape, auraBlur(size, grow));
    const tall = 1 + grow * (1 + 0.35 * jitter(31 + i, beat)), wide = 1 + grow * 0.8;
    ctx.setTransform(wide, 0, 0.05 * jitter(47 + i, beat) * grow * 5, tall, x - wide * x - 0.05 * jitter(47 + i, beat) * grow * 5 * y, y - tall * y);
    ctx.globalAlpha = Math.min(1, strength * (0.4 + i * 0.16)) * there;
    ctx.drawImage(i ? covered(light, brighter(HEX[run.effect.color], 1 + i * 0.25), 1) : light, ...box);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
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

function mark(ctx: Context, run: Running, one: Shown, [x, y]: [number, number], zoom: number, scale: number): void {
  const { effect, local, frames } = run, size = (Math.max(0.5, Math.min(2.6, (one.thing.size * zoom) / 420)) * effect.strength * MORE);
  const grown = Math.min(1, (local + 1) / 6), side = x > VIEW.width * 0.8 ? -1 : 1;
  if (effect.name === 'seeing-stars') return ctx.translate(x * MORE, y * MORE), ctx.scale(size, size), drawSeeingStars(ctx, run);
  ctx.translate(x * MORE + side * 58 * size, y * MORE - 58 * size);
  ctx.scale(size, size);
  if (drawMark(ctx, run)) return;
  drawEmote(ctx, { preset: mapped(MARKS, effect.name), left: -38, top: -38, opacity: Math.min(1, (frames - local + 1) / 5), scale: 1 + 0.4 * Math.sin(grown * Math.PI) * (1 - grown), rotateDeg: side * 8, local }, helpers, scale * size);
}

/** (x, y) and `size` are in 1920 x 1080. */
function spot(ctx: Context, run: Running, x: number, y: number, size: number, scale: number): void {
  const { effect, local, frames, p, frame } = run, color = HEX[effect.color];
  if (drawSpot(ctx, run, x, y, size)) return;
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
  if (drawAir(ctx, run) || drawWhole(ctx, run)) return;
  const front = mapped(FRONT, name), lines = mapped(LINES, name), mood = mapped(MOODS, name);
  const bits = PARTICLE_PRESETS[name];
  // Strength is how much of it there is, more than how solid it looks.
  if (bits) drawParticles(ctx, { preset: { ...bits, count: Math.round(bits.count * THICK[name as keyof typeof THICK] * effect.strength) }, frame, local: frame, dur: frames, opacity: swell(run) });
  else if (front) drawForeground(ctx, { preset: front, opacity, frame });
  else if (lines) drawLines(ctx, { preset: LINE_PRESETS[lines], color: seeThrough(HEX[effect.color], 0.5), opacity, frame });
  else if (mood) drawMood(ctx, compileMoodOverlay({ preset: mood, from: 0, opacity }, local));
  else if (name === 'sunset' || name === 'night' || name === 'alarm') drawLighting(ctx, { ...compileLightingOverlay({ preset: name, from: 0, to: frames }, local), opacity: opacity * (name === 'alarm' ? 0.6 + 0.4 * Math.sin(frame * 0.28) : 1) });
  else if (name === 'flash') {
    ctx.globalAlpha = Math.min(1, effect.strength) * (1 - p) ** 1.5;
    ctx.fillStyle = HEX[effect.color];
    ctx.fillRect(0, 0, WIDE, TALL);
  }
}
