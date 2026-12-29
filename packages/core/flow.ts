import { z } from 'zod';
import type { Feedback, Redo } from './agent.ts';
import type { Block } from './block.ts';
import type { Contract, Ports } from './contract.ts';
import { SentBack, Waiting, type Pending } from './gate.ts';
import { canonical, hashOf } from './hash.ts';
import type { JobResult, Runner } from './runner.ts';
import type { Memory } from './store.ts';

const Node = z.strictObject({
  /** `<block>@<version>` */
  block: z.string().regex(/^[a-z]+\.[a-z]+@\d+$/),
  in: z.record(z.string(), z.string()),
  /** One job per item of this list. Items have an `id`. */
  each: z.string().optional(),
  /** Nodes that must have ended first though no wire comes from them: what they leave in a knowledge store is found by looking there, or is missing there. */
  after: z.array(z.string()).optional(),
  /** Which node does the work again, for every direction this one may send back to. */
  sendBack: z.record(z.string(), z.string()).optional(),
  /** Times an agent may send back before its scene goes on to the user anyway. The user may send back as often as they like. */
  max: z.number().int().positive().optional(),
});
/** Nodes that run again for every item, one item after the other. */
const Group = z.strictObject({ each: z.string(), nodes: z.record(z.string(), Node) });
const FlowFile = z.strictObject({ id: z.string(), version: z.number().int().positive(), nodes: z.record(z.string(), z.union([Node, Group])) });
type Node = z.infer<typeof Node>;
type Group = z.infer<typeof Group>;

/** The blocks a flow may name. One that fits any type, as a gate does, is made for what is plugged into it. */
export type BlockShelf = Record<string, Block<any, any> | ((wires: Ports) => Block<any, any>)>;

export interface Step {
  /** The node, with the item it ran for: `cast/lan`, `scene/S01/direct`. */
  at: string;
  state: 'running' | 'done' | 'waiting' | 'failed' | 'blocked';
  /** Of the job it is about, if it came that far. */
  key?: string;
  /** When it came to this state, in ms. */
  since: number;
  outputs?: Record<string, unknown>;
  error?: string;
  /** For a gate the work came to, decided or not, with the directions it may send back to. */
  gate?: Pending & { directions: string[] };
}

/** A node as it is drawn: which nodes something comes from, those it only waits for included. In a group the names read `scene.direct`. */
export interface Drawn {
  name: string;
  block: string;
  kind: Block['kind'];
  /** Runs once for every item of a list. */
  many: boolean;
  from: string[];
}

/** What a wire carries. Only a whole port has a `type`; a part of one is known by its schema. */
interface Shape {
  type: string | null;
  schema: z.ZodType;
}
export interface RunOptions {
  /** What this film keeps between runs. Without it, work whose parts changed is begun anew. */
  memory?: Memory;
  /** True: no further scene is begun in this run. The one at work is finished. */
  hold?: () => boolean;
}

/** Where a name is looked up: inside the group first, then outside. */
interface Place {
  nodes: Record<string, Node | Group>;
  prefix: string;
  /** Inside a group. */
  item?: { id: string };
  before?: Place;
  outside?: Place;
}

const isGroup = (n: Node | Group): n is Group => 'nodes' in n;
const MARK = /^(\$?[a-zA-Z]+)(\[\*\]|\[\$key\])?$/;

/** A wire such as `cast[*].choice` or `$prev.direct.state`, taken apart. `$prev.direct.state | $run.before` has a `start`: what is given to the first item, which has none before it. */
function parse(wire: string): { head: string; pick: '' | '[*]' | '[$key]'; path: string[]; start?: string } {
  const begun = /^(\$prev\..+) \| \$run\.([a-zA-Z]+)$/.exec(wire);
  if (begun) return { ...parse(begun[1]!), start: begun[2]! };
  const [first = '', ...path] = wire.split('.'), found = MARK.exec(first);
  if (!found || !path.every(p => /^[a-zA-Z]+$/.test(p))) throw Error(`không hiểu "${wire}"`);
  return { head: found[1]!, pick: (found[2] ?? '') as '' | '[*]' | '[$key]', path };
}

/**
 * Blocks joined into a process by data alone (BLUEPRINT 8.4). A flow that could not work is refused when it is loaded.
 *
 * Running it always starts from the beginning and finds what is done already in the store. So it stops at a gate by
 * simply ending, and goes on when it is run again after the user decided. Work sent back is replayed the same way.
 */
export class Flow {
  readonly id: string;
  readonly #nodes: Record<string, Node | Group>;
  readonly #blocks = new Map<string, Block<any, any>>();
  /** What the flow wants from outside, by name. */
  readonly #wanted = new Map<string, Contract>();
  /** Top nodes whose results reach the end by no wire. They only help, so a flow can be done without them. */
  readonly #aside: Set<string>;

  constructor(file: unknown, shelf: BlockShelf) {
    const { id, nodes } = FlowFile.parse(file);
    this.id = id;
    this.#nodes = nodes;
    const wrong: string[] = [];
    const inspect = new Inspector(nodes, shelf, this.#blocks, this.#wanted);
    for (const [name, node] of Object.entries(nodes)) {
      for (const at of isGroup(node) ? Object.keys(node.nodes).map(n => `${name}.${n}`) : [name]) {
        try {
          inspect.outputsOf(at);
        } catch (error) {
          const said = `${at}: ${(error as Error).message}`;
          // A broken node breaks everything after it. The cause is told once.
          if (!(error instanceof Known)) wrong.push(said);
        }
      }
    }
    if (wrong.length) throw Error(`Flow "${id}" không chạy được:\n- ${wrong.join('\n- ')}`);
    this.#aside = asideIn(nodes);
  }

  /** The nodes and wires, for a picture of them. */
  get drawn(): Drawn[] {
    const one = (name: string, node: Node, many: boolean, group?: string): Drawn => {
      const inside = group ? (this.#nodes[group] as Group) : undefined, wires = [...Object.values(node.in), ...(node.each ? [node.each] : [])].map(parse);
      const from = wires.filter(w => !w.head.startsWith('$')).map(({ head, path }) => (inside && head in inside.nodes ? `${group}.${head}` : isGroup(this.#nodes[head]!) ? `${head}.${path[0]}` : head));
      return { name, block: node.block.split('@')[0]!, kind: this.#blocks.get(name)!.kind, many, from: [...new Set([...from, ...(node.after ?? [])])] };
    };
    return Object.entries(this.#nodes).flatMap(([name, node]) => (isGroup(node) ? Object.entries(node.nodes).map(([inner, n]) => one(`${name}.${inner}`, n, true, name)) : [one(name, node, node.each !== undefined)]));
  }

  /** Goes as far as it can, or as `hold` lets it. `onStep` hears of every node as its work starts and as it ends, again when it was done over. */
  async run(runner: Runner, given: Record<string, unknown>, onStep: (step: Step) => void = () => {}, options: RunOptions = {}): Promise<{ done: boolean; steps: Step[] }> {
    for (const [name, { type, schema }] of this.#wanted) if (!schema.safeParse(given[name]).success) throw Error(`Flow "${this.id}" cần "${name}" kiểu ${type}`);
    const redo = new Map<string, Redo>(), rounds = new Map<string, number>(), tries = new Map<string, Try[]>();
    for (;;) {
      const pass = new Pass(this.#nodes, this.#blocks, runner, given, redo, rounds, tries, onStep, options);
      await pass.finish();
      for (const [target, before] of pass.back) before ? redo.set(target, before) : redo.delete(target);
      if (!pass.returns.length && !pass.back.size) return { done: pass.steps.every(s => s.state === 'done' || this.#aside.has(s.at.split('/')[0]!)), steps: pass.steps };
      for (const [at, note] of pass.again) redo.set(at, note);
      for (const { target, note } of pass.returns) redo.set(target, note);
      for (const from of new Set(pass.returns.filter(r => !r.byUser).map(r => r.from))) rounds.set(from, (rounds.get(from) ?? 0) + 1);
      for (const { from } of pass.returns.filter(r => r.byUser)) {
        // After a word of the user the reviewer starts counting anew, and no try from before it will do.
        for (const known of [rounds, tries]) for (const at of [...known.keys()]) if (at.startsWith(from.slice(0, from.lastIndexOf('/') + 1))) known.delete(at);
      }
    }
  }
}

/** Nodes named by an "after", and what only they need. */
function asideIn(nodes: Record<string, Node | Group>): Set<string> {
  const inside = (node: Node | Group): Node[] => (isGroup(node) ? Object.values(node.nodes) : [node]);
  const wired = (name: string): string[] => [nodes[name]!.each ?? [], ...inside(nodes[name]!).map(n => Object.values(n.in))].flat().map(w => parse(w).head).filter(head => head !== name && head in nodes);
  const needed = new Set<string>(), helpers = new Set(Object.values(nodes).flatMap(n => inside(n).flatMap(i => i.after ?? [])));
  const read = new Set(Object.keys(nodes).flatMap(wired));
  const need = (name: string): void => {
    if (needed.has(name)) return;
    needed.add(name);
    wired(name).forEach(need);
  };
  Object.keys(nodes).filter(name => !read.has(name) && !helpers.has(name)).forEach(need);
  return new Set(Object.keys(nodes).filter(name => !needed.has(name)));
}

/** Follows every wire once, before anything costs money. */
class Inspector {
  readonly #nodes: Record<string, Node | Group>;
  readonly #shelf: BlockShelf;
  readonly #blocks: Map<string, Block<any, any>>;
  readonly #wanted: Map<string, Contract>;
  readonly #under = new Set<string>();
  readonly #broken = new Set<string>();

  constructor(nodes: Record<string, Node | Group>, shelf: BlockShelf, blocks: Map<string, Block<any, any>>, wanted: Map<string, Contract>) {
    this.#nodes = nodes;
    this.#shelf = shelf;
    this.#blocks = blocks;
    this.#wanted = wanted;
  }

  outputsOf(at: string): Ports {
    const known = this.#blocks.get(at);
    if (known) return known.output;
    if (this.#broken.has(at)) throw new Known(at);
    if (this.#under.has(at)) throw Error(`nối thành vòng: ${[...this.#under, at].join(' → ')}`);
    this.#under.add(at);
    try {
      const block = this.#build(at);
      this.#blocks.set(at, block);
      return block.output;
    } catch (error) {
      this.#broken.add(at);
      throw error;
    } finally {
      this.#under.delete(at);
    }
  }

  #build(at: string): Block<any, any> {
    const [first, second] = at.split('.') as [string, string?], outer = this.#nodes[first]!, group = isGroup(outer) ? outer : undefined, node = (group ? group.nodes[second!] : outer) as Node;
    const [id, version] = node.block.split('@') as [string, string], found = this.#shelf[id];
    if (!found) throw Error(`chưa có block ${id}`);
    const items = node.each ?? group?.each, each = items === undefined ? undefined : this.#itemOf(items, node.each === undefined ? undefined : group);
    if (node.each !== undefined && group) throw Error('trong một nhóm thì không dùng "each" nữa');

    const wires = Object.fromEntries(Object.entries(node.in).map(([port, wire]) => [port, this.#follow(wire, group, each)] as const));
    const block = typeof found === 'function' ? found(Object.fromEntries(Object.entries(wires).map(([port, s]) => [port, whole(port, s)]))) : found;
    if (block.version !== Number(version)) throw Error(`flow viết cho ${node.block}, block đang là bản ${block.version}`);
    for (const port of Object.keys(wires)) if (!(port in block.input)) throw Error(`${id} không có đầu vào "${port}"`);
    for (const [port, want] of Object.entries(block.input as Ports)) {
      const got = wires[port];
      if (got === undefined) throw Error(`thiếu đầu vào "${port}"`);
      const { path, start } = parse(node.in[port]!);
      if (start) this.#want(start, node.in[port]!, want);
      if (got === null) this.#want(path[0]!, node.in[port]!, want);
      else if (got.schema !== want.schema && got.type !== want.type && `${got.type}?` !== want.type) throw Error(`"${port}" cần ${want.type}, nhưng "${node.in[port]}" là ${got.type ?? 'một phần của kiểu khác'}`);
    }

    for (const name of node.after ?? []) {
      const first = this.#nodes[name];
      if (group || !first || isGroup(first)) throw Error(`"after" chỉ đợi được node ngoài nhóm, không có "${name}"`);
      this.outputsOf(name);
    }
    if (block.kind === 'code' && node.sendBack) throw Error('block code không trả việc lại');
    if (block.kind === 'agent' && node.sendBack && node.max === undefined) throw Error('có "sendBack" thì phải có "max"');
    for (const target of Object.values(node.sendBack ?? {})) {
      const spec = group?.nodes[target] ?? this.#nodes[target];
      if (!spec || isGroup(spec)) throw Error(`trả việc về "${target}" nhưng không có node này`);
      const there = this.#shelf[spec.block.split('@')[0]!];
      if (there && (typeof there === 'function' || there.kind !== 'agent')) throw Error(`trả việc về "${target}", nhưng đó không phải block agent nên không sửa theo góp ý được`);
    }
    return block;
  }

  /** What `$each` is. */
  #itemOf(wire: string, group: Group | undefined): Shape {
    const list = this.#follow(wire, group, undefined), item = list && open(list.schema);
    if (!(item instanceof z.ZodArray)) throw Error(`"${wire}" không phải danh sách`);
    const one = item.element as z.ZodType, inside = open(one);
    if (!(inside instanceof z.ZodObject) || !('id' in inside.shape)) throw Error(`mỗi phần tử của "${wire}" phải có id`);
    return { type: null, schema: one };
  }

  /** Null: it comes from outside, so it is whatever the port asks for. */
  #follow(wire: string, group: Group | undefined, each: Shape | undefined): Shape | null {
    const { head, pick, path } = parse(wire);
    if (head === '$run') {
      if (path.length !== 1) throw Error(`"${wire}" phải có dạng $run.tên`);
      return null;
    }
    if (head === '$each') {
      if (!each) throw Error('"$each" chỉ có nghĩa khi node hoặc nhóm có "each"');
      return dig(each, path, wire);
    }
    const [next, ...rest] = path;
    if (next === undefined) throw Error(`"${wire}" phải ghi rõ đầu ra nào`);
    if (head === '$prev') {
      if (!group?.nodes[next]) throw Error(`"${wire}": trong nhóm không có node "${next}"`);
      // The one before is another run of the same nodes, so this is no circle. Only the outputs of the block matter.
      const block = this.#shelf[group.nodes[next].block.split('@')[0]!];
      if (!block || typeof block === 'function') throw Error(`"${wire}": không lấy kết quả lần trước của node này được`);
      const got = this.#port(block.output, rest, wire);
      if (got.type === null) throw Error(`"${wire}" phải là cả một đầu ra`);
      return { type: `${got.type}?`, schema: got.schema.nullable() };
    }
    if (group?.nodes[head]) return this.#port(this.outputsOf(`${Object.keys(this.#nodes).find(n => this.#nodes[n] === group)}.${head}`), path, wire);
    const node = this.#nodes[head];
    if (!node) throw Error(`"${wire}": không có node "${head}"`);
    const many = isGroup(node) || node.each !== undefined;
    if (many !== (pick !== '')) throw Error(many ? `"${head}" chạy nhiều lần, phải ghi ${head}[*] hoặc ${head}[$key]` : `"${head}" chỉ chạy một lần, bỏ "${pick}"`);
    if (pick === '[$key]' && !each) throw Error(`"${wire}": "$key" chỉ có nghĩa khi có "each"`);
    const got = isGroup(node) ? (node.nodes[next] ? this.#port(this.outputsOf(`${head}.${next}`), rest, wire) : undefined) : this.#port(this.outputsOf(head), path, wire);
    if (!got) throw Error(`"${wire}": nhóm "${head}" không có node "${next}"`);
    return pick === '[*]' ? { type: got.type && `${got.type}[]`, schema: got.schema.array() } : got;
  }

  #port(outputs: Ports, [port, ...rest]: string[], wire: string): Shape {
    const found = port === undefined ? undefined : outputs[port];
    if (!found) throw Error(`"${wire}": không có đầu ra "${port ?? ''}", chỉ có ${Object.keys(outputs).join(', ')}`);
    return dig(found, rest, wire);
  }

  #want(name: string, wire: string, contract: Contract): void {
    const before = this.#wanted.get(name);
    if (before && before.type !== contract.type) throw Error(`"${wire}" vừa là ${before.type} vừa là ${contract.type}`);
    this.#wanted.set(name, contract);
  }
}

/** The cause was told at another node. */
class Known extends Error {}

const open = (schema: z.ZodType): z.ZodType => (schema instanceof z.ZodNullable || schema instanceof z.ZodOptional ? open(schema.unwrap() as z.ZodType) : schema);

function dig(from: Shape, path: string[], wire: string): Shape {
  let at = from;
  for (const name of path) {
    const inside = open(at.schema), next = inside instanceof z.ZodObject ? (inside.shape[name] as z.ZodType | undefined) : undefined;
    if (!next) throw Error(`"${wire}": không có phần "${name}"`);
    at = { type: null, schema: next };
  }
  return at;
}

function whole(port: string, shape: Shape | null): Contract {
  if (shape?.type) return shape as Contract;
  throw Error(`"${port}" phải nối với cả một đầu ra của node khác`);
}

/** One go at work that was judged. */
interface Try {
  faults: number;
  /** Exact inputs shown to the judge. Rebuilding the plan may have left all of them unchanged. */
  judged: string;
  target: string;
  /** What the work was done over from, and a sign of what else it was made of. With the same two it is in the store. */
  redo: Redo | undefined;
  /** What the judge knew then of the time before. */
  before: Redo | undefined;
  input: string;
}

/** Something it needs is not there yet. */
class Blocked extends Error {}

/** Once through the flow, from the beginning. */
class Pass {
  readonly steps: Step[] = [];
  readonly returns: { from: string; target: string; note: Redo; byUser: boolean }[] = [];
  /** Nodes whose earlier try was better, with what that one was done over from. */
  readonly back = new Map<string, Redo | undefined>();
  /** Nodes that go on from what they did, though nobody had a word for them. */
  readonly again = new Map<string, Redo>();
  readonly #blocks: Map<string, Block<any, any>>;
  readonly #runner: Runner;
  readonly #given: Record<string, unknown>;
  readonly #redo: Map<string, Redo>;
  readonly #rounds: Map<string, number>;
  readonly #tries: Map<string, Try[]>;
  readonly #inputs = new Map<string, string>();
  /** Jobs that came to a result. Asking `#jobs` for one that waits for the asker would never end. */
  readonly #ended = new Map<string, JobResult<any>>();
  readonly #onStep: (step: Step) => void;
  readonly #options: RunOptions;
  /** Whether a scene may begin, asked once for each. */
  readonly #held = new Map<string, boolean>();
  readonly #top: Place;
  readonly #jobs = new Map<string, Promise<JobResult<any>>>();
  readonly #items = new Map<string, Promise<Place[]>>();

  constructor(nodes: Record<string, Node | Group>, blocks: Map<string, Block<any, any>>, runner: Runner, given: Record<string, unknown>, redo: Map<string, Redo>, rounds: Map<string, number>, tries: Map<string, Try[]>, onStep: (step: Step) => void, options: RunOptions) {
    this.#options = options;
    this.#blocks = blocks;
    this.#runner = runner;
    this.#given = given;
    this.#redo = redo;
    this.#rounds = rounds;
    this.#tries = tries;
    this.#onStep = onStep;
    this.#top = { nodes, prefix: '' };
  }

  /** Jobs end in any order. The steps are told in the order the flow is written. */
  async finish(): Promise<void> {
    const names = Object.keys(this.#top.nodes);
    await Promise.allSettled(names.map(name => this.#all(name)));
    const order = (await Promise.all(names.map(name => this.#stepsOf(name)))).flat();
    this.steps.sort((a, b) => order.indexOf(a.at) - order.indexOf(b.at));
  }

  async #stepsOf(name: string): Promise<string[]> {
    const node = this.#top.nodes[name]!;
    if (node.each === undefined) return [name];
    const places = await this.#placesOf(name).catch(() => []);
    return places.flatMap(({ prefix }) => (isGroup(node) ? Object.keys(node.nodes).map(inner => `${prefix}/${inner}`) : [prefix]));
  }

  /** Everything a top node or group has to do. */
  async #all(name: string): Promise<JobResult<any>[]> {
    const node = this.#top.nodes[name]!;
    if (node.each === undefined) return [await this.#job(name, this.#top)];
    const places = await this.#placesOf(name);
    return settled(places.flatMap(place => (isGroup(node) ? Object.keys(node.nodes).map(inner => this.#job(inner, place)) : [this.#job(name, place)])));
  }

  /** One place for every item of a list. In a group each knows the one before it. */
  #placesOf(name: string): Promise<Place[]> {
    return remember(this.#items, name, async () => {
      const node = this.#top.nodes[name]!, list = (await this.#value(node.each!, this.#top)) as { id: string }[], places: Place[] = [];
      if (new Set(list.map(i => i.id)).size < list.length) throw Error(`"${node.each}" có hai phần tử trùng mã`);
      for (const item of list) places.push({ nodes: isGroup(node) ? node.nodes : {}, prefix: `${name}/${item.id}`, item, outside: this.#top, before: isGroup(node) ? places.at(-1) : undefined });
      return places;
    });
  }

  #job(name: string, place: Place): Promise<JobResult<any>> {
    const inGroup = name in place.nodes && place !== this.#top, at = inGroup ? `${place.prefix}/${name}` : place.item ? place.prefix : name;
    return remember(this.#jobs, at, async () => {
      const node = (inGroup ? place.nodes[name] : this.#top.nodes[name]) as Node, block = this.#blocks.get(inGroup ? `${place.prefix.split('/')[0]}.${name}` : name)!;
      let key: string | undefined;
      const tell = (step: Omit<Step, 'at' | 'gate' | 'since'>, pending?: Pending) => {
        const all: Step = { at, key: pending?.key ?? key, since: Date.now(), ...step, ...(pending && { gate: { ...pending, directions: Object.keys(node.sendBack ?? {}) } }) };
        if (all.state !== 'running') this.steps.push(all);
        this.#runner.note('step', at, { state: all.state, key: all.key, error: all.error, inputs: pending?.inputs });
        this.#onStep(all);
      };
      try {
        if (inGroup && place.before) await settled(leading(place.nodes).map(n => this.#job(n, place.before!)));
        if (inGroup && this.#holds(place.prefix)) throw new Blocked('chờ giữa hai cảnh');
        await Promise.allSettled((node.after ?? []).map(first => this.#all(first)));
        const input = Object.fromEntries(await Promise.all(Object.entries(node.in).map(async ([port, wire]) => [port, await this.#value(wire, place)] as const)));
        const judged = hashOf(input);
        this.#inputs.set(at, judged);
        // Within one automatic repair loop, reuse the exact review (including its original
        // revision key). A user's own request clears these tries and starts a new loop.
        const repeated = block.kind === 'agent' && block.keeps && block.faults
          ? this.#tries.get(at)?.find(t => t.judged === judged && this.#inputs.get(t.target) === t.input) : undefined;
        const note = repeated ? repeated.before : this.#redo.get(at), made = this.#madeOf(at, block, input);
        const result = await this.#runner.run(block, input, note ?? made?.redo, started => ((key = started), tell({ state: 'running' })));
        made?.done(note, result.draft);
        key = result.key;
        this.#ended.set(at, result);
        // What this flow has nobody for goes on to the user, who reads it in the outputs.
        const back = block.kind === 'agent' && node.sendBack ? (block.sendBack?.(input, result.outputs) ?? []).filter(b => node.sendBack![b.to] !== undefined) : [];
        // Nobody may argue for ever: after `max` rounds the best try goes on as it is, and the user sees what is wrong with it.
        const again = !repeated && back.length > 0 && (this.#rounds.get(at) ?? 0) < node.max!;
        if (block.kind === 'agent' && block.faults && this.#wasBetter(at, node, place, block.faults(input, result.outputs), again)) throw new Blocked('lấy lại bản ít lỗi hơn');
        if (again) {
          for (const { to, notes } of back) await this.#return(at, node, place, to, notes, false);
          throw new Blocked('đã trả lại');
        }
        tell({ state: 'done', outputs: result.outputs }, result.pending);
        return result;
      } catch (error) {
        if (error instanceof Blocked) tell({ state: 'blocked' });
        else if (error instanceof Waiting) tell({ state: 'waiting' }, error.pending);
        else {
          try {
            if (!(error instanceof SentBack)) throw error;
            const byUser = block.kind === 'human';
            if (!byUser && (this.#rounds.get(at) ?? 0) >= (node.max ?? 0)) throw Error(`đã trả lại ${node.max ?? 0} lần mà vẫn chưa được. ${error.message}`);
            await this.#return(at, node, place, error.to, error.notes, byUser);
            tell({ state: 'blocked' });
          } catch (failure) {
            tell({ state: 'failed', error: (failure as Error).message }, error instanceof SentBack ? error.pending : undefined);
          }
        }
        throw new Blocked(at);
      }
    });
  }

  #holds(place: string): boolean {
    return this.#held.get(place) ?? this.#held.set(place, this.#options.hold?.() ?? false).get(place)!;
  }

  /**
   * Work on a bench is dear, so when only something it is made of has changed since an earlier run, it goes on from what was
   * made then. Which draft it went on from is kept too, or the same question would find no answer the next time.
   */
  #madeOf(at: string, block: Block<any, any>, input: Record<string, unknown>): { redo: Redo | undefined; done(note: Redo | undefined, draft: unknown): void } | undefined {
    const { memory } = this.#options;
    if (!memory || block.kind !== 'agent' || !block.bench) return undefined;
    const begins = (block.startsFrom ?? []) as readonly string[], sign = `${at} ${hashOf(Object.fromEntries(Object.entries(input).filter(([port]) => !begins.includes(port))))}`, last = `${at} cuối`;
    const known = memory.recall(sign) as { redo: Redo | null } | undefined, before = known ? undefined : memory.recall(last), redo = known ? (known.redo ?? undefined) : before && { notes: [], draft: before.draft };
    return {
      redo,
      done(note, draft) {
        if (!note) memory.remember(sign, { redo: redo ?? null });
        if (draft !== undefined) memory.remember(last, { draft });
      },
    };
  }

  /**
   * Remembers this try for later or, when there is no later, tells whether an earlier one had less wrong with it, and
   * puts that one back. It is only looked for where one node next to the judge does the work: more of them would not
   * fit together again. A try made of other things, such as another cast, is another piece of work.
   */
  #wasBetter(at: string, node: Node, place: Place, faults: number, again: boolean): boolean {
    const beside = [...new Set(Object.values(node.sendBack ?? {}))].filter(name => name in place.nodes && place.nodes[name]!.each === undefined);
    if (beside.length !== 1) return false;
    const target = place === this.#top ? beside[0]! : `${place.prefix}/${beside[0]}`, input = this.#inputs.get(target);
    if (input === undefined) return false;
    const before = this.#tries.get(at) ?? [];
    if (again) return this.#tries.set(at, [...before, { faults, target, judged: this.#inputs.get(at)!, redo: this.#redo.get(target), before: this.#redo.get(at), input }]), false;
    const best = before.filter(t => t.input === input).sort((a, b) => a.faults - b.faults)[0];
    if (!best || best.faults >= faults) return false;
    this.back.set(target, best.redo);
    this.back.set(at, best.before);
    return true;
  }

  /** Notes down which job has to be done over. The next pass does it. */
  async #return(from: string, node: Node, place: Place, to: string, notes: Feedback[], byUser: boolean): Promise<void> {
    const name = node.sendBack?.[to];
    if (name === undefined) throw Error(`flow không ghi trả "${to}" về node nào`);
    const inside = name in place.nodes && place !== this.#top, many = !inside && this.#top.nodes[name]!.each !== undefined;
    const targets = new Map<string, Feedback[]>();
    for (const note of notes) {
      const at = inside ? `${place.prefix}/${name}` : many ? `${name}/${note.about}` : name;
      targets.set(at, [...(targets.get(at) ?? []), note]);
    }
    for (const [target, notes] of targets) {
      const job = await this.#jobs.get(target);
      if (!job) throw Error(`góp ý phải ghi rõ là cho phần nào của "${name}"; không có "${notes[0]!.about}"`);
      this.#runner.note('back', target, { from, key: job.key, notes });
      const waiting = this.returns.find(r => r.target === target), note: Redo = { notes: [...(waiting?.note.notes ?? []), ...notes], draft: job.draft }, last = this.#redo.get(target);
      if (last && canonical(last) === canonical(note)) throw Error(`${target} đã làm lại theo góp ý mà kết quả vẫn y như cũ. Hãy góp ý cách khác`);
      if (waiting) waiting.note = note;
      else this.returns.push({ from, target, note, byUser });
    }
    this.#remember(place, name);
  }

  /**
   * Beside the one that sends back: a judge hears next time what it found this time, and whoever staged what is now made
   * of something else goes on from that staging.
   */
  #remember(place: Place, target: string): void {
    const inside = Object.keys(place.nodes).filter(name => !isGroup(place.nodes[name]!) && place.nodes[name]!.each === undefined) as string[];
    const returned = new Set(inside.flatMap(name => Object.values((place.nodes[name] as Node).sendBack ?? {})));
    for (const name of inside) {
      const at = place === this.#top ? name : `${place.prefix}/${name}`, job = this.#ended.get(at), block = this.#blocks.get(place === this.#top ? name : `${place.prefix.split('/')[0]}.${name}`)!;
      if (!job || block.kind !== 'agent') continue;
      if (block.keeps) this.again.set(at, { notes: [], draft: block.keeps(job.outputs) });
      else if (place !== this.#top && returned.has(name) && !(target in place.nodes) && job.draft !== undefined) this.again.set(at, { notes: [], draft: job.draft });
    }
  }

  async #value(wire: string, place: Place): Promise<unknown> {
    const { head, pick, path, start } = parse(wire), [next, ...rest] = path as [string, ...string[]];
    if (head === '$run') return this.#given[next];
    if (head === '$each') return reach(place.item, path);
    if (head === '$prev') return place.before ? reach((await this.#job(next, place.before)).outputs, rest) : start ? this.#given[start] : null;
    if (head in place.nodes && place !== this.#top) return reach((await this.#job(head, place)).outputs, path);
    if (!pick) return reach((await this.#job(head, this.#top)).outputs, path);
    const node = this.#top.nodes[head]!, places = await this.#placesOf(head);
    const one = async (there: Place) => (isGroup(node) ? reach((await this.#job(next, there)).outputs, rest) : reach((await this.#job(head, there)).outputs, path));
    if (pick === '[*]') return settled(places.map(one));
    const mine = places.find(p => p.item!.id === place.item!.id);
    if (!mine) throw Error(`"${wire}": không có phần "${place.item!.id}"`);
    return one(mine);
  }
}

/** What the next scene waits for: that which it goes on from, and whoever may still send that back by themselves. A group that goes on from nothing waits for all. */
function leading(nodes: Place['nodes']): string[] {
  const all = Object.entries(nodes) as [string, Node][], from = new Set(all.flatMap(([, n]) => Object.values(n.in).map(parse).filter(w => w.head === '$prev').map(w => w.path[0]!)));
  // Only an agent has a limit to how often it sends back. A user may speak up at any time, and nobody waits for that.
  return from.size ? all.filter(([name, n]) => from.has(name) || (n.max !== undefined && Object.values(n.sendBack ?? {}).some(to => from.has(to)))).map(([name]) => name) : all.map(([name]) => name);
}

const reach = (from: unknown, path: string[]): unknown => path.reduce((at, name) => (at as Record<string, unknown> | null | undefined)?.[name], from);

/** Waits for all of them, also when one has failed: the others may be costly work that must not be left behind. */
async function settled<T>(jobs: Promise<T>[]): Promise<T[]> {
  const ends = await Promise.allSettled(jobs), failed = ends.find(e => e.status === 'rejected');
  if (failed) throw failed.reason;
  return ends.map(e => (e as PromiseFulfilledResult<T>).value);
}

function remember<T>(known: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  const found = known.get(key);
  if (found) return found;
  const made = make();
  // Whoever needs it hears of the failure; one that nobody waits for must not end the program.
  made.catch(() => {});
  known.set(key, made);
  return made;
}
