import assetDescribe from '../../blocks/asset.describe/block.ts';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Files, hashOf, limitersOf, ModelThinker, Purse, Runner, Store, WorkDesk, type Thinker } from '#core';
import { assetsReferenceTool, assetsCardTool, assetsCompareTool, assetsCutTool, assetsViewTool, openLibrary, picturesColoursTool, picturesEditTool, picturesTileTool, psdDrawnTool, psdDrawTool, psdReadTool, PsdWorkers, soundTools, type Library, type LibraryGroup } from '#assets';
import { capcut, edge, voiceTool } from '#audio';
import { picturesGenerateTool, castGripsTool, castSheetTool, castSpotsTool, filmBeatTool, filmJoinTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { AssetShelf, FaceBook, HandBook, handsMarkTool, handsReadTool, facesWantingTool, facesWordsTool, assetsSearchTool, chosenTool, currentSheets, Gallery, galleryTool, LibraryNames, Meanings } from '#knowledge';
import { fetchEmbedder, LocalEmbedder, Siglip, siglip, openModels, type ModelsConfig } from '#models';
import { openAntigravity } from './antigravity.ts';
import { CalledIde, type Caller } from './called-ide.ts';
import { openClaude } from './claude-code.ts';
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
  /** Where things are held on every pose, marked once. */
  hands: HandBook;
  /** The whole library, by the names of its files. */
  names: LibraryNames;
  gallery: Gallery;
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
  /** Zero asks Windows for a free port. Report it before the first IDE job starts. */
  workPort?: number;
  onWorkPort?: (port: number) => void;
  /** Draw every beat of a film anew. */
  redraw?: boolean;
  /** Neither read nor write saved results or caches. */
  fresh?: boolean;
  /** Most this command may spend on models. Without it no paid model is called. */
  usd?: number;
  /** Hand agent jobs to the IDE model of this name instead of the API. */
  ide?: string;
  /** Call this one for those jobs, with that model, instead of waiting for the user to open an IDE. */
  called?: Caller;
  /** With both an IDE and money: the blocks that ask the API. Left out, config/models.json tells which ones are for the IDE. */
  api?: string[];
}

/** `--usd`, `--ide`, `--agy`, `--claude` and `--api` of a command. */
export const thinkingOptions = { usd: { type: 'string' }, ide: { type: 'string' }, agy: { type: 'string' }, claude: { type: 'string' }, api: { type: 'string' } } as const;
export function thinkingFrom(values: { usd?: string; ide?: string; agy?: string; claude?: string; api?: string }): Pick<ServiceOptions, 'usd' | 'ide' | 'called' | 'api'> {
  if ([values.ide, values.agy, values.claude].filter(v => v !== undefined).length > 1) throw Error('Chọn một: --ide=<model> chờ bạn mở IDE, --agy=<model> tự gọi Antigravity, --claude=<model> tự gọi Claude');
  const ide = values.ide ?? values.agy ?? values.claude, called = values.agy !== undefined ? 'Antigravity' : values.claude !== undefined ? 'Claude' : undefined;
  if (values.api !== undefined && (values.usd === undefined || ide === undefined)) throw Error('--api=<block,block> chỉ dùng khi có cả --usd và --ide, --agy hay --claude: các block đó gọi model API, còn lại do IDE làm');
  if (values.usd !== undefined && !(Number(values.usd) >= 0)) throw Error(`--usd phải là số tiền, nhận "${values.usd}"`);
  return { usd: values.usd === undefined ? undefined : Number(values.usd), ide, called, api: values.api?.split(',').map(id => id.trim()) };
}

/** The shelf of what the site uploaded with other things, so that nothing is out of reach. */
const UNFILED = 'chưa xếp';

/** Whether a block is work for the IDE. `forIde` is the list in config/models.json. */
export const isForIde = (block: string, { usd, ide, api }: Pick<ServiceOptions, 'usd' | 'ide' | 'api'>, forIde: string[]): boolean =>
  ide !== undefined && (api ? !api.includes(block) : usd === undefined || forIde.includes(block));

/** Downloads the model that finds by meaning, unless it is there. */
export const fetchFinder = (say: (line: string) => void): Promise<void> => Promise.all([config('models.json').embedder, siglip].map(m => fetchEmbedder(m, fromRoot('data/models'), say))).then(() => {});

/** Everything a block may need, built once per command. */
export async function openServices({ fresh = false, redraw = false, ...thinking }: ServiceOptions = {}): Promise<Services> {
  const saved = (name: string) => (fresh ? ':memory:' : fromRoot(`data/${name}`));
  const paths = config('paths.local.json'), groups: LibraryGroup[] = config('library-groups.json'), limits = config('limits.json'), counters = limitersOf(limits), models: ModelsConfig = config('models.json');
  const { usd = 0, ide, called, api } = thinking, unknown = [...models.ide, ...(api ?? [])].filter(id => !models.blocks[id]);
  if (unknown.length) throw Error(`Không có block agent nào tên ${unknown.join(', ')}. Có: ${Object.keys(models.blocks).join(', ')}`);
  // First of all, because it may say no.
  const call = ide !== undefined && called ? await (called === 'Claude' ? openClaude : openAntigravity)(ide, fromRoot('ide-workspace')) : undefined;
  const library = openLibrary(paths.psdLibrary, groups);
  const store = new Store(saved('reelblocks.sqlite'));
  const folder = fresh ? mkdtempSync(join(tmpdir(), 'reelblocks-')) : fromRoot('data/files'), files = new Files(folder);
  const workers = new PsdWorkers(limits.psd, paths.python);
  const psdRead = psdReadTool({ library, workers, cachePath: saved('psd-trees.sqlite') });
  const voices = voiceTool({ services: { capcut: capcut(paths.python), edge: edge(paths.python) }, files, cachePath: saved('voices.sqlite') });
  const beatFilms = filmBeatTool(files, redraw ? ':memory:' : saved('beats.sqlite'));
  const embedder = new LocalEmbedder(models.embedder, fromRoot('data/models'), paths.python), meanings = new Meanings(embedder, saved('meanings.sqlite'));
  const shelf = new AssetShelf(store, meanings), names = new LibraryNames(library.files, shelf, meanings), faces = new FaceBook(store, id => shelf.index(id)), hands = new HandBook(saved('hands.sqlite'));
  const sig = new Siglip(fromRoot('data/models'), files, paths.python), vision = new Meanings(sig, saved('vision.sqlite'));
  const gallery = new Gallery(() => currentSheets(store, library.files), shelf, meanings, vision,
    [names.state, store.stateOf('asset.index'), store.stateOf('asset.sheet'), hashOf(groups)].join('/'),
    { names: [...new Set(groups.map(g => g.group ?? UNFILED))], of: id => library.groupOf(id) ?? UNFILED });
  const available = {
    card: (id: string) => gallery.card(id) ?? shelf.card(id),
    index: (id: string) => shelf.index(id),
  };
  const assets = { library, workers, files, shelf: available };
  let runner: Runner;
  const discover = galleryTool(gallery, tiles => runner.tool<string>('pictures.tile', { tiles }));
  const chosen = chosenTool(gallery, async (index, sheet) =>
    (await runner.run(assetDescribe, { index, sheet })).outputs.cards.cards);
  const tools = [psdRead, psdDrawTool(assets), psdDrawnTool(assets), picturesTileTool(assets), assetsSearchTool(shelf), discover, chosen, assetsCardTool(available), assetsCompareTool(assets), assetsViewTool(assets), assetsReferenceTool(assets), assetsCutTool(assets), facesWantingTool(faces), facesWordsTool(faces), handsReadTool(hands), handsMarkTool(hands), picturesColoursTool(assets), picturesEditTool(assets), picturesGenerateTool(files), framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), castGripsTool(files), beatFilms, filmSceneTool(files), filmJoinTool(files), voices, ...soundTools([paths.sounds ?? []].flat(), files)];

  const purse = new Purse('lượt chạy này', usd), modelFor = openModels(models, files);
  const desk = ide === undefined ? undefined : new WorkDesk(ide), server = desk && (await serveWork(desk, files, thinking.workPort));
  const address = server?.address();
  if (address && typeof address !== 'string') thinking.onWorkPort?.(address.port);
  const caller = desk && call && new CalledIde(desk, call, called!), forIde = caller ?? desk;
  const thinkerFor = (block: { id: string }): Thinker => (forIde && isForIde(block.id, thinking, models.ide) ? forIde : new ModelThinker(modelFor(block.id), purse));
  runner = new Runner({ store, tools, limits: counters, thinkerFor });
  return {
    library,
    gallery,
    files,
    store,
    shelf,
    hands,
    names,
    purse,
    desk,
    runner,
    forgetfulRunner: () => new Runner({ store: new Store(':memory:'), tools, limits: counters, thinkerFor }),
    close() {
      caller?.close();
      server?.close();
      workers.close();
      psdRead.close();
      beatFilms.close();
      voices.close();
      shelf.close();
      hands.close();
      sig.close();
      vision.close();
      embedder.close();
      meanings.close();
      store.close();
      if (fresh) rmSync(folder, { recursive: true, force: true });
    },
  };
}
