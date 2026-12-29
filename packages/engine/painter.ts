// One of the processes of a `Crew`: draws some frames and makes them into video. Processes and not threads, because of `gpu.ts`.
import { once } from 'node:events';
import { Files, run } from '#core';
import { FPS } from '#contracts';
import type { Piece } from './crew.ts';
import { Theatre } from './draw.ts';

const WIDTH = 1920, HEIGHT = 1080;
const PICTURES = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', 'pipe:0'];
const COLORS = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
// Two threads: the others are for the painters beside this one.
const VIDEO = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-tune', 'animation', '-g', '60', '-threads', '2'];

/** Kept from piece to piece, with the pictures it has opened. */
let stage: Theatre | undefined;

process.on('message', async ({ folder, film, beats, from, until, out }: Piece) => {
  stage ??= new Theatre(new Files(folder), { blinks: true });
  const theatre = stage;
  try {
    await run('ffmpeg', ['-v', 'error', '-y', ...PICTURES, ...COLORS, ...VIDEO, out], async to => {
      for (let n = from; n < until; n++) {
        const pixels = await theatre.frame(film, n, WIDTH, beats).then(c => new Uint8Array(c.data()), (error: Error) => { throw Error(`khung ${n}: ${error.message}`); });
        if (to.destroyed) throw Error('ffmpeg dừng giữa chừng');
        if (!to.write(pixels)) await once(to, 'drain');
      }
    });
    process.send!({});
  } catch (error) {
    process.send!({ error: (error as Error).message });
  }
});
process.on('disconnect', () => process.exit());
