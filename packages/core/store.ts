import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canonical, hashOf } from './hash.ts';

export interface Artifact {
  id: string;
  type: string;
  data: unknown;
}

export interface JobRecord {
  key: string;
  block: string;
  run: string;
  inputs: Record<string, string>;
  outputs: Record<string, string>;
  /** What a thinker handed in, for an agent block. Work that is sent back goes on from it. */
  draft?: unknown;
}

/**
 * Results and the event log. An artifact is immutable and named by the hash of its type and content;
 * a job says which block turned which artifacts into which. Only the runner writes here.
 */
export class Store {
  #db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS artifacts(id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS jobs(key TEXT PRIMARY KEY, block TEXT NOT NULL, run TEXT NOT NULL,
        inputs TEXT NOT NULL, outputs TEXT NOT NULL, finished TEXT NOT NULL) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS jobs_block ON jobs(block);
      CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, at TEXT NOT NULL, run TEXT NOT NULL,
        kind TEXT NOT NULL, block TEXT NOT NULL, data TEXT NOT NULL);
    `);
    const columns = this.#db.prepare('PRAGMA table_info(jobs)').all().map(c => c.name);
    if (!columns.includes('draft')) this.#db.exec('ALTER TABLE jobs ADD COLUMN draft TEXT');
  }

  close(): void {
    this.#db.close();
  }

  putArtifact(type: string, data: unknown): string {
    const id = hashOf({ type, data });
    this.#db.prepare('INSERT OR IGNORE INTO artifacts(id, type, data) VALUES(?, ?, ?)').run(id, type, canonical(data));
    return id;
  }

  getArtifact(id: string): Artifact | undefined {
    const row = this.#db.prepare('SELECT type, data FROM artifacts WHERE id = ?').get(id);
    return row && { id, type: String(row.type), data: JSON.parse(String(row.data)) };
  }

  /** Records a finished job and its results together: a crash leaves either all of it or none. */
  finishJob(job: Omit<JobRecord, 'outputs'>, outputs: Record<string, { type: string; data: unknown }>): JobRecord {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const ids = Object.fromEntries(Object.entries(outputs).map(([port, o]) => [port, this.putArtifact(o.type, o.data)]));
      this.#db
        .prepare('INSERT OR REPLACE INTO jobs(key, block, run, inputs, outputs, finished, draft) VALUES(?, ?, ?, ?, ?, ?, ?)')
        .run(job.key, job.block, job.run, canonical(job.inputs), canonical(ids), new Date().toISOString(), job.draft === undefined ? null : canonical(job.draft));
      this.#db.exec('COMMIT');
      return { ...job, outputs: ids };
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  findJob(key: string): JobRecord | undefined {
    const row = this.#db.prepare('SELECT * FROM jobs WHERE key = ?').get(key);
    return row && {
      key,
      block: String(row.block),
      run: String(row.run),
      inputs: JSON.parse(String(row.inputs)),
      outputs: JSON.parse(String(row.outputs)),
      ...(row.draft !== null && { draft: JSON.parse(String(row.draft)) }),
    };
  }

  log(run: string, kind: 'done' | 'reused' | 'failed' | 'asked', block: string, data: unknown): void {
    this.#db
      .prepare('INSERT INTO events(at, run, kind, block, data) VALUES(?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), run, kind, block, canonical(data));
  }

  events(run: string): { kind: string; block: string; data: any }[] {
    return this.#db
      .prepare('SELECT kind, block, data FROM events WHERE run = ? ORDER BY seq')
      .all(run)
      .map(e => ({ kind: String(e.kind), block: String(e.block), data: JSON.parse(String(e.data)) }));
  }
}
