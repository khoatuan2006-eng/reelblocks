// One of several threads that draw the frames of a scene.
import { parentPort, workerData } from 'node:worker_threads';
import { Files } from '#core';
import type { Beat } from '#contracts';
import { Theatre } from './draw.ts';
import type { Film } from './stage.ts';

const { folder, film, beats, width } = workerData as { folder: string; film: Film; beats: Beat[]; width: number };
const stage = new Theatre(new Files(folder), { blinks: true });

parentPort!.on('message', async (n: number) => {
  try {
    const pixels = new Uint8Array((await stage.frame(film, n, width, beats)).data());
    parentPort!.postMessage({ pixels }, [pixels.buffer]);
  } catch (error) {
    parentPort!.postMessage({ error: (error as Error).message });
  }
});
