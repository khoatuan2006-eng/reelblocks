import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { run, type Files, type Tool } from '#core';
import { FPS, type Beat, type ScenePlan, type Taken, type TimingLock } from '#contracts';
import { loudness, mixed, RATE, type Sound } from './sound.ts';
import type { Order } from './painter.ts';
import type { Film } from './stage.ts';

const WIDTH = 1920, HEIGHT = 1080;

export interface SceneFilmJob {
  plan: ScenePlan;
  cast: Record<string, Taken>;
  timing: TimingLock;
  /** Whose words run along the bottom. */
  beats: Beat[];
}
/** What a finished file really holds, measured on the file itself. */
export interface Made {
  file: string;
  frames: number;
  /** In LUFS. -70 is silence. */
  loudness: number;
}

/** Tool `film.scene`: a whole scene as a video. Its sound is kept unharmed, for scenes to be joined. */
export const filmSceneTool = (files: Files): Tool => ({
  name: 'film.scene',
  version: 7,
  needs: 'render',
  call: ({ plan, cast, timing, beats }: SceneFilmJob): Promise<Made> =>
    inFolder(async folder => {
      const film: Film = { cuts: plan.cuts, cast, marks: plan.marks, timing }, frames = plan.cuts.reduce((sum, c) => sum + c.frames, 0);
      const out = join(folder, 'scene.mp4'), sound = join(folder, 'sound.raw');
      const mix = await soundOf(plan, timing, files);
      writeFileSync(sound, Buffer.from(mix.buffer, mix.byteOffset, mix.byteLength));
      const pictures = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', 'pipe:0'];
      const colors = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
      await ffmpeg([...pictures, '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', sound, ...colors, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-tune', 'animation', '-g', '60', '-c:a', 'flac', '-sample_fmt', 's16', '-movflags', '+faststart', out], to => paint(film, beats, frames, files.folder, to));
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
      const list = join(folder, 'list.txt'), out = join(folder, 'film.mp4');
      writeFileSync(list, scenes.map(s => `file '${files.pathOf(s).replaceAll('\\', '/').replaceAll("'", "'\\''")}'\n`).join(''));
      await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
      return made(files, out);
    }),
});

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

/** Draws in several processes and hands the frames on in order. */
async function paint(film: Film, beats: Beat[], frames: number, folder: string, to: Writable): Promise<void> {
  const painters = Array.from({ length: Math.min(frames, Math.max(1, Math.floor(availableParallelism() / 2) - 1)) }, () => {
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
    for (let n = 0; n < Math.min(frames, painters.length); n++) start(n);
    for (let n = 0; n < frames; n++) {
      const pixels = await drawn.get(n)!;
      drawn.delete(n);
      if (n + painters.length < frames) start(n + painters.length);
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
