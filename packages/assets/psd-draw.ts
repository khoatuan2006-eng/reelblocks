import type { Files, Tool } from '#core';
import type { Box } from '#contracts';
import type { Library } from './library.ts';
import type { PsdWorkers } from './python.ts';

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
  call: (job: DrawJob) => drawPsd(options, job),
});

export async function drawPsd({ library, workers, files }: { library: Library; workers: PsdWorkers; files: Files }, job: DrawJob): Promise<Drawn> {
  const answer = await workers.ask<{ jpeg: string; blank: number[] }>({ do: 'draw', path: library.pathOf(job.id), ...job });
  if ('error' in answer) throw Error(`Không vẽ được ${job.id}: ${answer.error}`);
  return { file: files.put(Buffer.from(answer.jpeg, 'base64'), 'jpg'), blank: answer.blank };
}
