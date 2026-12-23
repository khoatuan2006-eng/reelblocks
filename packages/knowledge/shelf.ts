import { z } from 'zod';
import type { Part, Store, Tool } from '#core';
import { AssetIndex, type AssetCard, type AssetCards, type CardKind } from '#contracts';
import { WordIndex } from './search.ts';

const KINDS = ['character', 'faces', 'place', 'prop', 'effect', 'graphic'] as const satisfies CardKind[];
const PAGE = 20;

/**
 * The knowledge store `assets`: every card that asset.describe wrote, found by meaning. It is rebuilt from the results
 * when they change, so there is nothing to keep in step.
 */
export class AssetShelf {
  #store: Store;
  #state = '';
  #cards = new Map<string, AssetCard>();
  #words?: WordIndex;

  constructor(store: Store) {
    this.#store = store;
  }

  card(id: string): AssetCard | undefined {
    return this.#fresh().get(id);
  }

  index(file: string): Extract<AssetIndex, { status: 'ok' }> | undefined {
    const index = this.#store.about(AssetIndex.type, file) as AssetIndex | undefined;
    return index?.status === 'ok' ? index : undefined;
  }

  /** Cards for any of the phrases, best first. Files that are copies of one another count once. */
  find(phrases: string[], kinds: readonly CardKind[] = []): AssetCard[] {
    const cards = this.#fresh(), pictures = new Set<string>();
    return this.#words!.find(phrases).map(id => cards.get(id)!).filter(c => {
      if (kinds.length && !kinds.includes(c.kind)) return false;
      const picture = c.seen.map(s => `${s.picture}#${s.n}`).join();
      return !pictures.has(picture) && !!pictures.add(picture);
    });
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
      const files = new Map((this.#store.results('asset.describe', 'cards') as AssetCards[]).map(c => [c.id, c.cards]));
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
  version: 1,
  offer: {
    about: `Tìm thẻ theo chữ. Mỗi cụm trong "phrases" được tìm cả cụm lẫn từng từ, kết quả sát nhất đứng đầu, mỗi trang ${PAGE} thẻ.`,
    input: z.object({
      phrases: z.array(z.string().trim().min(1)).min(1).max(12).describe('Tên, ngoại hình, loại vật… bằng tiếng Việt và tiếng Trung'),
      kinds: z.array(z.enum(KINDS)).describe('Chỉ lấy các loại này. Để trống: mọi loại'),
      page: z.number().int().min(1).describe('1 là trang đầu'),
    }),
  },
  async call({ phrases, kinds, page }: { phrases: string[]; kinds: CardKind[]; page: number }): Promise<Part[]> {
    const found = shelf.find(phrases, kinds), part = found.slice((page - 1) * PAGE, page * PAGE);
    const head = `${found.length} thẻ khớp trong ${shelf.size} thẻ của kho.${found.length > page * PAGE ? ` Đây là trang ${page}, còn trang sau.` : ''}`;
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
