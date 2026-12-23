import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Runner, Store } from '#core';
import { openLibrary, psdReadTool, type Library } from '#assets';

const fromRoot = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));

function config(name: string): any {
  const path = fromRoot(`config/${name}`);
  if (!existsSync(path)) throw Error(`Thiếu config/${name}. Chép config/paths.example.json rồi sửa đường dẫn`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export interface Services {
  library: Library;
  runner: Runner;
  close(): void;
}

/** Everything a block may need, built once per command. `fresh` neither reads nor writes saved results or caches. */
export function openServices({ fresh = false } = {}): Services {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), limits = config('limits.json');
  const library = openLibrary(paths.psdLibrary);
  const store = new Store(saved('reelblocks.sqlite'));
  const psd = psdReadTool({ library, cachePath: saved('psd-trees.sqlite'), python: paths.python, workers: limits.psd });
  return {
    library,
    runner: new Runner({ store, tools: [psd], limits }),
    close() {
      psd.close();
      store.close();
    },
  };
}
