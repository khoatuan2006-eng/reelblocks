import { z } from 'zod';
import type { AgentJob, Reply, Thinker } from './agent.ts';
import type { Part } from './block.ts';

/** After so long without a word, in ms, someone at work counts as silent. */
const SILENT = 3 * 60_000;

/** What an IDE is told about one job. */
export interface Work {
  id: string;
  block: string;
  role: string;
  parts: Part[];
  tools: { name: string; about: string; input: object }[];
}

/**
 * Agent jobs waiting for an IDE. The runner puts them here; the IDE takes one, uses the tools of its block and hands
 * in. It has no other way to change anything (BLUEPRINT 6).
 */
export class WorkDesk implements Thinker {
  readonly id: string;
  readonly executor = 'ide';
  #open = new Map<string, { job: AgentJob; taken: boolean; refused: number; finish: () => void; fail: (error: Error) => void }>();
  #count = 0;
  /** When an IDE last asked for work or did some. */
  #heard?: number;

  /** `who` names the model in the IDE, because its work is not another model's work. */
  constructor(who: string) {
    this.id = `ide/${who}`;
  }

  think(job: AgentJob): Promise<void> {
    return this.#lay(job, false).done;
  }

  /** Lays down a job for one who is told its id. `next` gives it to nobody. */
  put(job: AgentJob): { id: string; done: Promise<void> } {
    return this.#lay(job, true);
  }

  #lay(job: AgentJob, taken: boolean): { id: string; done: Promise<void> } {
    const id = `viec-${++this.#count}`;
    if (taken) (this.#heard = Date.now()), job.taken(this.id);
    return { id, done: new Promise((finish, fail) => this.#open.set(id, { job, taken, refused: 0, finish, fail })) };
  }

  /** The oldest job nobody took. Taking it again after losing it is done with `read`. */
  next(): Work | undefined {
    this.#heard = Date.now();
    for (const [id, work] of this.#open) {
      if (work.taken) continue;
      work.taken = true;
      work.job.taken(this.id);
      return this.read(id);
    }
  }

  read(id: string): Work {
    const { job } = this.#find(id);
    return {
      id,
      block: job.block.id,
      role: job.block.role,
      parts: job.opening,
      tools: job.offers.map(({ name, about, input }) => ({ name, about, input: z.toJSONSchema(input, { io: 'input' }) })),
    };
  }

  /** `submit` is one of the tools. */
  async use(id: string, tool: string, input: unknown): Promise<Reply> {
    const work = this.#find(id);
    this.#heard = Date.now();
    try {
      const reply = await work.job.use(tool, input);
      // Drawing a picture may take long, and that is not the IDE being silent.
      this.#heard = Date.now();
      if (reply.failed) work.refused++;
      if (work.job.done) {
        this.#open.delete(id);
        work.finish();
      }
      return reply;
    } catch (error) {
      // The block itself broke: that is no mistake of the thinker, so the job ends.
      this.#open.delete(id);
      work.fail(error as Error);
      throw error;
    }
  }

  /** Whoever had this job may not go on. What lies on its bench is handed in if it is good enough; if not, the job fails. Tells whether it was handed in. */
  async handInAsItLies(id: string, why: string): Promise<boolean> {
    const { job, finish } = this.#find(id), reply = await job.handInAsItLies().catch((error: Error) => ({ failed: true, parts: [{ text: error.message }] }));
    // Handed in by its own thinker at the very last moment.
    if (!this.#open.has(id)) return true;
    if (!reply || reply.failed) {
      const text = reply?.parts.flatMap(p => ('text' in p ? [p.text] : [])).join(' ');
      this.giveUp(id, text ? `${why}. Bản trên bàn cũng chưa dùng được: ${text}` : why);
      return false;
    }
    this.#open.delete(id);
    finish();
    return true;
  }

  giveUp(id: string, why: string): void {
    const work = this.#find(id);
    this.#open.delete(id);
    work.fail(Error(why));
  }

  status(): { id: string; block: string; taken: boolean; refused: number }[] {
    return [...this.#open].map(([id, { job, taken, refused }]) => ({ id, block: job.block.id, taken, refused }));
  }

  /** Whether anyone is there. Silence is only told: the budget of the block ends a job, not this. */
  presence(now = Date.now()): { state: 'nobody' | 'free' | 'busy' | 'silent'; heard?: number } {
    if (this.#heard === undefined) return { state: 'nobody' };
    const busy = [...this.#open.values()].some(w => w.taken);
    return { state: !busy ? 'free' : now - this.#heard > SILENT ? 'silent' : 'busy', heard: this.#heard };
  }

  #find(id: string) {
    const work = this.#open.get(id);
    if (!work) throw Error(`Không có việc ${id} đang mở`);
    return work;
  }
}
