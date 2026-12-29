import { defineBlock, type Contract, type HumanBlock, type Ports } from '#core';
import { asks, problems } from './rules.ts';

/**
 * BLUEPRINT 19.5. Where the user approves one kind of data or sends it back. `show` is what is laid beside it, such as
 * the frames of a plan; it is signed too, so new frames ask for a new signature.
 */
export default function gate<T, S extends Ports>(item: Contract<T>, show = {} as S): HumanBlock<{ item: Contract<T> } & S, { item: Contract<T> }> {
  return defineBlock<{ item: Contract<T> } & S, { item: Contract<T> }>({
    id: 'gate.approve',
    version: 4,
    kind: 'human',
    input: { item, ...show },
    output: { item },
    tools: [],
    asks: given => asks(item.type, (given as { item: T }).item),
    check: (given, approved) => problems(item.type, (given as { item: T }).item, (approved as { item: T }).item),
  });
}
