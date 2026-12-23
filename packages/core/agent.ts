import { z } from 'zod';
import type { AgentBlock, BlockContext, Desk, Part, Tool } from './block.ts';
import { problemsOf, type Ports, type Values } from './contract.ts';

/** A remark on earlier work. The only data type core itself understands (BLUEPRINT 5.5). */
export const Feedback = z.object({
  by: z.enum(['user', 'reviewer']),
  /** Id of the scene, cut, beat or need it is about. Null: the whole thing. */
  about: z.string().nullable(),
  /** Word for word. */
  text: z.string().regex(/\S/),
});
export type Feedback = z.infer<typeof Feedback>;

/** Work sent back: the remarks, and the earlier draft to go on from. */
export interface Redo {
  notes: Feedback[];
  draft: unknown;
}

export interface Offer {
  name: string;
  about: string;
  input: z.ZodType;
}

export interface Reply {
  parts: Part[];
  /** The call was refused, and `parts` says why. */
  failed: boolean;
}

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
  done?: { draft: D; outputs: Values<O> };
  readonly #input: Values<I>;
  readonly #desk: Desk;
  readonly #calls: { tool: string; input: unknown }[] = [];

  constructor(block: AgentBlock<I, O, D>, input: Values<I>, context: BlockContext, tools: Tool[], redo?: Redo) {
    this.block = block;
    this.#input = input;
    this.#desk = { tool: context.tool, calls: this.#calls };
    this.opening = redo ? [...block.brief(input), ...recall(redo)] : block.brief(input);
    this.offers = [
      ...tools.flatMap(t => (t.offer ? [{ name: t.name, ...t.offer }] : [])),
      { name: SUBMIT, about: 'Nộp bài. Nếu bài có lỗi, bạn sẽ nhận lại danh sách lỗi để sửa rồi nộp lại.', input: block.draft },
    ];
  }

  /** Everything a thinker does goes through here. A bad call is answered, never thrown: the thinker can correct it. */
  async use(name: string, input: unknown): Promise<Reply> {
    if (this.done) return refuse('Bài đã được nhận.');
    const offer = this.offers.find(o => o.name === name);
    if (!offer) return refuse(`Không có công cụ "${name}". Có: ${this.offers.map(o => o.name).join(', ')}.`);
    const given = offer.input.safeParse(input);
    if (!given.success) return refuse(`Sai định dạng: ${problemsOf(given.error)}`);
    if (name === SUBMIT) return this.#submit(given.data as D);
    try {
      const parts = await this.#desk.tool<Part[]>(name, given.data);
      this.#calls.push({ tool: name, input: given.data });
      return { parts, failed: false };
    } catch (error) {
      return refuse(error instanceof Error ? error.message : String(error));
    }
  }

  async #submit(draft: D): Promise<Reply> {
    const problems = await this.block.check(this.#input, draft, this.#desk);
    if (problems.length) return refuse(`Bài chưa được nhận. Sửa các lỗi sau rồi nộp lại toàn bộ:\n- ${problems.join('\n- ')}`);
    this.done = { draft, outputs: await this.block.finish(this.#input, draft, this.#desk) };
    return { parts: [{ text: 'Đã nhận bài.' }], failed: false };
  }
}

const refuse = (text: string): Reply => ({ parts: [{ text }], failed: true });

const recall = ({ notes, draft }: Redo): Part[] => [
  {
    text: [
      'Bài này đã được làm một lần và bị trả lại. Sửa tiếp trên bài cũ theo đúng góp ý, giữ nguyên phần không bị góp ý.',
      `Góp ý:\n${notes.map(n => `- ${n.about ? `[${n.about}] ` : ''}${n.text}`).join('\n')}`,
      `Bài đã nộp lần trước:\n${JSON.stringify(draft)}`,
    ].join('\n\n'),
  },
];

/** Whoever does the thinking of an agent job. Returns when `job.done` is set, throws when it gives up. */
export interface Thinker {
  /** Part of the reuse key: another model, or the same one set differently, is other work. */
  readonly id: string;
  readonly executor: 'api' | 'ide';
  think(job: AgentJob, help: { hold<T>(resource: string, task: () => Promise<T>): Promise<T>; log(data: object): void }): Promise<void>;
}
