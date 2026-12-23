import type { Files, Tool } from '#core';
import type { Library } from './library.ts';
import type { PsdWorkers } from './python.ts';

type Box = [number, number, number, number];

export interface DrawCell {
  /** Drawn in the corner, so whoever looks at the picture can name the cell. */
  n: number;
  /** Where the cell goes on the picture. */
  at: Box;
  /** Lowest first, each moved right and down by `shift`. Hidden layers are drawn too. null: the picture as the artist saved it. */
  layers: { path: string; shift: [number, number] }[] | null;
  /** The part of the canvas to show, or null for all that is drawn. */
  crop: Box | null;
}

export interface DrawJob {
  id: string;
  width: number;
  height: number;
  cells: DrawCell[];
}

/** `blank`: cells whose layers hold no visible pixel. */
export type Drawn = { file: string; blank: number[] };

/** Tool `psd.draw`: layers of one library file laid out as cells on one picture. */
export const psdDrawTool = (options: { library: Library; workers: PsdWorkers; files: Files }): Tool => ({
  name: 'psd.draw',
  version: 1,
  needs: 'psd',
  async call(job: DrawJob): Promise<Drawn> {
    const path = options.library.pathOf(job.id);
    const answer = await options.workers.ask<{ jpeg: string; blank: number[] }>({ do: 'draw', path, ...job });
    if ('error' in answer) throw Error(`Không vẽ được ${job.id}: ${answer.error}`);
    return { file: options.files.put(Buffer.from(answer.jpeg, 'base64'), 'jpg'), blank: answer.blank };
  },
});
