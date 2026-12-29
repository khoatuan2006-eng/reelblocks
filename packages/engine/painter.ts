// One of several processes that draw the frames of a scene. Processes and not threads, because of `gpu.ts`.
import { Files } from '#core';
import type { Beat } from '#contracts';
import { Theatre } from './draw.ts';
import type { Film } from './stage.ts';

export interface Order {
  folder: string;
  film: Film;
  beats: Pick<Beat, 'id' | 'quote'>[];
  width: number;
}

let order: Order, stage: Theatre;
// First what to draw, then frame after frame.
process.on('message', async (heard: Order | number) => {
  if (typeof heard !== 'number') {
    order = heard;
    stage = new Theatre(new Files(order.folder), { blinks: true });
    return;
  }
  try {
    process.send!({ pixels: new Uint8Array((await stage.frame(order.film, heard, order.width, order.beats)).data()) });
  } catch (error) {
    process.send!({ error: (error as Error).message });
  }
});
process.on('disconnect', () => process.exit());
