import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Files, Runner, Store } from '#core';
import { openLibrary, psdDrawTool, psdReadTool, PsdWorkers, type Library } from '#assets';

const fromRoot = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));

function config(name: string): any {
  const path = fromRoot(`config/${name}`);
  if (!existsSync(path)) throw Error(`Thiếu config/${name}. Chép config/paths.example.json rồi sửa đường dẫn`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export interface Services {
  library: Library;
  files: Files;
  runner: Runner;
  close(): void;
}

/** Everything a block may need, built once per command. `fresh` neither reads nor writes saved results or caches. */
export function openServices({ fresh = false } = {}): Services {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), limits = config('limits.json');
  const library = openLibrary(paths.psdLibrary);
  const store = new Store(saved('reelblocks.sqlite'));
  const folder = fresh ? mkdtempSync(join(tmpdir(), 'reelblocks-')) : fromRoot('data/files'), files = new Files(folder);
  const workers = new PsdWorkers(limits.psd, paths.python);
  const psdRead = psdReadTool({ library, workers, cachePath: saved('psd-trees.sqlite') });
  const tools = [psdRead, psdDrawTool({ library, workers, files })];
  return {
    library,
    files,
    runner: new Runner({ store, tools, limits }),
    close() {
      workers.close();
      psdRead.close();
      store.close();
      if (fresh) rmSync(folder, { recursive: true, force: true });
    },
  };
}
