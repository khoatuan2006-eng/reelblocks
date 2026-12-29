import { z } from 'zod';
import type { AgentBlock, Bench, BlockContext, Desk, Part, Tool } from './block.ts';
import { problemsOf, type Ports, type Values } from './contract.ts';
import { SentBack } from './gate.ts';

/** A remark on earlier work. The only data type core itself understands (BLUEPRINT 5.5). */
export const Feedback = z.object({
  by: z.enum(['user', 'reviewer', 'director']),
  /** Id of the scene, cut, beat or need it is about. Null: the whole thing. */
  about: z.string().nullable(),
  /** Word for word. */
  text: z.string().regex(/\S/),
});
export type Feedback = z.infer<typeof Feedback>;

/** Work sent back: the remarks, and the earlier draft to go on from. No remarks: what it is made of was changed. For a judge the draft is what it `keeps`. */
export interface Redo {
  notes: Feedback[];
  draft: unknown;
}

export interface Offer {
  name: string;
  about: string;
  input: z.ZodType;
  loose?: boolean;
}

export interface Reply {
  parts: Part[];
  /** The call was refused, and `parts` says why. */
  failed: boolean;
}

/** Hears what a thinker does: that it took the job, and every tool it used with what came back. */
export type Tell = (kind: 'taken' | 'used', data: object) => void;

/** Name of the tool that hands in the work. */
export const SUBMIT = 'submit';

/**
 * One agent job on the desk: what to read, what may be used, and the one way to hand in.
 * It knows nothing of who is thinking, so an API model and an IDE pass through the same door (BLUEPRINT 6).
 */
export class AgentJob<I extends Ports = Ports, O extends Ports = Ports, D = any> {
  readonly block: AgentBlock<I, O, D>;
  readonly opening: Part[];
  readonly offers: Offer[];
  /** Set once the work was accepted. */
  done?: { draft: D; outputs: Values<O> } | { draft: D; finish: () => Promise<Values<O>> };
  readonly #input: Values<I>;
  readonly #desk: Desk;
  readonly #calls: { tool: string; input: unknown }[] = [];
  readonly #bench?: Bench<D>;
  readonly #tell: Tell;
  #last: Promise<unknown> = Promise.resolve();

  constructor(block: AgentBlock<I, O, D>, input: Values<I>, context: BlockContext, tools: Tool[], redo?: Redo, tell: Tell = () => {}) {
    this.#tell = tell;
    this.block = block;
    this.#input = input;
    const before = block.keeps && redo?.draft, again = block.keeps ? undefined : redo;
    this.#desk = { tool: context.tool, calls: this.#calls, notes: again?.notes ?? [], before };
    this.#bench = block.bench?.(input, this.#desk, again && block.draft.parse(again.draft));
    this.opening = [...block.brief(input, before), ...(again ? [recall(again, !this.#bench?.draft)] : []), ...(this.#bench?.says ? [{ text: this.#bench.says }] : [])];
    this.offers = [
      ...[...(this.#bench?.tools ?? []), ...tools].flatMap(t => (t.offer ? [{ name: t.name, ...t.offer }] : [])),
      this.#bench?.draft
        ? { name: SUBMIT, about: 'Nộp bản đang có trên bàn. Nếu còn lỗi, bạn sẽ nhận lại danh sách lỗi để sửa rồi nộp lại.', input: z.object({}) }
        : { name: SUBMIT, about: 'Nộp bài. Nếu bài có lỗi, bạn sẽ nhận lại danh sách lỗi để sửa rồi nộp lại.', input: block.draft },
    ];
  }

  /** Everything a thinker does goes through here. A bad call is answered, never thrown: the thinker can correct it. */
  use(name: string, input: unknown): Promise<Reply> {
    const own = this.#bench?.tools.find(t => t.name === name);
    if (!own && name !== SUBMIT) return this.#told(name, input, () => this.#use(name, input));
    return this.#inTurn(() => this.#told(name, input, () => this.#use(name, input, own)));
  }

  /** An IDE took the job. */
  taken(by: string): void {
    this.#tell('taken', { by });
  }

  /** The one place where the doings of a thinker are written down, whoever it is. */
  async #told(tool: string, input: unknown, task: () => Promise<Reply>, late = false): Promise<Reply> {
    const started = Date.now(), tell = ({ parts, failed }: Reply) => this.#tell('used', { tool, input, parts, failed, ms: Date.now() - started, ...(late && { late }) });
    try {
      const reply = await task();
      tell(reply);
      return reply;
    } catch (error) {
      tell({ parts: [{ text: error instanceof Error ? error.message : String(error) }], failed: true });
      throw error;
    }
  }

  /**
   * The thinker may not go on. What lies on the bench was paid for and may already be good enough, so it is handed in
   * without the last look its thinker still owes. Undefined: this job has no bench to take it from.
   */
  async handInAsItLies(): Promise<Reply | undefined> {
    if (!this.#bench?.draft) return undefined;
    return this.#inTurn(async () => (this.done ? taken : this.#told(SUBMIT, {}, () => this.#submit(this.#bench!.draft!(), false), true)));
  }

  /** An IDE may ask for several things at once. There is one bench, so what is done to it is done in turn. */
  #inTurn(task: () => Promise<Reply>): Promise<Reply> {
    const mine = this.#last.then(task);
    this.#last = mine.catch(() => {});
    return mine;
  }

  async #use(name: string, input: unknown, own?: Tool): Promise<Reply> {
    if (this.done) return refuse('Bài đã được nhận.');
    const offer = this.offers.find(o => o.name === name);
    if (!offer) return refuse(`Không có công cụ "${name}". Có: ${this.offers.map(o => o.name).join(', ')}.`);
    const given = offer.input.safeParse(input);
    if (!given.success) return refuse(`Sai định dạng: ${problemsOf(given.error)}`);
    if (name === SUBMIT) return this.#submit(this.#bench?.draft ? this.#bench.draft() : given.data);
    try {
      const parts = own ? ((await own.call(given.data)) as Part[]) : await this.#desk.tool<Part[]>(name, given.data);
      this.#calls.push({ tool: name, input: given.data });
      return { parts, failed: false };
    } catch (error) {
      // The thinker found out that earlier work has to change first. That ends this job.
      if (error instanceof SentBack) throw error;
      return refuse(error instanceof Error ? error.message : String(error));
    }
  }

  async #submit(work: unknown, owing = true): Promise<Reply> {
    const whole = this.block.draft.safeParse(work);
    if (!whole.success) return refuse(`Bài chưa đủ: ${problemsOf(whole.error)}`);
    const draft = whole.data;
    const problems = await this.block.check(this.#input, draft, this.#desk);
    if (problems.length) return refuse(`Bài chưa được nhận. Sửa các lỗi sau rồi nộp lại toàn bộ:\n- ${problems.join('\n- ')}`);
    const owed = owing ? (this.block.owed?.(this.#input, draft, this.#desk) ?? []) : [];
    if (owed.length) return refuse(`Chưa nộp được, còn việc phải làm trước:\n- ${owed.join('\n- ')}`);
    const finish = async () => this.block.finish(this.#input, draft, this.#desk);
    this.done = this.block.finishAfterThink ? { draft, finish } : { draft, outputs: await finish() };
    return taken;
  }
}

const taken: Reply = { parts: [{ text: 'Đã nhận bài.' }], failed: false };

const refuse = (text: string): Reply => ({ parts: [{ text }], failed: true });

const recall = ({ notes, draft }: Redo, retyped: boolean): Part => ({
  text: [
    ...(notes.length
      ? ['Bài này đã được làm một lần và bị trả lại. Sửa tiếp trên bài cũ theo đúng góp ý, giữ nguyên phần không bị góp ý.', `Góp ý:\n${notes.map(n => `- ${n.about ? `[${n.about}] ` : ''}${n.text}`).join('\n')}`]
      : ['Bài này đã được làm một lần, rồi một thứ dùng trong bài bị đổi. Sửa tiếp trên bài cũ cho hợp với thứ mới, giữ nguyên phần còn lại.']),
    retyped ? `Bài đã nộp lần trước:\n${JSON.stringify(draft)}` : 'Bài đã nộp lần trước đang nằm sẵn trên bàn.',
  ].join('\n\n'),
});

/** Whoever does the thinking of an agent job. Returns when `job.done` is set, throws when it gives up. */
export interface Thinker {
  /** Part of the reuse key: another model, or the same one set differently, is other work. */
  readonly id: string;
  readonly executor: 'api' | 'ide';
  think(job: AgentJob, help: { hold<T>(resource: string, task: () => Promise<T>): Promise<T>; log(data: object): void }): Promise<void>;
}
