import { z } from 'zod';
import { hashOf, type Store, type Tool, type Part } from '#core';
import { LibraryFile, type AssetIndex, type AssetSheet, type AssetCard, type AssetNeed, type Box } from '#contracts';
import { thingsIn, PLAYS } from './names.ts';
import type { Meanings } from './meanings.ts';
import type { AssetShelf } from './shelf.ts';

type Index = Extract<AssetIndex, { status: 'ok' }>;
type Crop = { picture: string; at: Box };
type Query = { kind: AssetNeed['kind'] | 'faces'; chinese: string[]; english: string[]; groups?: string[]; page?: number };
/** The shelves of the library: what the site it came from filed each file under. */
export type Groups = { names: string[]; of(file: string): string | undefined };
export interface Preview {
  index: Index;
  sheet: AssetSheet;
  card: AssetCard & { preview: true };
  key: string;
}
const limit = 20;
/** File names told for each word asked. */
const NAMED = 5;
const keyOf = ({ picture, at }: Crop) => JSON.stringify([picture, at]);

/** The numbered item, or a representative pose. A head or face must never become a second character. */
export function previews(index: Index, sheet: AssetSheet): Preview[] {
  const cells = sheet.pages.flatMap(p => p.cells.map(c => ({ ...c, picture: p.picture })));
  const separate = index.shape === 'sheet';
  const choices = separate ? cells.filter(c => c.shows === 'item') : [cells.find(c => c.shows === 'pose') ?? cells[0]!];
  const kind = index.shape === 'character' ? index.poses.length ? 'character' : 'faces' : index.shape === 'scene' ? 'place' : 'prop';
  return choices.map(c => {
    const id = separate ? index.id + '#' + c.n : index.id;
    const card: Preview['card'] = {
      preview: true, id, file: index.id, fileName: index.name, name: index.name || id, kind,
      looks: 'Chưa tả', art: 'Chưa tả', era: 'Chưa tả', knownAs: [], words: [],
      seen: (separate ? [c] : [c, ...cells.filter(o => o !== c)]).map(({ picture, n, at }) => ({ picture, n, at })),
      layers: separate ? c.layers : [], poses: index.poses.length, faces: index.faces.length,
      faceSets: index.faceSets.map(f => f.name),
      faceSource: kind === 'character' && (index.faceSource === 'own' || index.faceSource === 'shared') ? index.faceSource : null,
    };
    return { index, sheet, card, key: keyOf(c) };
  });
}

/** Match a preview to the current PSD through both job inputs. A replaced PSD cannot inherit the old picture. */
export function* currentSheets(store: Store, files: readonly LibraryFile[]): Generator<[Index, AssetSheet]> {
  const live = new Set(files.map(data => hashOf({ type: LibraryFile.type, data })));
  const indexes = new Map<string, Index>();
  for (const { from, to, value } of store.links('asset.index@2', 'file', 'index')) {
    const index = value as AssetIndex;
    if (live.has(from) && index.status === 'ok') indexes.set(to, index);
  }
  for (const { from, value } of store.links('asset.sheet@3', 'index', 'sheet')) {
    const index = indexes.get(from), sheet = value as AssetSheet;
    if (index && sheet.id === index.id) yield [index, sheet];
  }
}

/** No model calls while opening the catalogue. Only prepare() may compute image vectors. */
export class Gallery {
  readonly state: string;
  readonly #items = new Map<string, Preview>();
  readonly #shelf: AssetShelf;
  readonly #names: Meanings;
  readonly #vision: Meanings;
  readonly #load: () => Iterable<[Index, AssetSheet]>;
  readonly groups: Groups;
  #loaded = false;
  readonly #group = new Map<string, AssetCard>();

  constructor(load: () => Iterable<[Index, AssetSheet]>, shelf: AssetShelf, names: Meanings, vision: Meanings, revision: string, groups: Groups = { names: [], of: () => undefined }) {
    this.#shelf = shelf;
    this.#load = load;
    this.#names = names;
    this.#vision = vision;
    this.groups = groups;
    this.state = hashOf([names.id, vision.id, vision.size, revision]).slice(0, 16);
  }

  #all(): Preview[] {
    if (!this.#loaded) {
      for (const [index, sheet] of this.#load()) {
        for (const p of previews(index, sheet)) this.#items.set(p.card.id, p);
      }
      const cards = this.#shelf.cards();
      for (const [id, card] of cards) {
        const p = this.#items.get(id);
        if (p && id.includes('#') && card.seen.some(s => keyOf(s) === p.key)) {
          for (const seen of card.seen) this.#group.set(keyOf(seen), card);
        }
      }
      this.#loaded = true;
    }
    return [...this.#items.values()];
  }

  preview(id: string): Preview | undefined {
    if (!this.#loaded) this.#all();
    return this.#items.get(id);
  }

  /** A full card is trusted only if its preview still belongs to this file revision. */
  known(p: Preview): AssetCard | undefined {
    const card = this.#shelf.card(p.card.id);
    return card?.seen.some(s => keyOf(s) === p.key) ? card : undefined;
  }

  card(id: string): AssetCard | undefined {
    const p = this.preview(id);
    return p && (this.known(p) ?? p.card);
  }

  get counts() {
    const all = this.#all();
    return { files: new Set(all.map(p => p.index.id)).size, items: all.length, ready: all.filter(p => this.#vision.has(p.key)).length };
  }

  /** Every file of the library whose name holds these words, whatever its kind. */
  bearing(words: string): { id: string; name: string }[] {
    return [...new Map(this.#all().filter(p => p.index.name.includes(words)).map(p => [p.index.id, { id: p.index.id, name: p.index.name }])).values()];
  }

  /** What stands on the named shelves and may play this kind. Loose faces are few and looked for everywhere. */
  on({ kind, groups }: Pick<Query, 'kind' | 'groups'>): Preview[] {
    return this.#all().filter(p => kind === 'faces' ? p.card.kind === 'faces'
      : p.card.kind !== 'faces' && (PLAYS[kind].includes(p.index.shape) || (kind === 'place' && p.index.shape === 'sheet'))
        && (!groups || groups.includes(this.groups.of(p.index.id) ?? '')));
  }

  async prepare(say: (line: string) => void, selected?: ReadonlySet<string>) {
    const all = this.#all().filter(p => !selected || selected.has(p.index.id));
    const keys = [...new Set(all.map(p => p.key).filter(k => !this.#vision.has(k)))];
    for (let i = 0; i < keys.length; i += 48) {
      const batch = keys.slice(i, i + 48);
      await this.#vision.prepare(batch);
      say('SigLIP 2: ' + (i + batch.length) + '/' + keys.length);
    }
    await this.#names.prepare(all.flatMap(p => thingsIn(p.index.name)));
    return this.counts;
  }

  /** The nearest first. Turning the pages shows everything there is on the shelves. */
  async search({ kind, chinese, english, groups, page = 1 }: Query): Promise<AssetCard[]> {
    const pool = this.on({ kind, groups }), most = page * limit;
    if (!pool.length) return [];
    const ready = pool.filter(p => this.#vision.has(p.key));
    if (!ready.length) throw Error('Chưa có chỉ mục hình cho nhóm này. Chạy npm run library -- vision');
    const terms = [...new Set(pool.flatMap(p => thingsIn(p.index.name)))];
    const [words, images] = await Promise.all([
      this.#names.near(chinese, terms), this.#vision.near(english, ready.map(p => p.key)),
    ]);
    const byTerm = new Map(terms.map((term, i) => {
      const exact = chinese.includes(term);
      const contains = term.length > 1 && chinese.some(q => q.includes(term));
      return [term, Math.max(...words.map(row => row[i]!)) + (exact ? 2 : contains ? 1 : 0)];
    }));
    const score = new Map(ready.map((p, i) => [p.key, Math.max(...images.map(row => row[i]!))]));
    const visual = (p: Preview) => score.get(p.key) ?? -Infinity;
    const byImage = ready.sort((a, b) => visual(b) - visual(a));
    // First show one item per filename hit, using the image score to resolve ambiguous multi-item files.
    const files = [...Map.groupBy(pool, p => p.index.id).values()].map(group => ({
      group: group.sort((a, b) => visual(b) - visual(a)),
      value: Math.max(...thingsIn(group[0]!.index.name).map(t => byTerm.get(t)!)),
    })).sort((a, b) => b.value - a.value || visual(b.group[0]!) - visual(a.group[0]!));
    const leaders = files.map(f => f.group[0]!);
    // The filename lists objects, but its order need not match the layers. On a strong name hit
    // let the model inspect siblings too. A weak visual guess must not hide the correct cell.
    const siblings = files[0]!.value > 1 ? files[0]!.group.slice(1, 8) : [];
    const byName = [...leaders.slice(0, 3), ...siblings, ...leaders.slice(3)];
    const result: AssetCard[] = [], seen = new Set<string>(), cards = this.#shelf.cards();
    const add = (p?: Preview) => {
      if (!p || seen.has(p.key) || result.length >= most) return;
      const stored = cards.get(p.card.id);
      const card = this.#group.get(p.key) ?? (stored?.seen.some(s => keyOf(s) === p.key) ? stored : p.card);
      for (const crop of card.seen) seen.add(keyOf(crop));
      result.push(card);
    };
    for (let i = 0; result.length < most && i < Math.max(byName.length, byImage.length); i++) {
      add(byImage[i]);
      add(byName[i]);
    }
    return result.slice(most - limit);
  }
}

const phrases = z.array(z.string().trim().min(1).max(240)).min(1).max(6);

export const galleryTool = (gallery: Gallery, tile: (tiles: Crop[]) => Promise<string>): Tool => ({
  name: 'assets.discover',
  version: '4-' + gallery.state,
  offer: {
    about: 'Tới đúng kệ rồi xem hình trên kệ, mỗi trang 20 hình, sát với tên tiếng Trung và mô tả hình nhất đứng trước. Lật hết trang là đã xem hết kệ. Sổ tra tên cho biết cả kho có bao nhiêu file mang tên đã hỏi và chúng ở kệ nào.',
    input: z.object({
      kind: z.enum(['role', 'place', 'prop', 'faces']),
      chinese: phrases.describe('Tên file ngắn bằng tiếng Trung, cả tên riêng và từ đồng nghĩa'),
      english: phrases.describe('Mô tả hình cần tìm bằng tiếng Anh, cụ thể và ngắn'),
      ...(gallery.groups.names.length && {
        groups: z.array(z.enum(gallery.groups.names as [string, ...string[]])).min(1).max(3)
          .describe('Kệ cần tới, 1 đến 3 kệ. Chỉ món trên các kệ này được xem. Tìm mặt rời (faces) thì kệ nào cũng được'),
      }),
      page: z.number().int().min(1).describe('1 là trang đầu'),
    }),
  },
  async call(input: Query): Promise<Part[]> {
    const { page = 1 } = input, there = gallery.on(input).length, pages = Math.ceil(there / limit), shelves = input.groups?.join(', ') ?? 'cả kho';
    if (!there) throw Error(`Kệ ${shelves} không có món nào làm ${input.kind} được. Chọn kệ khác`);
    if (page > pages) throw Error(`Kệ ${shelves} chỉ có ${pages} trang`);
    const found = await gallery.search(input), group = (file: string) => { const name = gallery.groups.of(file); return name && `[${name}]`; };
    const lines = found.map((c, i) => [i + 1 + '.', c.id, c.name, group(c.file), c.faceSource, ...c.faceSets].filter(Boolean).join(' '));
    const named = input.chinese.map(words => {
      const all = gallery.bearing(words);
      return `${words}: ${all.length} file${all.length ? ` (${all.slice(0, NAMED).map(f => [f.name, group(f.id)].filter(Boolean).join(' ')).join(', ')}${all.length > NAMED ? '…' : ''})` : ''}`;
    });
    return [{ text: [`Kệ ${shelves}: ${there} hình, trang ${page}/${pages}.`, 'Sổ tra tên, tính cả kho: ' + named.join(' · '), ...lines].join('\n') },
      ...(found.length ? [{ picture: await tile(found.map(c => c.seen[0]!)) }] : [])];
  },
});

/** After submission, reuse a current card or describe exactly the selected item. */
export const chosenTool = (gallery: Gallery, describe: (index: Index, sheet: AssetSheet) => Promise<AssetCard[]>): Tool => ({
  name: 'assets.chosen',
  version: '1-' + gallery.state,
  async call({ id }: { id: string }): Promise<AssetCard> {
    const p = gallery.preview(id);
    if (!p) throw Error('Mã không thuộc kho hiện tại: ' + id);
    const existing = gallery.known(p);
    if (existing) return existing;
    const { sheet, index, card } = p;
    const single = index.shape === 'sheet';
    const input = single ? { ...index, items: index.items.filter(l => card.layers.includes(l.path)) } : index;
    const page = single ? { ...sheet, pages: sheet.pages.flatMap(page => {
      const cells = page.cells.filter(c => c.n === card.seen[0]!.n);
      return cells.length ? [{ ...page, cells }] : [];
    }) } : sheet;
    const result = (await describe(input, page)).find(c => c.id === id);
    if (!result) throw Error('Không nhận được thẻ của ' + id);
    return result;
  },
});
