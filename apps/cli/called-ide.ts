import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentJob, Thinker, WorkDesk } from '#core';

/** Whom a command can call by itself, by the name the user reads. */
export type Caller = 'Antigravity' | 'Claude';

/** Tokens of one call: how often the model was asked, what it read for the first time, wrote down to remember, read again and wrote. */
export interface Used {
  asked: number;
  fresh: number;
  written: number;
  read: number;
  out: number;
}

/** Starts someone on the job of this id, which opens with these pictures, and tells what they said last. Ends when they stop or `signal` stops them. Tells `spent` before that, when it is known. */
export type Call = (id: string, signal: AbortSignal, pictures: string[], spent: (used: Used) => void) => Promise<string>;

const thousands = (tokens: number): string => `${(tokens / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} nghìn`;
/** Milliseconds one who was stopped has to tell what they used. */
const PARTING = 3_000;

/** One who stops halfway is called once more: the job is still on the desk, with all that was done to it. */
const CALLS = 2;

/** The call never reached the model: nobody stopped halfway, so it is waited for and made again. */
export class NoLine extends Error {}
/** Milliseconds between two tries while the line is cut. The last one repeats, for as long as the job has time. */
const PAUSES = [5_000, 10_000, 20_000, 30_000];

/**
 * An IDE the command calls by itself, a new one for every job, so a reviewer knows nothing of the directing. It works
 * at the same desk, in the same box and under the same name as one the user opened (BLUEPRINT 6).
 */
export class CalledIde implements Thinker {
  readonly executor = 'ide';
  readonly id: string;
  readonly #desk: WorkDesk;
  readonly #call: Call;
  readonly #name: Caller;
  readonly #say: (line: string) => void;
  readonly #pauses: number[];
  readonly #closed = new AbortController();

  constructor(desk: WorkDesk, call: Call, name: Caller, say: (line: string) => void = console.log, pauses = PAUSES) {
    this.id = desk.id;
    this.#desk = desk;
    this.#call = call;
    this.#name = name;
    this.#say = say;
    this.#pauses = pauses;
  }

  think(job: AgentJob, { hold, log }: Parameters<Thinker['think']>[1]): Promise<void> {
    return hold('called', async () => {
      const { id, done } = this.#desk.put(job), over = new AbortController(), started = Date.now(), { minutes } = job.block.budget;
      // Both calls together, so that one that hangs does not hold up the film.
      const late = new AbortController(), clock = setTimeout(() => late.abort(), minutes * 60_000), closed = this.#closed.signal, stop = AbortSignal.any([over.signal, late.signal, closed]);
      this.#say(`${this.#name} nhận ${job.block.id}…`);
      const uses: Used[] = [];
      let calling: Promise<string> = Promise.resolve('');
      try {
        let said = '', cut = '', waits = 0;
        const spent = (used: Used) => (uses.push(used), log({ by: this.id, kind: 'spent', used }));
        for (let call = 0; call < CALLS && !job.done && !stop.aborted; call++) {
          try {
            const talk = (calling = this.#call(id, stop, job.opening.flatMap(p => ('picture' in p ? [p.picture] : [])), spent));
            said = await Promise.race([done.then(() => ''), talk]);
            cut = '';
          } catch (error) {
            if (!(error instanceof NoLine)) throw error;
            call--;
            cut = error.message;
            if (!waits) this.#say(`${this.#name} mất kết nối ở ${job.block.id}, đang chờ để gọi lại…`);
            await sleep(this.#pauses[Math.min(waits++, this.#pauses.length - 1)]!, undefined, { signal: stop }).catch(() => {});
            continue;
          }
          if (!job.done && said) log({ by: this.id, kind: 'stopped', text: said });
        }
        if (!job.done) {
          const why = late.signal.aborted ? `${this.#name} chưa nộp bài sau ${minutes} phút${cut && `. Mất kết nối: ${cut}`}` : `${this.#name} dừng ${CALLS} lần mà chưa nộp bài. Lời cuối: ${said || '(không nói gì)'}`;
          // Work cut short by the user is not finished work.
          if (closed.aborted) this.#desk.giveUp(id, 'Lệnh đã dừng');
          else if (await this.#desk.handInAsItLies(id, why)) this.#say(`${why}. Đã nộp bản đang có trên bàn.`);
        }
        await done;
        const took = Math.round((Date.now() - started) / 1000);
        over.abort();
        await Promise.race([calling.catch(() => ''), sleep(PARTING, undefined, { ref: false })]);
        const sum = (key: keyof Used) => uses.reduce((all, one) => all + one[key], 0);
        this.#say(`${this.#name} xong ${job.block.id} sau ${took} giây${uses.length ? `, ${sum('asked')} lượt, đọc mới ${thousands(sum('fresh') + sum('written'))} token, đọc lại ${thousands(sum('read'))}, viết ${thousands(sum('out'))}` : ''}`);
      } finally {
        clearTimeout(clock);
        over.abort();
      }
    });
  }

  close(): void {
    this.#closed.abort();
  }
}
