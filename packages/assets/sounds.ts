import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { z } from 'zod';
import type { Files, Tool } from '#core';

/** What a folder of sounds says it holds, in `manifest.json`. */
const Manifest = z.object({ tracks: z.array(z.object({ preset: z.string().min(1), kind: z.enum(['bgm', 'ambience', 'sfx']), file: z.string().min(1), durationSec: z.number().positive() })) });

export interface SoundInfo {
  name: string;
  /** music and place run on under a scene; hit is one short noise. */
  kind: 'music' | 'place' | 'hit';
  seconds: number;
}

const KIND = { bgm: 'music', ambience: 'place', sfx: 'hit' } as const;

/** The user's own folder of music and noises. Without one, films have only voices. */
export function soundTools(folder: string | undefined, files: Files): Tool[] {
  const tracks = folder ? Manifest.parse(JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'))).tracks.filter(t => existsSync(join(folder, t.file))) : [];
  return [
    /** Tool `sounds.list`: everything there is. */
    { name: 'sounds.list', version: 1, call: async (): Promise<SoundInfo[]> => tracks.map(t => ({ name: t.preset, kind: KIND[t.kind], seconds: t.durationSec })) },
    {
      /** Tool `sounds.take`: puts one among the project's files and answers with its name there. */
      name: 'sounds.take',
      version: 1,
      async call({ name }: { name: string }): Promise<string> {
        const track = tracks.find(t => t.preset === name);
        if (!track) throw Error(`Không có âm thanh "${name}"`);
        return files.put(readFileSync(join(folder!, track.file)), extname(track.file).slice(1).toLowerCase());
      },
    },
  ];
}
