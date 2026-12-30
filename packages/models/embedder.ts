import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { Worker, type Embedder } from '#core';

/** A multilingual model that runs on this machine and costs nothing. */
export interface EmbedderConfig {
  model: string;
  /** How the model tells a text by its tokens. */
  pooling: 'mean' | 'cls';
  /** What the model wants written before a question, and before a text that may answer it. */
  asked: string;
  told: string;
  files: Record<string, { url: string; sha256: string }>;
}

const AT_ONCE = 32;

export class LocalEmbedder implements Embedder {
  readonly id: string;
  #config: EmbedderConfig;
  #folder: string;
  #worker: Worker;
  /** The worker does one thing at a time. */
  #last: Promise<unknown> = Promise.resolve();
  #count = 0;

  /** `models` is the folder that holds one folder per model. */
  constructor(config: EmbedderConfig, models: string, python = 'python', timeoutMs = 120_000) {
    this.id = `${config.model}/${config.pooling}`;
    this.#config = config;
    this.#folder = join(models, config.model);
    this.#worker = new Worker(python, [fileURLToPath(new URL('./embed.py', import.meta.url)), this.#folder, config.pooling], timeoutMs);
  }

  async vectors(texts: readonly string[], as: 'asked' | 'told'): Promise<Float32Array[]> {
    const lacking = Object.keys(this.#config.files).filter(f => !existsSync(join(this.#folder, f)));
    if (lacking.length) throw Error(`Chưa có ${lacking.join(', ')} của ${this.#config.model} nên không tìm được theo nghĩa. Tải bằng: npm run library -- model`);
    const found: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += AT_ONCE) {
      const job = { id: `embed-${++this.#count}`, texts: texts.slice(i, i + AT_ONCE).map(t => this.#config[as] + t) };
      const asking = this.#last.then(() => this.#worker.ask(job));
      this.#last = asking.catch(() => {});
      const { error, size, vectors } = await asking;
      if (error) throw Error(`${this.#config.model} không đọc được ${job.texts.length} cụm: ${error}`);
      const bytes = Buffer.from(vectors, 'base64'), all = new Float32Array(new Uint8Array(bytes).buffer);
      found.push(...job.texts.map((_, n) => all.slice(n * size, (n + 1) * size)));
    }
    return found;
  }

  close(): void {
    this.#worker.close();
  }
}

/** Downloads what is missing. A file gets its real name only once its hash is the expected one. */
export async function fetchEmbedder(config: Pick<EmbedderConfig, 'model' | 'files'>, models: string, say: (line: string) => void): Promise<void> {
  const folder = join(models, config.model);
  mkdirSync(folder, { recursive: true });
  for (const [name, { url, sha256 }] of Object.entries(config.files)) {
    const path = join(folder, name);
    if (existsSync(path)) {
      say(`${name}: đã có`);
      continue;
    }
    const answer = await fetch(url), hash = createHash('sha256');
    if (!answer.ok || !answer.body) throw Error(`Không tải được ${url}: mã ${answer.status}`);
    const count = new Transform({ transform: (chunk, _, done) => (hash.update(chunk), done(null, chunk)) });
    await pipeline(Readable.fromWeb(answer.body as ReadableStream), count, createWriteStream(`${path}.part`));
    const got = hash.digest('hex');
    if (got !== sha256) throw Error(`${name} tải về không phải bản đã chọn: cần ${sha256}, nhận ${got}`);
    renameSync(`${path}.part`, path);
    say(`${name}: đã tải`);
  }
}
