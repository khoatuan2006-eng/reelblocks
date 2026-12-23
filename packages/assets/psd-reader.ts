import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { Tool } from '#core';
import type { LibraryFile } from '#contracts';
import type { Library } from './library.ts';

export interface PsdLayer {
  path: string;
  name: string;
  kind: string;
  box: [number, number, number, number];
  visible: boolean;
  opaque?: number;
  flat?: boolean;
  ink?: [number, number, number, number];
  unreadable?: string;
}

export type PsdTree = { canvas: [number, number]; truncated: boolean; layers: PsdLayer[] } | { error: string };

/** Bump when psd_reader.py answers differently: every file is then read again. */
const READER_VERSION = 1;
const SCRIPT = fileURLToPath(new URL('./psd_reader.py', import.meta.url));

/** One Python process that reads one PSD at a time. Starts on first use and again after a crash. */
export class PsdReader {
  #python: string;
  #timeoutMs: number;
  #process: ChildProcessWithoutNullStreams | undefined;
  #answer: ((line: string) => void) | undefined;
  #fail: ((error: Error) => void) | undefined;

  constructor(python = 'python', timeoutMs = 120_000) {
    this.#python = python;
    this.#timeoutMs = timeoutMs;
  }

  async read(id: string, path: string): Promise<PsdTree> {
    const child = (this.#process ??= this.#start());
    const line = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(Error(`Đọc ${id} quá ${this.#timeoutMs / 1000} giây`));
      }, this.#timeoutMs);
      this.#answer = l => (clearTimeout(timer), resolve(l));
      this.#fail = e => (clearTimeout(timer), reject(e));
      child.stdin.write(JSON.stringify({ id, path }) + '\n');
    });
    const { id: answered, ...tree } = JSON.parse(line);
    if (answered !== id) throw Error(`Bộ đọc PSD trả lời nhầm file: hỏi ${id}, nhận ${answered}`);
    return tree;
  }

  close(): void {
    this.#process?.stdin.end();
    this.#process = undefined;
  }

  #start(): ChildProcessWithoutNullStreams {
    const child = spawn(this.#python, ['-I', SCRIPT], { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', d => (stderr = (stderr + d).slice(-500)));
    child.stdin.on('error', () => {}); // the exit handler reports it
    createInterface({ input: child.stdout }).on('line', l => this.#answer?.(l));
    const gone = (why: string) => {
      if (this.#process === child) this.#process = undefined;
      this.#fail?.(Error(`Bộ đọc PSD dừng: ${why}`));
    };
    child.on('error', e => gone(e.message));
    child.on('exit', code => gone(stderr.trim() || `mã thoát ${code}`));
    return child;
  }
}

/**
 * Tool `psd.read`: the layer tree of one library file.
 * Trees are kept on disk, so changing how asset.index classifies does not mean reading 64 GB again.
 */
export function psdReadTool(options: { library: Library; cachePath: string; python?: string; workers: number }): Tool & { close(): void } {
  const { library, cachePath, workers } = options;
  if (cachePath !== ':memory:') mkdirSync(dirname(cachePath), { recursive: true });
  const db = new DatabaseSync(cachePath);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS trees(id TEXT PRIMARY KEY, stamp TEXT NOT NULL, tree TEXT NOT NULL) WITHOUT ROWID`);
  const find = db.prepare('SELECT tree FROM trees WHERE id = ? AND stamp = ?');
  const save = db.prepare('INSERT OR REPLACE INTO trees(id, stamp, tree) VALUES(?, ?, ?)');
  const all = Array.from({ length: workers }, () => new PsdReader(options.python));
  const idle = [...all];
  return {
    name: 'psd.read',
    version: READER_VERSION,
    needs: 'psd',
    async call(file: LibraryFile): Promise<PsdTree> {
      const stamp = `${READER_VERSION}:${file.bytes}:${file.modified}`;
      const kept = find.get(file.id, stamp);
      if (kept) return JSON.parse(String(kept.tree));
      const reader = idle.pop();
      if (!reader) throw Error('Hết bộ đọc PSD: "psd" trong limits.json phải bằng số bộ đọc');
      try {
        const tree = await reader.read(file.id, library.pathOf(file.id));
        save.run(file.id, stamp, JSON.stringify(tree));
        return tree;
      } finally {
        idle.push(reader);
      }
    },
    close() {
      for (const reader of all) reader.close();
      db.close();
    },
  };
}
