import { randomUUID } from 'node:crypto';
import { AgentJob, type Feedback, type Redo, type Thinker } from './agent.ts';
import type { AgentBlock, Block, BlockContext, HumanBlock, Tool } from './block.ts';
import { problemsOf, type Ports, type Values } from './contract.ts';
import { SentBack, Waiting, type Pending } from './gate.ts';
import { hashOf } from './hash.ts';
import { Limiter, limitersOf, type Limiters } from './limiter.ts';
import type { EventKind, Store } from './store.ts';

export interface JobResult<O extends Ports> {
  key: string;
  outputs: Values<O>;
  reused: boolean;
  /** What the thinker handed in, for an agent block. */
  draft?: unknown;
  /** The gate that let it through. */
  pending?: Pending;
}

export type EachResult<O extends Ports> = ({ ok: true } & JobResult<O>) | { ok: false; error: string; thrown: unknown };

/** Runs blocks: checks both ends, reuses finished work, hands out only declared tools, writes the log. */
export class Runner {
  readonly runId = randomUUID();
  #store: Store;
  #tools: Map<string, Tool>;
  #limiters: Limiters;
  #thinkerFor?: (block: AgentBlock) => Thinker;
  /** Work under way, so that two askers of the same thing wait for one answer instead of paying for two. */
  #running = new Map<string, Promise<JobResult<any>>>();
  /** Every gate this runner came to, decided or not: the user may change their mind. */
  #gates = new Map<string, { block: HumanBlock<any, any>; pending: Pending; passed?: boolean }>();

  /** `limits` as counters are shared with whoever else holds them: the machine has them once, however many runners there are. */
  constructor(options: { store: Store; tools: Tool[]; limits: Record<string, number> | Limiters; thinkerFor?: (block: AgentBlock) => Thinker }) {
    this.#store = options.store;
    this.#thinkerFor = options.thinkerFor;
    this.#tools = new Map(options.tools.map(t => [t.name, t]));
    this.#limiters = options.limits instanceof Map ? options.limits : limitersOf(options.limits);
    for (const t of options.tools) {
      if (t.needs && !this.#limiters.has(t.needs)) throw Error(`Công cụ ${t.name} cần "${t.needs}" nhưng limits.json chưa khai`);
    }
  }

  /** `redo` sends finished work of an agent block back with remarks. `onStart` hears of it when there is work to do, so not for finished work. */
  async run<I extends Ports, O extends Ports>(block: Block<I, O>, input: Values<I>, redo?: Redo, onStart: (key: string) => void = () => {}): Promise<JobResult<O>> {
    const name = `${block.id}@${block.version}`, started = Date.now();
    try {
      const tools = block.tools.map(t => this.#toolOf(name, t));
      const given = parsePorts(name, 'đầu vào', block.input, input) as Values<I>;
      const inputs = Object.fromEntries(
        Object.entries(block.input).map(([port, c]) => [port, this.#store.putArtifact(c.type, given[port])]),
      );
      const plain = block.kind === 'agent' && !redo ? block.skip?.(given) : undefined;
      const thinker = block.kind === 'agent' && !plain ? this.#thinker(block) : undefined;
      if (redo && !thinker) throw Error(`${name} không phải block agent nên không nhận góp ý`);
      const begins: readonly string[] = (block.kind === 'agent' && block.startsFrom) || [];
      const key = hashOf({
        block: name,
        inputs: Object.fromEntries(Object.entries(inputs).filter(([port]) => !begins.includes(port))),
        tools: tools.map(t => `${t.name}@${t.version}`),
        ...(block.kind === 'agent' && thinker && { thinker: thinker.id, role: block.role, redo }),
      });

      if (block.kind === 'human') return block.asks?.(given) === false ? this.#pass(block, key, name, given, inputs) : this.#gate(block, key, name, given, inputs);
      const before = this.#store.findJob(key);
      if (before) {
        this.#store.log(this.runId, 'reused', name, { key });
        if (before.sentBack) throw new SentBack(before.sentBack.to, before.sentBack.notes);
        // Refuses a result saved before its contract or block changed shape without a new version number.
        return { key, outputs: parsePorts(name, 'kết quả đã lưu', block.output, this.#load(before.outputs)) as Values<O>, reused: true, ...('draft' in before && { draft: before.draft }) };
      }
      onStart(key);
      const same = this.#running.get(key);
      if (same) return { ...(await same), reused: true };
      const work = this.#work(block, { key, name, inputs }, given, tools, thinker, redo, plain);
      this.#running.set(key, work);
      return await work.finally(() => this.#running.delete(key));
    } catch (error) {
      if (!(error instanceof Waiting || error instanceof SentBack)) this.#store.log(this.runId, 'failed', name, { error: messageOf(error), ms: Date.now() - started });
      throw error;
    }
  }

  /** Writes down where a film stands. That is only for looking at later, so it never stops the film. */
  note(kind: Extract<EventKind, 'film' | 'step' | 'back' | 'taken' | 'used'>, block: string, data: object): void {
    try {
      this.#store.log(this.runId, kind, block, data);
    } catch (error) {
      console.warn(`Không ghi được sổ (${kind}): ${messageOf(error)}`);
    }
  }

  /** Uses a tool outside any block, for a command or an exam. */
  tool<T>(name: string, input: unknown): Promise<T> {
    return this.#contextFor('Lệnh', [this.#toolOf('Lệnh', name)]).tool<T>(name, input);
  }

  /** Gates that need the user now. */
  get waiting(): Pending[] {
    return [...this.#gates.values()].filter(g => !g.passed && !this.#store.decision(g.pending.key)).map(g => g.pending);
  }

  /**
   * The user's word on a gate, which may replace an earlier one. Only the user's own session may call this: no block, tool, model or IDE
   * is ever handed the runner. Without `outputs` the item is approved as it is.
   */
  decide(key: string, said: { approve: Record<string, unknown> | null } | { sendBack: string; notes: Feedback[] }): void {
    const found = this.#gates.get(key);
    if (!found) throw Error('Không có gì đang chờ duyệt với mã này. Có thể nội dung vừa đổi, hãy tải lại');
    const { block, pending } = found, name = pending.block;
    if ('sendBack' in said) {
      if (!said.notes.length) throw Error('Trả lại thì phải ghi góp ý');
      this.#store.approve(key, name, { verdict: 'sent back', to: said.sendBack, notes: said.notes });
    } else {
      const outputs = parsePorts(name, 'bản duyệt', block.output, said.approve ?? shownOf(block, pending.given));
      const problems = block.check(pending.given, outputs);
      if (problems.length) throw Error(`Bản sửa chưa dùng được: ${problems.join('; ')}`);
      this.#store.approve(key, name, { verdict: 'approved', outputs: Object.fromEntries(Object.entries(block.output).map(([port, c]) => [port, this.#store.putArtifact((c as { type: string }).type, outputs[port])])) });
    }
    this.#store.log(this.runId, 'decided', name, { key, verdict: 'sendBack' in said ? 'sent back' : 'approved' });
  }

  /** Kept as work that was done, for whoever looks at the film later, and never as a decision. The user may still send it back. */
  #pass<I extends Ports, O extends Ports>(block: HumanBlock<I, O>, key: string, name: string, given: Values<I>, inputs: Record<string, string>): JobResult<O> {
    const decision = this.#store.decision(key), pending = { key, block: name, given, inputs };
    this.#gates.set(key, { block, pending, passed: true });
    if (decision?.verdict === 'sent back') throw new SentBack(decision.to, decision.notes, pending);
    const outputs = parsePorts(name, 'thứ đi qua cổng', block.output, shownOf(block, given)) as Values<O>, reused = this.#store.findJob(key) !== undefined;
    if (!reused) this.#store.finishJob({ key, block: name, run: this.runId, inputs }, Object.fromEntries(Object.entries(block.output).map(([port, c]) => [port, { type: c.type, data: outputs[port] }])));
    return { key, outputs, reused, pending };
  }

  #gate<I extends Ports, O extends Ports>(block: HumanBlock<I, O>, key: string, name: string, given: Values<I>, inputs: Record<string, string>): JobResult<O> {
    const decision = this.#store.decision(key), pending = { key, block: name, given, inputs };
    const known = this.#gates.has(key);
    this.#gates.set(key, { block, pending });
    if (decision?.verdict === 'approved') return { key, outputs: parsePorts(name, 'bản đã duyệt', block.output, this.#load(decision.outputs)) as Values<O>, reused: true, pending };
    if (decision) throw new SentBack(decision.to, decision.notes, pending);
    if (!known) this.#store.log(this.runId, 'waiting', name, { key });
    throw new Waiting(pending);
  }

  async #work<I extends Ports, O extends Ports>(
    block: Exclude<Block<I, O>, { kind: 'human' }>,
    { key, name, inputs }: { key: string; name: string; inputs: Record<string, string> },
    given: Values<I>,
    tools: Tool[],
    thinker?: Thinker,
    redo?: Redo,
    plain?: Values<O>,
  ): Promise<JobResult<O>> {
    const started = Date.now();
    const context = this.#contextFor(name, tools);
    let result: Values<O>, draft: unknown;
    this.#store.log(this.runId, 'started', name, { key, inputs, ...(thinker && { by: thinker.id }) });
    if (plain) result = plain;
    else if (block.kind === 'agent') {
      const job = new AgentJob(block, given, context, tools, redo, (kind, data) => this.note(kind, name, { key, ...data }));
      try {
        await thinker!.think(job, { hold: (resource, task) => this.#hold(resource, task), log: data => this.#store.log(this.runId, 'asked', name, { key, ...data }) });
      } catch (error) {
        if (error instanceof SentBack) {
          // Kept like a result, or the next run would pay for hearing the same again.
          const sentBack = { to: error.to, notes: error.notes };
          this.#store.finishJob({ key, block: name, run: this.runId, inputs, sentBack }, {});
          this.#store.log(this.runId, 'sent back', name, { key, ...sentBack });
        }
        throw error;
      }
      if (!job.done) throw Error(`${name}: ${thinker!.id} dừng mà chưa nộp bài`);
      draft = job.done.draft;
      result = 'finish' in job.done ? await job.done.finish() : job.done.outputs;
    } else result = await block.run(given, context);
    const outputs = parsePorts(name, 'đầu ra', block.output, result) as Values<O>;
    const problems = block.kind === 'code' ? (block.check?.(given, outputs) ?? []) : [];
    if (problems.length) throw Error(`${name} bị từ chối: ${problems.join('; ')}`);

    this.#store.finishJob(
      { key, block: name, run: this.runId, inputs, draft },
      Object.fromEntries(Object.entries(block.output).map(([port, c]) => [port, { type: c.type, data: outputs[port] }])),
    );
    this.#store.log(this.runId, 'done', name, { key, ms: Date.now() - started });
    return { key, outputs, reused: false, ...(draft !== undefined && { draft }) };
  }

  /** One job per item, results in the order given. A failed item does not stop the others. */
  async runEach<I extends Ports, O extends Ports>(
    block: Block<I, O>,
    items: Values<I>[],
    options: { parallel?: number; redo?: readonly (Redo | undefined)[]; onDone?: (done: number, total: number) => void } = {},
  ): Promise<EachResult<O>[]> {
    const lanes = new Limiter(options.parallel ?? 8);
    let done = 0;
    return Promise.all(
      items.map((item, i) =>
        lanes.run(async (): Promise<EachResult<O>> => {
          try {
            return { ok: true, ...(await this.run(block, item, options.redo?.[i])) };
          } catch (error) {
            return { ok: false, error: messageOf(error), thrown: error };
          } finally {
            options.onDone?.(++done, items.length);
          }
        }),
      ),
    );
  }

  #toolOf(block: string, name: string): Tool {
    const tool = this.#tools.get(name);
    if (!tool) throw Error(`${block} khai báo công cụ "${name}" nhưng không có công cụ này`);
    return tool;
  }

  #contextFor(block: string, tools: Tool[]): BlockContext {
    return {
      tool: async <T>(name: string, input: unknown): Promise<T> => {
        const tool = tools.find(t => t.name === name);
        if (!tool) throw Error(`${block} gọi công cụ chưa khai báo: ${name}`);
        const call = () => tool.call(input) as Promise<T>;
        return tool.needs ? this.#hold(tool.needs, call) : call();
      },
    };
  }

  #thinker(block: AgentBlock<any, any>): Thinker {
    if (!this.#thinkerFor) throw Error(`${block.id} cần model, nhưng lượt chạy này không có model nào`);
    const thinker = this.#thinkerFor(block);
    if (!block.executors.includes(thinker.executor)) throw Error(`${block.id} không cho ${thinker.id} làm`);
    return thinker;
  }

  #hold<T>(resource: string, task: () => Promise<T>): Promise<T> {
    const limiter = this.#limiters.get(resource);
    if (!limiter) throw Error(`limits.json chưa khai "${resource}"`);
    return limiter.run(task);
  }

  #load(ids: Record<string, string>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(ids).map(([port, id]) => {
        const artifact = this.#store.getArtifact(id);
        if (!artifact) throw Error(`Kho kết quả thiếu ${id}`);
        return [port, artifact.data];
      }),
    );
  }
}

function parsePorts(block: string, side: string, ports: Ports, values: Record<string, unknown>): Record<string, unknown> {
  const unknown = Object.keys(values).filter(k => !(k in ports));
  if (unknown.length) throw Error(`${block}: ${side} không khai báo: ${unknown.join(', ')}`);
  return Object.fromEntries(
    Object.entries(ports).map(([port, c]) => {
      const parsed = c.schema.safeParse(values[port]);
      if (!parsed.success) throw Error(`${block}: ${side} "${port}" không đúng kiểu ${c.type}: ${problemsOf(parsed.error)}`);
      return [port, parsed.data];
    }),
  );
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** What a gate lets through when nobody changes it: the ports it was given and hands on. */
const shownOf = (block: HumanBlock<any, any>, given: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.keys(block.output).map(port => [port, given[port]]));
