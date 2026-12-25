/** At most `limit` tasks of one resource at a time; the rest wait in order. */
export class Limiter {
  #free: number;
  #waiting: (() => void)[] = [];

  constructor(limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw Error(`Giới hạn phải là số nguyên từ 1, nhận ${limit}`);
    this.#free = limit;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.#free > 0) this.#free--;
    else await new Promise<void>(resolve => this.#waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#free++;
    }
  }
}

/** One counter for each resource of the machine. */
export type Limiters = Map<string, Limiter>;
export const limitersOf = (limits: Record<string, number>): Limiters => new Map(Object.entries(limits).map(([name, n]) => [name, new Limiter(n)]));
