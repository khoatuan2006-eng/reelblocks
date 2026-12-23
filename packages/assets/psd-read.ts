import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Tool } from '#core';
import type { LibraryFile } from '#contracts';
import type { Library } from './library.ts';
import type { PsdWorkers } from './python.ts';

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

/** Bump when the worker reads differently: every file is then read again. */
const READER_VERSION = 1;

/**
 * Tool `psd.read`: the layer tree of one library file.
 * Trees are kept on disk, so changing how asset.index classifies does not mean reading 64 GB again.
 */
export function psdReadTool(options: { library: Library; workers: PsdWorkers; cachePath: string }): Tool & { close(): void } {
  const { library, workers, cachePath } = options;
  if (cachePath !== ':memory:') mkdirSync(dirname(cachePath), { recursive: true });
  const db = new DatabaseSync(cachePath);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS trees(id TEXT PRIMARY KEY, stamp TEXT NOT NULL, tree TEXT NOT NULL) WITHOUT ROWID`);
  const find = db.prepare('SELECT tree FROM trees WHERE id = ? AND stamp = ?');
  const save = db.prepare('INSERT OR REPLACE INTO trees(id, stamp, tree) VALUES(?, ?, ?)');
  return {
    name: 'psd.read',
    version: READER_VERSION,
    needs: 'psd',
    async call(file: LibraryFile): Promise<PsdTree> {
      const stamp = `${READER_VERSION}:${file.bytes}:${file.modified}`;
      const kept = find.get(file.id, stamp);
      if (kept) return JSON.parse(String(kept.tree));
      const tree = await workers.ask<PsdTree>({ do: 'read', id: file.id, path: library.pathOf(file.id) });
      save.run(file.id, stamp, JSON.stringify(tree));
      return tree;
    },
    close: () => db.close(),
  };
}
