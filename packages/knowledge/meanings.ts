import { DatabaseSync } from 'node:sqlite';
import type { Embedder } from '#core';

const SAVE_EVERY = 256;

/** Finds texts by what they mean, whatever the language (BLUEPRINT 11). The vector of a text is worked out once and kept on disk. */
export class Meanings {
  readonly id: string;
  #embedder: Embedder;
  #db: DatabaseSync;
  #known = new Map<string, Float32Array>();
  #learning: Promise<unknown> = Promise.resolve();

  constructor(embedder: Embedder, cachePath: string) {
    this.id = embedder.id;
    this.#embedder = embedder;
    this.#db = new DatabaseSync(cachePath);
    this.#db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS vectors(model TEXT, text TEXT, vector BLOB NOT NULL, PRIMARY KEY(model, text)) WITHOUT ROWID`);
    for (const { text, vector } of this.#db.prepare('SELECT text, vector FROM vectors WHERE model = ?').all(this.id)) {
      this.#known.set(String(text), new Float32Array(new Uint8Array(vector as Uint8Array).buffer));
    }
  }

  get size(): number { return this.#known.size; }

  has(key: string): boolean {
    return this.#known.has(key);
  }

  async prepare(texts: readonly string[]): Promise<void> {
    // Two searches at once must not work out the same library twice.
    const learnt = this.#learning.then(() => this.#learn(texts));
    this.#learning = learnt.catch(() => {});
    await learnt;
  }

  /** How near every text comes to each question, 1 being the same. One row per question. */
  async near(questions: readonly string[], texts: readonly string[]): Promise<Float32Array[]> {
    await this.prepare(texts);
    const told = texts.map(t => this.#known.get(t)!);
    return (await this.#embedder.vectors(questions, 'asked')).map(asked => Float32Array.from(told, t => dot(asked, t)));
  }

  async #learn(texts: readonly string[]): Promise<void> {
    // Texts of one length go together, so that little is worked out for nothing.
    const fresh = [...new Set(texts)].filter(t => !this.#known.has(t)).sort((a, b) => a.length - b.length);
    const save = this.#db.prepare('INSERT OR REPLACE INTO vectors(model, text, vector) VALUES(?, ?, ?)');
    for (let i = 0; i < fresh.length; i += SAVE_EVERY) {
      const part = fresh.slice(i, i + SAVE_EVERY), vectors = await this.#embedder.vectors(part, 'told');
      this.#db.exec('BEGIN');
      for (const [n, text] of part.entries()) save.run(this.id, text, new Uint8Array(vectors[n]!.buffer));
      this.#db.exec('COMMIT');
      for (const [n, text] of part.entries()) this.#known.set(text, vectors[n]!);
    }
  }

  close(): void {
    this.#db.close();
  }
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}
