import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashOf, run, type Files, type Tool } from '#core';
import { entryOf, FPS, type ScenePlan, type TimingLock } from '#contracts';
import { Crew } from './crew.ts';
import { loudness, mixed, RATE, type Sound } from './sound.ts';
import type { Film, Shot } from './stage.ts';
import type { Told } from './talk.ts';

export interface BeatFilmJob {
  film: Film;
  /** Which beat of the scene to draw. */
  beat: string;
  /** Whose words show as they are read. */
  beats: Told[];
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
const DRAWN = 7;

/** Tool `film.beat`: the pictures of one beat as a video. Kept by all that they depend on, so mending one beat draws no other. */
export function filmBeatTool(files: Files, cachePath: string): Tool & { close(): void } {
  const db = new DatabaseSync(cachePath), crew = new Crew(files.folder);
  db.exec(`PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS beats(key TEXT PRIMARY KEY, file TEXT NOT NULL, frames INTEGER NOT NULL) WITHOUT ROWID`);
  const find = db.prepare('SELECT file, frames FROM beats WHERE key = ?'), save = db.prepare('INSERT OR REPLACE INTO beats(key, file, frames) VALUES(?, ?, ?)');
  return {
    name: 'film.beat',
    version: DRAWN,
    needs: 'render',
    async call({ film: whole, beat, beats }: BeatFilmJob): Promise<BeatFilm> {
      const { film, from, until } = partOf(whole, beat), told = beats.filter(b => b.id === beat).map(({ id, quote, speaker }) => ({ id, quote, speaker }));
      const key = hashOf({ film, told, DRAWN }), kept = find.get(key) as { file: string; frames: number } | undefined;
      if (kept && files.has(kept.file)) return { ...kept, reused: true };
      return inFolder(async folder => {
        const out = join(folder, 'beat.mp4'), parts = await crew.film({ film, beats: told, from, until }, n => join(folder, `${n}.mp4`));
        await ffmpeg([...inRow(parts, folder), '-c:v', 'copy', out]);
        const made = { file: await files.putFile(out, 'mp4'), frames: until - from };
        save.run(key, made.file, made.frames);
        return { ...made, reused: false };
      });
    },
    close: () => (crew.close(), db.close()),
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
      await ffmpeg([...inRow(clips.map(c => files.pathOf(c)), folder), '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', sound, '-c:v', 'copy', '-c:a', 'flac', '-sample_fmt', 's16', '-movflags', '+faststart', out]);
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
      await ffmpeg([...inRow(scenes.map(s => files.pathOf(s)), folder), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
      return made(files, out);
    }),
});

/** Videos one after another, as one thing for ffmpeg to read. */
function inRow(videos: string[], folder: string): string[] {
  const list = join(folder, 'list.txt');
  writeFileSync(list, videos.map(v => `file '${v.replaceAll('\\', '/').replaceAll("'", "'\\''")}'\n`).join(''));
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

const ffmpeg = (args: string[]): Promise<Buffer> => run('ffmpeg', ['-v', 'error', '-y', ...args]);

async function inFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'reelblocks-film-'));
  try {
    return await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}
