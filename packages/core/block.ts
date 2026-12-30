import type { z } from 'zod';
import type { Feedback, Redo } from './agent.ts';
import type { Ports, Values } from './contract.ts';

/** What a running block may touch: only the tools it declared. */
export interface BlockContext {
  tool<T = unknown>(name: string, input: unknown): Promise<T>;
}

interface Common<I extends Ports, O extends Ports> {
  readonly id: string;
  readonly version: number;
  readonly input: I;
  readonly output: O;
  readonly tools: readonly string[];
}

/** Same input, same output. */
export interface CodeBlock<I extends Ports = Ports, O extends Ports = Ports> extends Common<I, O> {
  readonly kind: 'code';
  run(input: Values<I>, context: BlockContext): Promise<Values<O>>;
  /** Objective problems only (BLUEPRINT 10). Any entry rejects the result. */
  check?(input: Values<I>, output: Values<O>): string[];
}

/**
 * Work that takes eyes or judgement. A thinker, a model over the API or an IDE, reads `role` and `brief`, may use the
 * tools that carry an `offer`, and hands in a `draft`. Everything it must not claim by itself is made by `finish`.
 */
export interface AgentBlock<I extends Ports = Ports, O extends Ports = Ports, D = any> extends Common<I, O> {
  readonly kind: 'agent';
  /** Who may think: a model over the API, or an IDE (BLUEPRINT 6). */
  readonly executors: readonly ('api' | 'ide')[];
  /** Ceilings for one job. */
  readonly budget: { readonly calls: number; readonly usd: number; readonly minutes: number };
  /** Standing instructions, the same words for every job. */
  readonly role: string;
  readonly draft: z.ZodType<D>;
  /** Inputs that only help to begin with. Finished work is not done over because one of them alone is otherwise now. */
  readonly startsFrom?: readonly (keyof I & string)[];
  /** The answer when there is nothing to think about. Then nobody is asked. */
  skip?(input: Values<I>): Values<O> | undefined;
  /** `before`: what it kept of the last time it judged this work, for a block that `keeps`. */
  brief(input: Values<I>, before?: unknown): Part[];
  /**
   * For work too long to retype at every change. The draft lies on a bench, the bench's tools change it piece by piece,
   * and `submit` hands in whatever lies there. Work sent back starts from the earlier draft.
   */
  bench?(input: Values<I>, desk: Desk, earlier: D | undefined): Bench<D>;
  /** Objective problems only (BLUEPRINT 10). They go back to the thinker, which may hand in again. */
  check(input: Values<I>, draft: D, desk: Desk): string[] | Promise<string[]>;
  /** What the thinker has yet to do before it may hand in this draft, such as a last look at it. Not asked of one who may not go on. */
  owed?(input: Values<I>, draft: D, desk: Desk): string[];
  /** Release the thinker before finishing if the chosen result itself needs another agent. */
  readonly finishAfterThink?: boolean;
  finish(input: Values<I>, draft: D, desk: Desk): Values<O> | Promise<Values<O>>;
  /** Earlier work that has to be done over, judging by this result. Directions are names; the flow knows which node each one is. */
  sendBack?(input: Values<I>, output: Values<O>): { to: string; notes: Feedback[] }[];
  /**
   * For a judge: what it wants to know again when the work it judged comes back mended. The flow hands it on, as `before`
   * to `brief` and on the desk, so that what was found good and did not change need not be judged twice.
   */
  keeps?(output: Values<O>): unknown;
  /** How much is wrong with the work it judged; less is better. Once nothing may be sent back any more, the flow goes on with the best try, not the last. */
  faults?(input: Values<I>, output: Values<O>): number;
}

/**
 * A place where only the user decides. It approves the values it is given or sends them back; until then it waits.
 * What was signed is the whole input, so any change in it has to be signed again (BLUEPRINT 19.5).
 */
export interface HumanBlock<I extends Ports = Ports, O extends Ports = Ports> extends Common<I, O> {
  readonly kind: 'human';
  /** Whether there is anything to decide. If not, the item goes on as it is, nothing is written down as approved, and the user may still send it back later. */
  asks?(input: Values<I>): boolean;
  /** Objective problems with what the user approved, which may be an edited version. */
  check(input: Values<I>, output: Values<O>): string[];
}

export interface Bench<D = unknown> {
  readonly tools: readonly Tool[];
  /** What a thinker has to know of a bench that has earlier work on it. */
  readonly says?: string;
  /** What lies there. Without it the bench only has tools, and the draft comes whole with `submit`. */
  draft?(): D;
}

export type Block<I extends Ports = Ports, O extends Ports = Ports> = CodeBlock<I, O> | AgentBlock<I, O> | HumanBlock<I, O>;

/** What a thinker reads or looks at. `picture` is a name in `Files`. */
export type Part = { text: string } | { picture: string };

/** What happened so far in one agent job, for its `check` and `finish`. */
export interface Desk extends BlockContext {
  readonly calls: readonly { readonly tool: string; readonly input: any }[];
  /** Why earlier work came back. Empty for new work, and when only something it is made of was changed. */
  readonly notes: readonly Feedback[];
  /** See `keeps`. */
  readonly before?: unknown;
}

export function defineBlock<I extends Ports, O extends Ports>(block: CodeBlock<I, O>): CodeBlock<I, O>;
export function defineBlock<I extends Ports, O extends Ports, D>(block: AgentBlock<I, O, D>): AgentBlock<I, O, D>;
export function defineBlock<I extends Ports, O extends Ports>(block: HumanBlock<I, O>): HumanBlock<I, O>;
export function defineBlock(block: Block): Block {
  if (!/^[a-z]+\.[a-z]+$/.test(block.id)) throw Error(`Tên block không hợp lệ: ${block.id}`);
  if (!Number.isInteger(block.version) || block.version < 1) throw Error(`${block.id}: version phải là số nguyên từ 1`);
  return block;
}

/** One question of a block's exam: a real input, and what must be true of the answer. Returned strings are mistakes. */
export interface Question<I extends Ports, O extends Ports> {
  about: string;
  input: Values<I>;
  /** For an agent: the question is to mend this earlier draft. */
  redo?: Redo;
  mistakes(output: Values<O>): string[] | Promise<string[]>;
}

/** A service handed to blocks. Its `version` changes when its answers change, so results built on it are redone. */
export interface Tool {
  readonly name: string;
  readonly version: number | string;
  /** Machine resource held for the length of one call (BLUEPRINT 5.3). */
  readonly needs?: string;
  /** Present when a thinker may call it too: what it is told, and what it may send. Such a tool answers with `Part[]`. */
  readonly offer?: {
    readonly about: string;
    readonly input: z.ZodType;
    /** The form is too rich for a provider to hold a model to it. Mistakes are found here instead, and told. */
    readonly loose?: boolean;
  };
  call(input: any): Promise<unknown>;
}
