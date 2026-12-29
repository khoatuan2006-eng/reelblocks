import { fork, type ChildProcess } from 'node:child_process';
import { availableParallelism } from 'node:os';
import type { Beat } from '#contracts';
import type { Film } from './stage.ts';

export interface Footage {
  film: Film;
  /** Whose words run along the bottom. */
  beats: Pick<Beat, 'id' | 'quote'>[];
  from: number;
  until: number;
}
/** What one painter is given at a time: some frames, and the file to leave them in. */
export interface Piece extends Footage {
  folder: string;
  out: string;
}
interface Waiting {
  piece: Piece;
  done: () => void;
  fail: (error: Error) => void;
}

/** Frames `from` up to `until`, cut so that some painters stay busy to the end, though one frame may take ten times another. */
export function piecesOf(from: number, until: number, painters: number): [from: number, until: number][] {
  const size = Math.min(60, Math.max(15, Math.ceil((until - from) / (2 * painters))));
  return Array.from({ length: Math.ceil((until - from) / size) }, (_, i) => [from + i * size, Math.min(until, from + (i + 1) * size)]);
}

/**
 * Processes that draw frames and make them into video themselves. To hand every frame back took 30 ms each, one after
 * another, and to start anew took seconds for every beat (measured). So they stay until no work has come for a while.
 */
export class Crew {
  readonly #folder: string;
  readonly #idle: number;
  readonly #size: number;
  readonly #free = new Set<ChildProcess>();
  readonly #busy = new Set<ChildProcess>();
  #waiting: Waiting[] = [];
  #clock?: NodeJS.Timeout;

  constructor(folder: string, { idle = 30_000, size = Math.max(1, Math.floor(availableParallelism() / 2) - 1) } = {}) {
    this.#folder = folder;
    this.#idle = idle;
    this.#size = size;
  }

  /** The process ids of those who are there. */
  get painters(): number[] {
    return [...this.#free, ...this.#busy].map(p => p.pid!).sort((a, b) => a - b);
  }

  /** Draws some frames into several files and gives their names in order. */
  async film(job: Footage, out: (n: number) => string): Promise<string[]> {
    const mine: Waiting[] = [], pieces = piecesOf(job.from, job.until, this.#size).map(([from, until], n) => ({ ...job, from, until, folder: this.#folder, out: out(n) }));
    // All of them end before this does, so nobody still writes when the folder is cleared away.
    const ends = await Promise.allSettled(pieces.map(piece => new Promise<void>((done, fail) => {
      const drop = (error: Error) => (fail(error), this.#drop(mine));
      const one = { piece, done, fail: drop };
      mine.push(one);
      this.#waiting.push(one);
      this.#share();
    })));
    const failed = ends.find(e => e.status === 'rejected');
    if (failed) throw failed.reason;
    return pieces.map(p => p.out);
  }

  close(): void {
    clearTimeout(this.#clock);
    this.#drop(this.#waiting);
    for (const painter of [...this.#free, ...this.#busy]) painter.kill();
    this.#free.clear();
    this.#busy.clear();
  }

  /** What is not begun yet, of a job that has already failed or of all when they leave. */
  #drop(some: Waiting[]): void {
    const gone = this.#waiting.filter(w => some.includes(w));
    this.#waiting = this.#waiting.filter(w => !some.includes(w));
    for (const { fail } of gone) fail(Error('dừng trước khi vẽ tới'));
  }

  #share(): void {
    clearTimeout(this.#clock);
    while (this.#waiting.length && this.#busy.size < this.#size) this.#give(this.#free.values().next().value ?? this.#hire(), this.#waiting.shift()!);
    if (this.#busy.size || !this.#free.size) return;
    this.#clock = setTimeout(() => this.close(), this.#idle).unref();
  }

  #hire(): ChildProcess {
    const painter = fork(new URL('./painter.ts', import.meta.url), { serialization: 'advanced', execArgv: ['--disable-warning=ExperimentalWarning'] });
    // It may also end while it has nothing to do.
    return painter.once('exit', () => this.#free.delete(painter));
  }

  #give(painter: ChildProcess, { piece, done, fail }: Waiting): void {
    this.#free.delete(painter);
    this.#busy.add(painter);
    // Whoever waits for work must not keep the command from ending.
    painter.ref(), painter.channel?.ref();
    const over = (stays: boolean, settle: () => void) => {
      painter.off('message', heard).off('error', lost).off('exit', left);
      this.#busy.delete(painter);
      if (stays) this.#free.add(painter), painter.unref(), painter.channel?.unref();
      settle();
      this.#share();
    };
    const heard = (told: unknown) => over(true, () => ((told as { error?: string }).error ? fail(Error((told as { error: string }).error)) : done()));
    const lost = (error: Error) => over(false, () => fail(error));
    const left = () => over(false, () => fail(Error(`khung ${piece.from} tới ${piece.until - 1}: tiến trình vẽ dừng giữa chừng`)));
    painter.on('message', heard).on('error', lost).on('exit', left);
    painter.send(piece);
  }
}
