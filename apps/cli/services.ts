import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Files, ModelThinker, Purse, Runner, Store, WorkDesk, type Thinker } from '#core';
import { assetsCardTool, assetsCompareTool, assetsCutTool, assetsViewTool, openLibrary, picturesTileTool, psdDrawTool, psdReadTool, PsdWorkers, soundTools, type Library } from '#assets';
import { edge, voiceTool } from '#audio';
import { castSheetTool, filmJoinTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { AssetShelf, assetsSearchTool, libraryFileTool, LibraryNames, librarySearchTool, Meanings } from '#knowledge';
import { fetchEmbedder, LocalEmbedder, openModels } from '#models';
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
  /** The described library. */
  shelf: AssetShelf;
  /** The whole library, by the names of its files. */
  names: LibraryNames;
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
  /** Blocks that ask the API all the same, so that a scene is not judged by whoever staged it. */
  api?: string[];
}

/** `--usd`, `--ide` and `--api` of a command. */
export const thinkingOptions = { usd: { type: 'string' }, ide: { type: 'string' }, api: { type: 'string' } } as const;
export function thinkingFrom(values: { usd?: string; ide?: string; api?: string }): Pick<ServiceOptions, 'usd' | 'ide' | 'api'> {
  if (values.api !== undefined && (values.usd === undefined || values.ide === undefined)) throw Error('--api=<block,block> chỉ dùng khi có cả --ide và --usd: các block đó gọi model API, còn lại do IDE làm');
  if (values.api === undefined && values.usd !== undefined && values.ide !== undefined) throw Error('Chọn một: --usd (model API) hoặc --ide. Muốn dùng cả hai thì ghi thêm --api=<block chạy bằng API>, ví dụ --api=scene.review');
  if (values.usd !== undefined && !(Number(values.usd) >= 0)) throw Error(`--usd phải là số tiền, nhận "${values.usd}"`);
  return { usd: values.usd === undefined ? undefined : Number(values.usd), ide: values.ide, api: values.api?.split(',').map(id => id.trim()) };
}

/** Downloads the model that finds by meaning, unless it is there. */
export const fetchFinder = (say: (line: string) => void): Promise<void> => fetchEmbedder(config('models.json').embedder, fromRoot('data/models'), say);

/** Everything a block may need, built once per command. */
export async function openServices({ fresh = false, usd = 0, ide, api = [] }: ServiceOptions = {}): Promise<Services> {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), limits = config('limits.json'), models = config('models.json');
  const library = openLibrary(paths.psdLibrary);
  const store = new Store(saved('reelblocks.sqlite'));
  const folder = fresh ? mkdtempSync(join(tmpdir(), 'reelblocks-')) : fromRoot('data/files'), files = new Files(folder);
  const workers = new PsdWorkers(limits.psd, paths.python);
  const psdRead = psdReadTool({ library, workers, cachePath: saved('psd-trees.sqlite') });
  const voices = voiceTool({ services: { edge: edge(paths.python) }, files, cachePath: saved('voices.sqlite') });
  const embedder = new LocalEmbedder(models.embedder, fromRoot('data/models'), paths.python), meanings = new Meanings(embedder, saved('meanings.sqlite'));
  const shelf = new AssetShelf(store, meanings), names = new LibraryNames(library.files, shelf, meanings), assets = { library, workers, files, shelf };
  const tools = [psdRead, psdDrawTool(assets), picturesTileTool(assets), assetsSearchTool(shelf), librarySearchTool(names), libraryFileTool(names), assetsCardTool(shelf), assetsCompareTool(assets), assetsViewTool(assets), assetsCutTool(assets), framesDrawTool(files), framesSeenTool, castSheetTool(files), filmSceneTool(files), filmJoinTool(files), voices, ...soundTools(paths.sounds, files)];

  const purse = new Purse('lượt chạy này', usd), modelFor = openModels(models, files);
  const desk = ide === undefined ? undefined : new WorkDesk(ide), server = desk && (await serveWork(desk, files));
  const thinkerFor = (block: { id: string }): Thinker => (desk && !api.includes(block.id) ? desk : new ModelThinker(modelFor(block.id), purse));
  return {
    library,
    files,
    store,
    shelf,
    names,
    purse,
    runner: new Runner({ store, tools, limits, thinkerFor }),
    forgetfulRunner: () => new Runner({ store: new Store(':memory:'), tools, limits, thinkerFor }),
    close() {
      server?.close();
      workers.close();
      psdRead.close();
      voices.close();
      shelf.close();
      embedder.close();
      meanings.close();
      store.close();
      if (fresh) rmSync(folder, { recursive: true, force: true });
    },
  };
}
