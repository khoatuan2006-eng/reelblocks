import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Feedback } from './agent.ts';
import type { Decision } from './gate.ts';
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
  /** An agent found that it cannot be done with what it was given. There are no outputs then. */
  sentBack?: { to: string; notes: Feedback[] };
}

export type EventKind = 'film' | 'step' | 'back' | 'started' | 'taken' | 'used' | 'done' | 'reused' | 'failed' | 'asked' | 'waiting' | 'decided' | 'sent back';

/** A line of the log. `block` names a node for `step` and `back`, and a flow for `film`. */
export interface Event {
  seq: number;
  at: string;
  run: string;
  kind: EventKind;
  block: string;
  data: any;
}

/** The same `id` is the same film started again. */
export interface Film {
  id: string;
  title: string;
}

/** What one film keeps between runs. Unlike a result it may change. */
export interface Memory {
  recall(name: string): any;
  remember(name: string, data: unknown): void;
}

const eventOf = (row: Record<string, unknown>): Event => ({ seq: Number(row.seq), at: String(row.at), run: String(row.run), kind: String(row.kind) as EventKind, block: String(row.block), data: JSON.parse(String(row.data)) });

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
      CREATE INDEX IF NOT EXISTS artifacts_subject ON artifacts(type, json_extract(data, '$.id'));
      CREATE TABLE IF NOT EXISTS approvals(key TEXT PRIMARY KEY, block TEXT NOT NULL, at TEXT NOT NULL, decision TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS films(film TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(film, name)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, at TEXT NOT NULL, run TEXT NOT NULL,
        kind TEXT NOT NULL, block TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS events_run ON events(run);
      CREATE INDEX IF NOT EXISTS events_key ON events(json_extract(data, '$.key'));
      CREATE INDEX IF NOT EXISTS events_film ON events(at) WHERE kind = 'film';
    `);
    const columns = this.#db.prepare('PRAGMA table_info(jobs)').all().map(c => c.name);
    for (const later of ['draft', 'sent_back']) if (!columns.includes(later)) this.#db.exec(`ALTER TABLE jobs ADD COLUMN ${later} TEXT`);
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
        .prepare('INSERT OR REPLACE INTO jobs(key, block, run, inputs, outputs, finished, draft, sent_back) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
        .run(job.key, job.block, job.run, canonical(job.inputs), canonical(ids), new Date().toISOString(), job.draft === undefined ? null : canonical(job.draft), job.sentBack ? canonical(job.sentBack) : null);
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
      ...(row.sent_back !== null && { sentBack: JSON.parse(String(row.sent_back)) }),
    };
  }

  /** Only `Runner.decide` calls this, on the user's word. */
  approve(key: string, block: string, decision: Decision): void {
    this.#db.prepare('INSERT OR REPLACE INTO approvals(key, block, at, decision) VALUES(?, ?, ?, ?)').run(key, block, new Date().toISOString(), canonical(decision));
  }

  decision(key: string): Decision | undefined {
    const row = this.#db.prepare('SELECT decision FROM approvals WHERE key = ?').get(key);
    return row && JSON.parse(String(row.decision));
  }

  /** What one film keeps between runs, by name. */
  memoryOf(film: string): Memory {
    const find = this.#db.prepare('SELECT data FROM films WHERE film = ? AND name = ?'), put = this.#db.prepare('INSERT OR REPLACE INTO films(film, name, data) VALUES(?, ?, ?)');
    return {
      recall: name => {
        const row = find.get(film, name);
        return row && JSON.parse(String(row.data));
      },
      remember: (name, data) => void put.run(film, name, canonical(data)),
    };
  }

  /** The newest artifact of a type about one thing, that is, with this `id` in its data. */
  about(type: string, id: string): unknown {
    const rows = this.#db.prepare(`SELECT id, data FROM artifacts WHERE type = ? AND json_extract(data, '$.id') = ?`).all(type, id);
    // Finding out which is newest reads every job, and nearly always there is only one.
    const made = this.#db.prepare('SELECT max(finished) AS at FROM jobs WHERE instr(outputs, ?)');
    const newest = rows.length < 2 ? rows[0] : rows.map(row => ({ row, at: String(made.get(row.id!)!.at) })).sort((a, b) => (a.at < b.at ? 1 : -1))[0]!.row;
    return newest && JSON.parse(String(newest.data));
  }

  /** Current inputs and outputs of a particular block version, joined by the artifact hash. */
  links(block: string, input: string, output: string): { from: string; to: string; value: unknown }[] {
    return this.#db.prepare(`SELECT json_extract(j.inputs, '$.' || ?) AS source, a.id, a.data
      FROM jobs j JOIN artifacts a ON a.id = json_extract(j.outputs, '$.' || ?) WHERE j.block = ? ORDER BY j.finished`)
      .all(input, output, block).map(r => ({ from: String(r.source), to: String(r.id), value: JSON.parse(String(r.data)) }));
  }

  /** What every finished job of a block gave at one port, oldest first. */
  results(block: string, port: string): unknown[] {
    return this.#db
      .prepare(`SELECT a.data FROM jobs j JOIN artifacts a ON a.id = json_extract(j.outputs, '$.' || ?) WHERE j.block GLOB ? ORDER BY j.finished`)
      .all(port, `${block}@*`)
      .map(r => JSON.parse(String(r.data)));
  }

  /** Ids of what one block was given at `input`, where that which came out at `output` went on into another block. */
  wentOn(from: { block: string; input: string; output: string }, to: { block: string; input: string }): Set<string> {
    const rows = this.#db
      .prepare(`SELECT json_extract(inputs, '$.' || ?) AS id FROM jobs WHERE block GLOB ? AND json_extract(outputs, '$.' || ?) IN (SELECT json_extract(inputs, '$.' || ?) FROM jobs WHERE block GLOB ?)`)
      .all(from.input, `${from.block}@*`, from.output, to.input, `${to.block}@*`);
    return new Set(rows.map(r => String(r.id)));
  }

  /** Changes whenever a job of the block finishes. */
  stateOf(block: string): string {
    return JSON.stringify(this.#db.prepare('SELECT count(*) AS n, max(finished) AS last FROM jobs WHERE block GLOB ?').get(`${block}@*`));
  }

  log(run: string, kind: EventKind, block: string, data: unknown): void {
    this.#db
      .prepare('INSERT INTO events(at, run, kind, block, data) VALUES(?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), run, kind, block, canonical(data));
  }

  /** What a run wrote down, all of it or only some kinds. */
  events(run: string, kinds?: EventKind[]): Event[] {
    const only = kinds ? JSON.stringify(kinds) : null;
    return this.#db.prepare('SELECT * FROM events WHERE run = ? AND (? IS NULL OR kind IN (SELECT value FROM json_each(?))) ORDER BY seq').all(run, only, only).map(eventOf);
  }

  /** What was written down about one job, by whichever run. */
  eventsOf(key: string, after = 0): Event[] {
    return this.#db.prepare(`SELECT * FROM events WHERE json_extract(data, '$.key') = ? AND seq > ? ORDER BY seq`).all(key, after).map(eventOf);
  }

  /** Every start of a film, oldest first. */
  films(): (Event & { data: Film })[] {
    return this.#db.prepare(`SELECT * FROM events WHERE kind = 'film' ORDER BY at, seq`).all().map(eventOf);
  }
}
