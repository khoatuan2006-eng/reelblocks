import { z } from 'zod';
import { hashOf, type Part, type Store, type Tool } from '#core';
import { AssetIndex, LibraryFile, type AssetCard, type AssetCards, type CardKind } from '#contracts';
import type { Meanings } from './meanings.ts';
import { WordIndex } from './search.ts';

const KINDS = ['character', 'faces', 'place', 'prop', 'effect', 'graphic'] as const satisfies CardKind[];
const PAGE = 20;
/** Cards that bear none of the words but come near in meaning. */
const ALIKE = 20;
/** Ranks weigh 1/(RANK + place), so that being high in both lists beats being first in one. */
const RANK = 10;
/**
 * The knowledge store `assets`: every card that asset.describe wrote, found by words and by meaning. It is rebuilt from
 * the results when they change, so there is nothing to keep in step.
 */
export class AssetShelf {
  #store: Store;
  #meanings: Meanings;
  #state = '';
  #cards = new Map<string, AssetCard>();
  #seen: ReadonlySet<string> = new Set();
  #words?: WordIndex;

  constructor(store: Store, meanings: Meanings) {
    this.#store = store;
    this.#meanings = meanings;
  }

  /** Snapshot for a whole-library pass. One lookup of the job log, not one per candidate. */
  cards(): ReadonlyMap<string, AssetCard> {
    return this.#fresh();
  }

  card(id: string): AssetCard | undefined {
    return this.#fresh().get(id);
  }

  /** Whether somebody has looked at the file as it is now and written its cards. Another file put in its place has the same id. */
  described(file: LibraryFile): boolean {
    this.#fresh();
    return this.#seen.has(hashOf({ type: LibraryFile.type, data: file }));
  }

  index(file: string): Extract<AssetIndex, { status: 'ok' }> | undefined {
    const index = this.opened(file);
    return index?.status === 'ok' ? index : undefined;
  }

  /** What opening the file showed, also that it is broken. Undefined when nobody has opened it. */
  opened(file: string): AssetIndex | undefined {
    return this.#store.about(AssetIndex.type, file) as AssetIndex | undefined;
  }

  /** Cards for any of the phrases, best first. Files that are copies of one another count once. */
  async find(phrases: string[], kinds: readonly CardKind[] = []): Promise<AssetCard[]> {
    const cards = [...this.#fresh().values()].filter(c => !kinds.length || kinds.includes(c.kind)), pictures = new Set<string>();
    const place = new Map(cards.map((c, i) => [c.id, i])), worth = cards.map(() => 0);
    const count = (ids: number[]) => ids.forEach((i, rank) => (worth[i]! += 1 / (RANK + rank)));
    count(this.#words!.find(phrases).flatMap(id => place.get(id) ?? []));
    const near = await this.#meanings.near(phrases, cards.map(c => `${c.name}. ${c.looks}`));
    const best = cards.map((_, i) => Math.max(...near.map(n => n[i]!)));
    count([...cards.keys()].sort((a, b) => best[b]! - best[a]!).slice(0, ALIKE));
    return [...cards.keys()].filter(i => worth[i]).sort((a, b) => worth[b]! - worth[a]!).map(i => cards[i]!).filter(c => {
      const picture = c.seen.map(s => `${s.picture}#${s.n}`).join();
      return !pictures.has(picture) && !!pictures.add(picture);
    });
  }

  /** What finds by meaning. */
  get finder(): string {
    return this.#meanings.id;
  }

  get size(): number {
    return this.#fresh().size;
  }

  close(): void {
    this.#words?.close();
  }

  #fresh(): Map<string, AssetCard> {
    const state = this.#store.stateOf('asset.describe');
    if (state !== this.#state) {
      // A file described again replaces its earlier cards.
      const files = new Map<string, AssetCard[]>();
      for (const { id, cards } of this.#store.results('asset.describe', 'cards') as AssetCards[]) {
        // A selected cell updates only that item. Other cards of the sheet must survive.
        const previous = files.get(id) ?? [];
        files.set(id, cards.length === 1 && cards[0]!.id.includes('#')
          ? [...previous.filter(c => c.id !== cards[0]!.id), ...cards] : cards);
      }
      this.#seen = this.#store.wentOn({ block: 'asset.index', input: 'file', output: 'index' }, { block: 'asset.describe', input: 'index' });
      this.#cards = new Map([...files.values()].flat().map(c => [c.id, c]));
      this.#words?.close();
      this.#words = new WordIndex([...this.#cards.values()].map(c => ({ id: c.id, called: [c.name, ...c.knownAs, ...c.words, c.fileName].join(' | '), about: [c.looks, c.era, c.art].join(' | ') })));
      this.#state = state;
    }
    return this.#cards;
  }
}

/** Tool `assets.search`. */
export const assetsSearchTool = (shelf: AssetShelf): Tool => ({
  name: 'assets.search',
  version: `2-${shelf.finder}`,
  offer: {
    about: `Tìm thẻ theo chữ và theo nghĩa, sát nhất đứng đầu, mỗi trang ${PAGE} thẻ. Thẻ gần nghĩa luôn có mặt dù không trùng chữ nào, nên phần cuối danh sách có thể không dính dáng.`,
    input: z.object({
      phrases: z.array(z.string().trim().min(1)).min(1).max(12).describe('Tên, ngoại hình, loại vật… bằng tiếng Việt và tiếng Trung'),
      kinds: z.array(z.enum(KINDS)).describe('Chỉ lấy các loại này. Để trống: mọi loại'),
      page: z.number().int().min(1).describe('1 là trang đầu'),
    }),
  },
  async call({ phrases, kinds, page }: { phrases: string[]; kinds: CardKind[]; page: number }): Promise<Part[]> {
    const found = await shelf.find(phrases, kinds), part = found.slice((page - 1) * PAGE, page * PAGE);
    const head = `${found.length} thẻ gần nhất trong ${shelf.size} thẻ của kho.${found.length > page * PAGE ? ` Đây là trang ${page}, còn trang sau.` : ''}`;
    return [{ text: [head, ...part.map(describe)].join('\n') }];
  },
});

const describe = (c: AssetCard): string =>
  [
    `- ${c.id} [${c.kind}] ${c.name}${c.knownAs.length ? ` (${c.knownAs.join(', ')})` : ''}. ${c.looks}`,
    `${c.era}; ${c.art}.`,
    ...(c.kind === 'character' ? [`${c.poses || c.layers.length || 1} dáng, ${FACES[c.faceSource ?? 'none']}.`] : []),
    ...(c.kind === 'faces' ? [`Các bộ mặt: ${c.faceSets.join(', ')}.`] : []),
    `File: ${c.fileName}`,
  ].join(' ');

const FACES = { own: 'có bộ mặt riêng', shared: 'chưa có mặt, phải mượn một bộ mặt chung', baked: 'mặt vẽ liền, không đổi được biểu cảm', none: 'đầu trống, không ghép mặt được' };
