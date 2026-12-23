import { randomUUID } from 'node:crypto';
import type { Block, BlockContext, Tool } from './block.ts';
import type { Ports, Values } from './contract.ts';
import { hashOf } from './hash.ts';
import { Limiter } from './limiter.ts';
import type { Store } from './store.ts';

export interface JobResult<O extends Ports> {
  outputs: Values<O>;
  reused: boolean;
}

export type EachResult<O extends Ports> = ({ ok: true } & JobResult<O>) | { ok: false; error: string };

/** Runs blocks: checks both ends, reuses finished work, hands out only declared tools, writes the log. */
export class Runner {
  readonly runId = randomUUID();
  #store: Store;
  #tools: Map<string, Tool>;
  #limiters: Map<string, Limiter>;

  constructor(options: { store: Store; tools: Tool[]; limits: Record<string, number> }) {
    this.#store = options.store;
    this.#tools = new Map(options.tools.map(t => [t.name, t]));
    this.#limiters = new Map(Object.entries(options.limits).map(([name, n]) => [name, new Limiter(n)]));
    for (const t of options.tools) {
      if (t.needs && !this.#limiters.has(t.needs)) throw Error(`Công cụ ${t.name} cần "${t.needs}" nhưng limits.json chưa khai`);
    }
  }

  async run<I extends Ports, O extends Ports>(block: Block<I, O>, input: Values<I>): Promise<JobResult<O>> {
    const name = `${block.id}@${block.version}`, started = Date.now();
    try {
      const tools = block.tools.map(t => this.#toolOf(name, t));
      const given = parsePorts(name, 'đầu vào', block.input, input);
      const inputs = Object.fromEntries(
        Object.entries(block.input).map(([port, c]) => [port, this.#store.putArtifact(c.type, given[port])]),
      );
      const key = hashOf({ block: name, inputs, tools: tools.map(t => `${t.name}@${t.version}`) });

      const before = this.#store.findJob(key);
      if (before) {
        this.#store.log(this.runId, 'reused', name, { key });
        // Refuses a result saved before its contract or block changed shape without a new version number.
        return { outputs: parsePorts(name, 'kết quả đã lưu', block.output, this.#load(before.outputs)) as Values<O>, reused: true };
      }

      const result = await block.run(given as Values<I>, this.#contextFor(name, tools));
      const outputs = parsePorts(name, 'đầu ra', block.output, result) as Values<O>;
      const problems = block.check?.(given as Values<I>, outputs) ?? [];
      if (problems.length) throw Error(`${name} bị từ chối: ${problems.join('; ')}`);

      this.#store.finishJob(
        { key, block: name, run: this.runId, inputs },
        Object.fromEntries(Object.entries(block.output).map(([port, c]) => [port, { type: c.type, data: outputs[port] }])),
      );
      this.#store.log(this.runId, 'done', name, { key, ms: Date.now() - started });
      return { outputs, reused: false };
    } catch (error) {
      this.#store.log(this.runId, 'failed', name, { error: messageOf(error), ms: Date.now() - started });
      throw error;
    }
  }

  /** One job per item, results in the order given. A failed item does not stop the others. */
  async runEach<I extends Ports, O extends Ports>(
    block: Block<I, O>,
    items: Values<I>[],
    options: { parallel?: number; onDone?: (done: number, total: number) => void } = {},
  ): Promise<EachResult<O>[]> {
    const lanes = new Limiter(options.parallel ?? 8);
    let done = 0;
    return Promise.all(
      items.map(item =>
        lanes.run(async (): Promise<EachResult<O>> => {
          try {
            return { ok: true, ...(await this.run(block, item)) };
          } catch (error) {
            return { ok: false, error: messageOf(error) };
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
        return tool.needs ? this.#limiters.get(tool.needs)!.run(call) : call();
      },
    };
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
      if (!parsed.success) {
        const why = parsed.error.issues.slice(0, 3).map(i => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ');
        throw Error(`${block}: ${side} "${port}" không đúng kiểu ${c.type}: ${why}`);
      }
      return [port, parsed.data];
    }),
  );
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
