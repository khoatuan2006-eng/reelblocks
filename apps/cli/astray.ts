import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Approved } from '#contracts';
import type { Files } from '#core';

const [WIDTH, HEIGHT] = [160, 90], BYTES = WIDTH * HEIGHT * 3;
const small = `scale=${WIDTH}:${HEIGHT}:flags=area`;
/** Mean difference of a colour, of 255. Measured: 2 to 3 for a frame in its place, 40 and more for one frame late at a change of cuts. */
const SAME = 5;

/** Raw small pictures out of a file, one after the other. */
async function pixels(path: string, filter: string): Promise<Buffer> {
  const { stdout } = await promisify(execFile)('ffmpeg', ['-v', 'error', '-i', path, '-vf', filter, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1e9 });
  return stdout;
}

/** Frames of a video that do not show the picture approved for them. */
export async function astray(files: Files, video: string, approved: Approved[]): Promise<string[]> {
  const shots = [...approved].sort((a, b) => a.frame - b.frame), seen = await pixels(files.pathOf(video), `select='${shots.map(s => `eq(n,${s.frame})`).join('+')}',${small}`);
  const wrong = await Promise.all(
    shots.map(async ({ cut, frame, picture }, i) => {
      const got = seen.subarray(i * BYTES, (i + 1) * BYTES);
      if (got.length < BYTES) return `${cut}: video không có khung ${frame}`;
      const off = (await pixels(files.pathOf(picture), small)).reduce((sum, v, k) => sum + Math.abs(v - got[k]!), 0) / BYTES;
      return off < SAME ? null : `${cut}: khung ${frame} không giống hình đã duyệt, lệch ${off.toFixed(1)}`;
    }),
  );
  return wrong.filter(w => w !== null);
}
