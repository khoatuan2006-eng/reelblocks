import type { Ports, Values } from './contract.ts';

/** What a running block may touch: only the tools it declared. */
export interface BlockContext {
  tool<T = unknown>(name: string, input: unknown): Promise<T>;
}

/** A `code` block: same input, same output. `agent` and `human` kinds arrive with the first block that needs them. */
export interface Block<I extends Ports = Ports, O extends Ports = Ports> {
  readonly id: string;
  readonly version: number;
  readonly kind: 'code';
  readonly input: I;
  readonly output: O;
  readonly tools: readonly string[];
  run(input: Values<I>, context: BlockContext): Promise<Values<O>>;
  /** Objective problems only (BLUEPRINT 10). Any entry rejects the result. */
  check?(input: Values<I>, output: Values<O>): string[];
}

export function defineBlock<I extends Ports, O extends Ports>(block: Block<I, O>): Block<I, O> {
  if (!/^[a-z]+\.[a-z]+$/.test(block.id)) throw Error(`Tên block không hợp lệ: ${block.id}`);
  if (!Number.isInteger(block.version) || block.version < 1) throw Error(`${block.id}: version phải là số nguyên từ 1`);
  return block;
}

/** One question of a block's exam: a real input, and what must be true of the answer. Returned strings are mistakes. */
export interface Question<I extends Ports, O extends Ports> {
  about: string;
  input: Values<I>;
  mistakes(output: Values<O>): string[];
}

/** A service handed to blocks. Bump `version` when its answers change, so results built on it are redone. */
export interface Tool {
  readonly name: string;
  readonly version: number;
  /** Machine resource held for the length of one call (BLUEPRINT 5.3). */
  readonly needs?: string;
  call(input: any): Promise<unknown>;
}
