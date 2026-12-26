import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { run, type Files, type Tool } from '#core';
import { spoken } from '#contracts';

/** One voice service: speaks a text at its own natural pace. */
export type Service = (text: string, speaker: string) => Promise<Speech>;
export interface Speech {
  /** A sound file of any kind. */
  sound: Uint8Array;
  /** The words in order, each with the second it is said at. Left out by a service that does not know. */
  words?: [word: string, second: number][];
}

/** Asking the service again cannot help. */
export class Unspeakable extends Error {}

export interface Spoken {
  file: string;
  /** Of the file itself, silence at both ends already cut away. */
  seconds: number;
  /** Letters of the text, each with the second it is read at. Empty when the service does not know. */
  marks: [letter: number, second: number][];
}

/** Bump when the same words would come out as another sound. */
const VERSION = 2;
/**
 * On a bad day Edge hangs up on two of three calls, for hours (measured), whether it is asked one line at a time or three.
 * Eight tries then lose about one line in thirty, and a film has dozens. Twenty lose about one in five thousand, and take up to some seven minutes.
 */
const TRIES = 20;
const pauseAfter = (attempt: number): number => Math.min(10_000, 2000 * attempt);
/**
 * Services pad what they say: Edge adds 0.2 s before and 0.8 to 1.5 s after (measured), which would stop the film after
 * every beat. The quiet between beats belongs to audio.timing. A little stays, so no last sound is clipped.
 */
const quiet = (keep: number): string => `silenceremove=start_periods=1:start_threshold=-50dB:start_silence=${keep}`;
const TRIM = `${quiet(0.03)},areverse,${quiet(0.08)},areverse`;

/** Tool `voice.speak`: a text in a voice named "<service>.<speaker>". Whatever was once said is never asked for again. */
export function voiceTool(options: { services: Record<string, Service>; files: Files; cachePath: string; sleep?: (ms: number) => Promise<void> }): Tool & { close(): void } {
  const { services, files, cachePath, sleep = ms => new Promise(r => setTimeout(r, ms)) } = options;
  if (cachePath !== ':memory:') mkdirSync(dirname(cachePath), { recursive: true });
  const db = new DatabaseSync(cachePath);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS lines(voice TEXT, speed REAL, text TEXT, version INTEGER, file TEXT NOT NULL, seconds REAL NOT NULL, marks TEXT NOT NULL, PRIMARY KEY(voice, speed, text, version)) WITHOUT ROWID`);
  const find = db.prepare('SELECT file, seconds, marks FROM lines WHERE voice = ? AND speed = ? AND text = ? AND version = ?');
  const save = db.prepare('INSERT OR REPLACE INTO lines(voice, speed, text, version, file, seconds, marks) VALUES(?, ?, ?, ?, ?, ?, ?)');
  const underway = new Map<string, Promise<Spoken>>();

  async function ask(text: string, voice: string): Promise<Speech> {
    const [name = ''] = voice.split('.'), service = services[name];
    if (!service) throw Error(`Không có dịch vụ giọng "${name}". Có: ${Object.keys(services).join(', ')}`);
    for (let attempt = 1; ; attempt++) {
      try {
        return await service(text, voice.slice(name.length + 1));
      } catch (error) {
        const why = `${voice} không đọc được «${text.slice(0, 40)}»: ${error instanceof Error ? error.message : error}`;
        // Never another voice instead: the film would change its narrator half way.
        if (error instanceof Unspeakable) throw Error(why);
        if (attempt === TRIES) throw Error(`${why} (đã thử ${TRIES} lần)`);
        await sleep(pauseAfter(attempt));
      }
    }
  }

  /** Passes a sound through ffmpeg and measures what comes out. */
  async function made(from: (folder: string) => string, filter: string): Promise<Omit<Spoken, 'marks'>> {
    const folder = mkdtempSync(join(tmpdir(), 'reelblocks-voice-')), out = join(folder, 'out.flac');
    try {
      await run('ffmpeg', ['-v', 'error', '-i', from(folder), '-af', filter, '-ac', '1', '-sample_fmt', 's16', out]);
      const seconds = Number(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]));
      if (!(seconds > 0)) throw Error('file tiếng không có tiếng nào');
      return { file: await files.putFile(out, 'flac'), seconds };
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  async function speak(text: string, voice: string, speed: number): Promise<Spoken> {
    const kept = find.get(voice, speed, text, VERSION) as { file: string; seconds: number; marks: string } | undefined;
    if (kept && files.has(kept.file)) return { file: kept.file, seconds: kept.seconds, marks: JSON.parse(kept.marks) };
    let line: Spoken;
    if (speed === 1) {
      const { sound, words = [] } = await ask(text, voice);
      const file = await made(folder => (writeFileSync(join(folder, 'in'), sound), join(folder, 'in')), TRIM);
      line = { ...file, marks: marksOf(text, words, file.seconds) };
    } else {
      // Another pace is the same recording played faster, pitch kept: no need to ask the service.
      const natural = await once(text, voice, 1);
      const file = await made(() => files.pathOf(natural.file), `atempo=${speed}`);
      line = { ...file, marks: natural.marks.map(([letter, second]) => [letter, Math.min(file.seconds, second / speed)]) };
    }
    save.run(voice, speed, text, VERSION, line.file, line.seconds, JSON.stringify(line.marks));
    return line;
  }

  /** The same line asked for twice at the same moment is spoken once. */
  function once(text: string, voice: string, speed: number): Promise<Spoken> {
    const key = JSON.stringify([text, voice, speed]), running = underway.get(key);
    if (running) return running;
    const work = speak(text, voice, speed).finally(() => underway.delete(key));
    underway.set(key, work);
    return work;
  }

  return {
    name: 'voice.speak',
    version: VERSION,
    needs: 'tts',
    call: ({ text, voice, speed }: { text: string; voice: string; speed: number }) => once(spoken(text), voice, speed),
    close: () => db.close(),
  };
}

/**
 * Where each word stands in the text and when it is heard in the trimmed file. Edge names a word some 0.06 s before it
 * sounds (measured), about as much as TRIM leaves in front, so the first word marks the start.
 */
function marksOf(text: string, words: [string, number][], seconds: number): Spoken['marks'] {
  const start = words[0]?.[1] ?? 0;
  let from = 0;
  return words.flatMap(([word, second]): Spoken['marks'] => {
    const letter = text.indexOf(word, from);
    if (letter < 0) return [];
    from = letter + word.length;
    return [[letter, Math.round(1000 * Math.min(seconds, second - start)) / 1000]];
  });
}
