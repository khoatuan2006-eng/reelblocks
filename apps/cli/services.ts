import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Files, limitersOf, ModelThinker, Purse, Runner, Store, WorkDesk, type Thinker } from '#core';
import { assetsCardTool, assetsCompareTool, assetsCutTool, assetsViewTool, openLibrary, picturesColoursTool, picturesEditTool, picturesTileTool, psdDrawnTool, psdDrawTool, psdReadTool, PsdWorkers, soundTools, type Library } from '#assets';
import { edge, voiceTool } from '#audio';
import { castSheetTool, castSpotsTool, filmJoinTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { AssetShelf, FaceBook, facesWantingTool, facesWordsTool, assetsSearchTool, libraryFileTool, LibraryNames, librarySearchTool, Meanings } from '#knowledge';
import { fetchEmbedder, LocalEmbedder, openModels, type ModelsConfig } from '#models';
import { CalledIde, openAntigravity } from './antigravity.ts';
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
  /** The desk an IDE works at, when the command has one. */
  desk?: WorkDesk;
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
  /** Call Antigravity for those jobs, with that model, instead of waiting for the user to open an IDE. */
  called?: boolean;
  /** With both an IDE and money: the blocks that ask the API. Left out, config/models.json tells which ones are for the IDE. */
  api?: string[];
}

/** `--usd`, `--ide`, `--agy` and `--api` of a command. */
export const thinkingOptions = { usd: { type: 'string' }, ide: { type: 'string' }, agy: { type: 'string' }, api: { type: 'string' } } as const;
export function thinkingFrom(values: { usd?: string; ide?: string; agy?: string; api?: string }): Pick<ServiceOptions, 'usd' | 'ide' | 'called' | 'api'> {
  if (values.ide !== undefined && values.agy !== undefined) throw Error('Chọn một: --ide=<model> chờ bạn mở IDE, --agy=<model> tự gọi Antigravity');
  const ide = values.ide ?? values.agy;
  if (values.api !== undefined && (values.usd === undefined || ide === undefined)) throw Error('--api=<block,block> chỉ dùng khi có cả --usd và --ide hay --agy: các block đó gọi model API, còn lại do IDE làm');
  if (values.usd !== undefined && !(Number(values.usd) >= 0)) throw Error(`--usd phải là số tiền, nhận "${values.usd}"`);
  return { usd: values.usd === undefined ? undefined : Number(values.usd), ide, called: values.agy !== undefined, api: values.api?.split(',').map(id => id.trim()) };
}

/** Whether a block is work for the IDE. `forIde` is the list in config/models.json. */
export const isForIde = (block: string, { usd, ide, api }: Pick<ServiceOptions, 'usd' | 'ide' | 'api'>, forIde: string[]): boolean =>
  ide !== undefined && (api ? !api.includes(block) : usd === undefined || forIde.includes(block));

/** Downloads the model that finds by meaning, unless it is there. */
export const fetchFinder = (say: (line: string) => void): Promise<void> => fetchEmbedder(config('models.json').embedder, fromRoot('data/models'), say);

/** Everything a block may need, built once per command. */
export async function openServices({ fresh = false, ...thinking }: ServiceOptions = {}): Promise<Services> {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), limits = config('limits.json'), counters = limitersOf(limits), models: ModelsConfig = config('models.json');
  const { usd = 0, ide, called, api } = thinking, unknown = [...models.ide, ...(api ?? [])].filter(id => !models.blocks[id]);
  if (unknown.length) throw Error(`Không có block agent nào tên ${unknown.join(', ')}. Có: ${Object.keys(models.blocks).join(', ')}`);
  // First of all, because it may say no.
  const call = ide !== undefined && called ? await openAntigravity(ide, fromRoot('ide-workspace')) : undefined;
  const library = openLibrary(paths.psdLibrary);
  const store = new Store(saved('reelblocks.sqlite'));
  const folder = fresh ? mkdtempSync(join(tmpdir(), 'reelblocks-')) : fromRoot('data/files'), files = new Files(folder);
  const workers = new PsdWorkers(limits.psd, paths.python);
  const psdRead = psdReadTool({ library, workers, cachePath: saved('psd-trees.sqlite') });
  const voices = voiceTool({ services: { edge: edge(paths.python) }, files, cachePath: saved('voices.sqlite') });
  const embedder = new LocalEmbedder(models.embedder, fromRoot('data/models'), paths.python), meanings = new Meanings(embedder, saved('meanings.sqlite'));
  const shelf = new AssetShelf(store, meanings), names = new LibraryNames(library.files, shelf, meanings), assets = { library, workers, files, shelf }, faces = new FaceBook(store, id => shelf.index(id));
  const tools = [psdRead, psdDrawTool(assets), psdDrawnTool(assets), picturesTileTool(assets), assetsSearchTool(shelf), librarySearchTool(names), libraryFileTool(names), assetsCardTool(shelf), assetsCompareTool(assets), assetsViewTool(assets), assetsCutTool(assets), facesWantingTool(faces), facesWordsTool(faces), picturesColoursTool(assets), picturesEditTool(assets), framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), filmSceneTool(files), filmJoinTool(files), voices, ...soundTools(paths.sounds, files)];

  const purse = new Purse('lượt chạy này', usd), modelFor = openModels(models, files);
  const desk = ide === undefined ? undefined : new WorkDesk(ide), server = desk && (await serveWork(desk, files));
  const agy = desk && call && new CalledIde(desk, call), forIde = agy ?? desk;
  const thinkerFor = (block: { id: string }): Thinker => (forIde && isForIde(block.id, thinking, models.ide) ? forIde : new ModelThinker(modelFor(block.id), purse));
  return {
    library,
    files,
    store,
    shelf,
    names,
    purse,
    desk,
    runner: new Runner({ store, tools, limits: counters, thinkerFor }),
    forgetfulRunner: () => new Runner({ store: new Store(':memory:'), tools, limits: counters, thinkerFor }),
    close() {
      agy?.close();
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
