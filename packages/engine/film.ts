import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Writable } from 'node:stream';
import { hashOf, run, type Files, type Tool } from '#core';
import { entryOf, FPS, type Beat, type ScenePlan, type TimingLock } from '#contracts';
import { loudness, mixed, RATE, type Sound } from './sound.ts';
import type { Order } from './painter.ts';
import type { Film, Shot } from './stage.ts';

const WIDTH = 1920, HEIGHT = 1080;

export interface BeatFilmJob {
  film: Film;
  /** Which beat of the scene to draw. */
  beat: string;
  /** Whose words run along the bottom. */
  beats: Pick<Beat, 'id' | 'quote'>[];
}
/** The pictures of one beat, without a sound. */
export interface BeatFilm {
  file: string;
  frames: number;
  /** Nothing in its pictures had changed, so nothing was drawn. */
  reused: boolean;
}
export interface SceneFilmJob {
  /** The films of its beats, in order. */
  clips: string[];
  plan: ScenePlan;
  timing: TimingLock;
}
/** What a finished file really holds, measured on the file itself. */
export interface Made {
  file: string;
  frames: number;
  /** In LUFS. -70 is silence. */
  loudness: number;
}

/**
 * All that the pictures of one beat depend on, as a film of its own whose frames keep their numbers. What comes before is only
 * so many frames, but for the cut that the beat comes in from softly. Whatever is left out here cannot be drawn, so a beat
 * that is used again is never one that should have changed.
 */
export function partOf(film: Film, beat: string): { film: Film; from: number; until: number } {
  const first = film.cuts.findIndex(c => c.beat === beat), last = film.cuts.findLastIndex(c => c.beat === beat);
  if (first < 0) throw Error(`Không có cut nào của ${beat}`);
  if (film.cuts.slice(first, last + 1).some(c => c.beat !== beat)) throw Error(`Các cut của ${beat} không đứng liền nhau`);
  const long = (some: readonly { frames: number }[]) => some.reduce((sum, one) => sum + one.frames, 0);
  const seen = film.cuts.slice(first > 0 && entryOf(film.cuts[first]!) > 0 ? first - 1 : first, last + 1).map(({ sounds: _, ...cut }: Shot & { sounds?: unknown }): Shot => cut);
  const until = long(film.cuts.slice(0, last + 1)), from = long(film.cuts.slice(0, first)), read = film.timing.beats.findIndex(b => b.beat === beat);
  const after = <T extends { frames: number }>(frames: number, all: T[]): T[] => (frames ? [{ frames } as T, ...all] : all);
  const used = new Set(seen.flatMap(c => [c.place, ...c.things.map(t => t.what)]));
  return {
    from,
    until,
    film: {
      cuts: after(until - long(seen), seen),
      cast: Object.fromEntries(Object.entries(film.cast).filter(([id]) => used.has(id)).sort(([a], [b]) => (a < b ? -1 : 1))),
      marks: film.marks.filter(m => used.has(m.what)),
      timing: { ...film.timing, frames: until, beats: after(long(film.timing.beats.slice(0, read)), film.timing.beats.slice(read, read + 1)) },
    },
  };
}

/** Goes up when the same plan gives other pictures. */
const DRAWN = 4;

/** Tool `film.beat`: the pictures of one beat as a video. Kept by all that they depend on, so mending one beat draws no other. */
export function filmBeatTool(files: Files, cachePath: string): Tool & { close(): void } {
  const db = new DatabaseSync(cachePath);
  db.exec(`PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS beats(key TEXT PRIMARY KEY, file TEXT NOT NULL, frames INTEGER NOT NULL) WITHOUT ROWID`);
  const find = db.prepare('SELECT file, frames FROM beats WHERE key = ?'), save = db.prepare('INSERT OR REPLACE INTO beats(key, file, frames) VALUES(?, ?, ?)');
  return {
    name: 'film.beat',
    version: DRAWN,
    needs: 'render',
    async call({ film: whole, beat, beats }: BeatFilmJob): Promise<BeatFilm> {
      const { film, from, until } = partOf(whole, beat), told = beats.filter(b => b.id === beat).map(({ id, quote }) => ({ id, quote }));
      const key = hashOf({ film, told, DRAWN }), kept = find.get(key) as { file: string; frames: number } | undefined;
      if (kept && files.has(kept.file)) return { ...kept, reused: true };
      return inFolder(async folder => {
        const out = join(folder, 'beat.mp4'), pictures = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', 'pipe:0'];
        const colors = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
        await ffmpeg([...pictures, ...colors, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-tune', 'animation', '-g', '60', out], to => paint(film, told, from, until, files.folder, to));
        const made = { file: await files.putFile(out, 'mp4'), frames: until - from };
        save.run(key, made.file, made.frames);
        return { ...made, reused: false };
      });
    },
    close: () => db.close(),
  };
}

/** Tool `film.scene`: the beats of a scene one after another, with all its sound. That is kept unharmed, for scenes to be joined. */
export const filmSceneTool = (files: Files): Tool => ({
  name: 'film.scene',
  version: 8,
  needs: 'render',
  call: ({ clips, plan, timing }: SceneFilmJob): Promise<Made> =>
    inFolder(async folder => {
      const out = join(folder, 'scene.mp4'), sound = join(folder, 'sound.raw'), mix = await soundOf(plan, timing, files);
      writeFileSync(sound, Buffer.from(mix.buffer, mix.byteOffset, mix.byteLength));
      await ffmpeg([...inRow(files, clips, folder), '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', sound, '-c:v', 'copy', '-c:a', 'flac', '-sample_fmt', 's16', '-movflags', '+faststart', out]);
      return made(files, out);
    }),
});

/** Tool `film.join`: scenes one after another, ready to be put online. */
export const filmJoinTool = (files: Files): Tool => ({
  name: 'film.join',
  version: 1,
  needs: 'render',
  call: ({ scenes }: { scenes: string[] }): Promise<Made> =>
    inFolder(async folder => {
      const out = join(folder, 'film.mp4');
      await ffmpeg([...inRow(files, scenes, folder), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
      return made(files, out);
    }),
});

/** Videos one after another, as one thing for ffmpeg to read. */
function inRow(files: Files, videos: string[], folder: string): string[] {
  const list = join(folder, 'list.txt');
  writeFileSync(list, videos.map(v => `file '${files.pathOf(v).replaceAll('\\', '/').replaceAll("'", "'\\''")}'\n`).join(''));
  return ['-f', 'concat', '-safe', '0', '-i', list];
}

async function made(files: Files, path: string): Promise<Made> {
  const counted = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', path]);
  return { frames: Number.parseInt(counted.toString()), loudness: Math.round(loudness(await decode(path)).overall * 10) / 10, file: await files.putFile(path, 'mp4') };
}

/** Voices where the timing puts them, noises and music where the director did. */
async function soundOf(plan: ScenePlan, { beats }: TimingLock, files: Files): Promise<Sound> {
  const opened = new Map<string, Promise<Sound>>();
  const open = (file: string) => opened.get(file) ?? opened.set(file, decode(files.pathOf(file))).get(file)!;
  const starts = new Map<string, number>();
  let at = 0;
  for (const cut of plan.cuts) starts.set(cut.id, at), (at += cut.frames / FPS);
  let told = 0;
  const heard = beats.map(b => {
    const from = told + b.before / FPS;
    told += b.frames / FPS;
    return { file: b.file, at: from };
  });
  const endOf = (id: string) => starts.get(id)! + plan.cuts.find(c => c.id === id)!.frames / FPS;
  return mixed({
    seconds: at,
    voices: await Promise.all(heard.map(async v => ({ at: v.at, sound: await open(v.file) }))),
    hits: await Promise.all(plan.cuts.flatMap(c => c.sounds.map(async s => ({ at: starts.get(c.id)! + (s.at * c.frames) / FPS, volume: s.volume, sound: await open(s.file) })))),
    beds: await Promise.all(plan.music.map(async m => ({ from: starts.get(m.from)!, until: m.until ? endOf(m.until) : at, volume: m.volume, kind: m.kind, sound: await open(m.file) }))),
  });
}

async function decode(path: string): Promise<Sound> {
  const bytes = await run('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', 'pipe:1']);
  return new Float32Array(new Uint8Array(bytes.subarray(0, bytes.length - (bytes.length % 8))).buffer);
}

/** Draws the frames `from` up to `until` in several processes and hands them on in order. */
async function paint(film: Film, beats: Order['beats'], from: number, until: number, folder: string, to: Writable): Promise<void> {
  const painters = Array.from({ length: Math.min(until - from, Math.max(1, Math.floor(availableParallelism() / 2) - 1)) }, () => {
    const painter = fork(new URL('./painter.ts', import.meta.url), { serialization: 'advanced', execArgv: ['--disable-warning=ExperimentalWarning'] });
    painter.send({ folder, film, beats, width: WIDTH } satisfies Order);
    return painter;
  });
  try {
    const drawn = new Map<number, Promise<Uint8Array>>();
    // Each draws every so many frames, one ahead of what is written.
    const start = (n: number) => {
      const painter = painters[n % painters.length]!;
      const frame = new Promise<Uint8Array>((ready, fail) => {
        const done = (settle: () => void) => (painter.off('message', heard), painter.off('error', fail), painter.off('exit', left), settle());
        const left = () => done(() => fail(Error(`khung ${n}: tiến trình vẽ dừng giữa chừng`)));
        const heard = (told: unknown) => done(() => {
          const { pixels, error } = told as { pixels?: Uint8Array; error?: string };
          return pixels ? ready(pixels) : fail(Error(`khung ${n}: ${error}`));
        });
        painter.on('message', heard).on('error', fail).on('exit', left);
      });
      frame.catch(() => {});
      drawn.set(n, frame);
      painter.send(n);
    };
    for (let n = from; n < Math.min(until, from + painters.length); n++) start(n);
    for (let n = from; n < until; n++) {
      const pixels = await drawn.get(n)!;
      drawn.delete(n);
      if (n + painters.length < until) start(n + painters.length);
      if (to.destroyed) throw Error('ffmpeg dừng giữa chừng');
      if (!to.write(pixels)) await once(to, 'drain');
    }
  } finally {
    for (const painter of painters) painter.removeAllListeners().kill();
  }
}

const ffmpeg = (args: string[], feed?: (to: Writable) => Promise<void>): Promise<Buffer> => run('ffmpeg', ['-v', 'error', '-y', ...args], feed);

async function inFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'reelblocks-film-'));
  try {
    return await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
