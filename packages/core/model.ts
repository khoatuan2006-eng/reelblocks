import { SUBMIT, type AgentJob, type Offer, type Thinker } from './agent.ts';
import type { Part } from './block.ts';
import { SentBack } from './gate.ts';
import { OutOfBudget, Purse } from './purse.ts';

/** One step of a talk. Steps are only ever added: models refuse a talk whose past was edited. */
export type Turn =
  | { from: 'user'; parts: Part[] }
  /** `raw` is the provider's own form of the answer, handed back untouched. */
  | { from: 'model'; raw: unknown }
  | { from: 'tools'; replies: { call: string; parts: Part[]; failed: boolean }[] };

export interface Ask {
  role: string;
  offers: Offer[];
  turns: Turn[];
  /** Whether more calls are likely, so that keeping the talk in the provider's cache pays off. */
  long: boolean;
  /** Tokens of the talk that the last answer reported, all turns but the newest included. 0 for the first call. */
  known: number;
}

export interface Answer {
  /**
   * calls: wants the tools in `calls`
   * said:  only spoke
   * spoilt: charged but unusable; the same question may go through a second time
   * gave up: charged but unusable, and asking again would end the same way
   */
  kind: 'calls' | 'said' | 'spoilt' | 'gave up';
  /** Why the answer is unusable. */
  trouble?: string;
  raw: unknown;
  text: string;
  calls: { id: string; name: string; input: unknown }[];
  usd: number;
  /** Tokens of the whole talk, this answer included. */
  size: number;
  usage: object;
}

/** A provider's model with its settings. `id` names both. */
export interface Model {
  readonly id: string;
  /** Works out how long the answer may get for `usd`. Null when that is too little for a useful answer. */
  afford(ask: Ask, usd: number): { usd: number; tokens: number } | null;
  /** Throws `Unbilled` when the provider surely charged nothing, and `Lost` when the answer broke off. */
  answer(ask: Ask, tokens: number, signal: AbortSignal): Promise<Answer>;
}

export class Unbilled extends Error {}
/** The answer broke off on its way here. It may have been charged, and the same question may go through a second time. */
export class Lost extends Error {}

/** Turns texts into vectors that lie close when the texts mean the same, in whatever language each is written. */
export interface Embedder {
  readonly id: string;
  /** Vectors of length 1, one per text. Some models want to know whether a text asks for something or tells of it. */
  vectors(texts: readonly string[], as: 'asked' | 'told'): Promise<Float32Array[]>;
}

/** Lets a model do an agent job: ask, run the tools it wants, give back the results, until the work is accepted. */
export class ModelThinker implements Thinker {
  readonly id: string;
  readonly executor = 'api';
  readonly #model: Model;
  readonly #purse: Purse;

  constructor(model: Model, purse: Purse) {
    this.id = model.id;
    this.#model = model;
    this.#purse = purse;
  }

  async think(job: AgentJob, help: Parameters<Thinker['think']>[1]): Promise<void> {
    try {
      await this.#talk(job, help);
    } catch (error) {
      if (error instanceof SentBack || job.done || !job.kept) throw error;
      // Out of calls, money or time. What lies on the bench was paid for, and it may already be good enough.
      const { failed, parts } = await job.use(SUBMIT, {});
      help.log({ model: this.id, kind: 'handed in as it lay', failed, why: messageOf(error), parts });
      if (failed) throw error;
    }
  }

  async #talk(job: AgentJob, help: Parameters<Thinker['think']>[1]): Promise<void> {
    const { calls, usd, minutes } = job.block.budget;
    const purse = new Purse(`một việc ${job.block.id}`, usd, this.#purse), signal = AbortSignal.timeout(minutes * 60_000);
    const turns: Turn[] = [{ from: 'user', parts: job.opening }];
    let known = 0, spoilt = false;

    for (let left = calls - 1; left >= 0; left--) {
      const ask: Ask = { role: job.block.role, offers: job.offers, turns, long: calls > 3, known };
      const answer = await help.hold('network', () => this.#ask(ask, purse, signal, help.log));
      if (answer.kind === 'gave up' || (answer.kind === 'spoilt' && spoilt)) throw Error(`${this.id}: ${answer.trouble}`);
      spoilt = answer.kind === 'spoilt';
      if (spoilt) continue;
      turns.push({ from: 'model', raw: answer.raw });
      known = answer.size;
      if (answer.kind === 'said') {
        turns.push({ from: 'user', parts: [{ text: `Bài chưa được nộp. Hãy gọi công cụ submit. Còn ${left} lượt trả lời.` }] });
        continue;
      }
      // In the order they were asked for: a later one may build on an earlier one.
      const replies: { call: string; parts: Part[]; failed: boolean }[] = [];
      for (const c of answer.calls) replies.push({ call: c.id, ...(await job.use(c.name, c.input)) });
      if (job.done) return;
      turns.push({ from: 'tools', replies: replies.map((r, i) => (i < replies.length - 1 ? r : { ...r, parts: [...r.parts, { text: `(Còn ${left} lượt trả lời.)` }] })) });
      if (signal.aborted) throw Error(`quá ${minutes} phút`);
    }
    throw new OutOfBudget(`hết ${calls} lượt gọi model mà chưa có bài đạt`);
  }

  async #ask(ask: Ask, purse: Purse, signal: AbortSignal, log: (data: object) => void): Promise<Answer> {
    let plan = this.#model.afford(ask, purse.left);
    // Most of the money set aside for calls under way comes back. Waiting for it beats giving up, and beats asking for a short answer.
    while ((plan?.tokens ?? 0) < (this.#model.afford(ask, purse.most)?.tokens ?? 0)) {
      await purse.settled();
      signal.throwIfAborted();
      plan = this.#model.afford(ask, purse.left);
    }
    // Asking for a hold larger than what is left makes the purse say which ceiling was hit.
    if (!plan) throw (purse.hold(purse.left + 1e-9), Error('không bao giờ tới đây'));
    const settle = purse.hold(plan.usd), started = Date.now();
    try {
      const answer = await this.#model.answer(ask, plan.tokens, signal);
      settle(answer.usd);
      const { kind, trouble, text, usd, usage } = answer;
      log({ model: this.id, kind, trouble, usd, usage, text, calls: answer.calls.map(({ name, input }) => ({ name, input })), ms: Date.now() - started });
      return answer;
    } catch (error) {
      // A talk cut off half way may still be charged, so the worst case is written down.
      const usd = error instanceof Unbilled ? 0 : plan.usd;
      settle(usd);
      log({ model: this.id, kind: 'lost', usd, error: messageOf(error), ms: Date.now() - started });
      if (error instanceof Lost) return { kind: 'spoilt', trouble: error.message, raw: null, text: '', calls: [], usd, size: 0, usage: {} };
      throw error;
    }
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
