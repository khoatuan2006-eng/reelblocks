import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Files, ModelThinker, Purse, Runner, Store, WorkDesk, type Thinker } from '#core';
import { openLibrary, psdDrawTool, psdReadTool, PsdWorkers, type Library } from '#assets';
import { openModels } from '#models';
import { serveWork } from './work-server.ts';

const fromRoot = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));

function config(name: string): any {
  const path = fromRoot(`config/${name}`);
  if (!existsSync(path)) throw Error(`Thiếu config/${name}. Chép config/paths.example.json rồi sửa đường dẫn`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export interface Services {
  library: Library;
  files: Files;
  store: Store;
  runner: Runner;
  /** Remembers nothing, so the same question gets a new answer. */
  forgetfulRunner(): Runner;
  /** What this command may spend, and what it has spent. */
  purse: Purse;
  close(): void;
}

export interface ServiceOptions {
  /** Neither read nor write saved results or caches. */
  fresh?: boolean;
  /** Most this command may spend on models. Without it no paid model is called. */
  usd?: number;
  /** Hand agent jobs to the IDE model of this name instead of the API. */
  ide?: string;
}

/** `--usd` and `--ide` of a command. */
export const thinkingOptions = { usd: { type: 'string' }, ide: { type: 'string' } } as const;
export function thinkingFrom(values: { usd?: string; ide?: string }): Pick<ServiceOptions, 'usd' | 'ide'> {
  if (values.usd !== undefined && values.ide !== undefined) throw Error('Chọn một: --usd (model API) hoặc --ide');
  if (values.usd !== undefined && !(Number(values.usd) >= 0)) throw Error(`--usd phải là số tiền, nhận "${values.usd}"`);
  return { usd: values.usd === undefined ? undefined : Number(values.usd), ide: values.ide };
}

/** Everything a block may need, built once per command. */
export async function openServices({ fresh = false, usd = 0, ide }: ServiceOptions = {}): Promise<Services> {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), limits = config('limits.json');
  const library = openLibrary(paths.psdLibrary);
  const store = new Store(saved('reelblocks.sqlite'));
  const folder = fresh ? mkdtempSync(join(tmpdir(), 'reelblocks-')) : fromRoot('data/files'), files = new Files(folder);
  const workers = new PsdWorkers(limits.psd, paths.python);
  const psdRead = psdReadTool({ library, workers, cachePath: saved('psd-trees.sqlite') });
  const tools = [psdRead, psdDrawTool({ library, workers, files })];

  const purse = new Purse('lượt chạy này', usd), modelFor = openModels(config('models.json'), files);
  const desk = ide === undefined ? undefined : new WorkDesk(ide), server = desk && (await serveWork(desk, files));
  const thinkerFor = (block: { id: string }): Thinker => desk ?? new ModelThinker(modelFor(block.id), purse);
  return {
    library,
    files,
    store,
    purse,
    runner: new Runner({ store, tools, limits, thinkerFor }),
    forgetfulRunner: () => new Runner({ store: new Store(':memory:'), tools, limits, thinkerFor }),
    close() {
      server?.close();
      workers.close();
      psdRead.close();
      store.close();
      if (fresh) rmSync(folder, { recursive: true, force: true });
    },
  };
}
