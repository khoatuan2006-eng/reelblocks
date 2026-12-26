import type { Store, Tool } from '#core';
import type { AssetIndex, FaceSet, FaceTasks, FaceWord, FaceWords } from '#contracts';

type Index = Extract<AssetIndex, { status: 'ok' }>;
type Size = [width: number, height: number];
/** Sizes of the faces of a set. A second face of one name is a face of its own. */
type Sizes = Map<string, { size: Size; path: string }>;

/** Sizes are whole pixels, so a small face may be off by more than a share of itself. */
const OFF = 0.04, PIXELS = 2;
/** Two sets of one kind have most names in common, and nearly all of those faces in one proportion. */
const SHARED = 0.6, FEWEST = 5, STRAY = 0.15;

/**
 * The knowledge store `faces`: what the faces of the library show. Artists copy a set of faces from character to
 * character, larger or smaller and with other eyes, so the 3.537 sets of the library are some 32 kinds (measured 2026-12-25).
 * One set of each kind is looked at; the others are known by the proportions of their faces.
 */
export class FaceBook {
  #store: Store;
  #index: (file: string) => Index | undefined;
  #state = '';
  #known: { sizes: Sizes; words: Map<string, FaceWord> }[] = [];

  constructor(store: Store, index: (file: string) => Index | undefined) {
    this.#store = store;
    this.#index = index;
  }

  /** What the faces of this set show, by the path of the layer. A face that differs from the one looked at is left out. */
  read(index: Index, set: string): Map<string, FaceWord> {
    const mine = sizesOf(index, set), found = this.#fresh().map(k => ({ ...k, ...match(mine, k.sizes) })).filter(k => k.stray < STRAY).sort((a, b) => a.stray - b.stray)[0];
    return new Map(found?.same.flatMap(key => {
      const word = found.words.get(found.sizes.get(key)!.path);
      return word ? [[mine.get(key)!.path, word] as const] : [];
    }));
  }

  /** One set of every kind that nobody has looked at yet, and how many sets it speaks for. The commonest kind comes first. */
  unknown(indexes: Iterable<AssetIndex>): { of: FaceSet; index: Index; sets: number }[] {
    const known = this.#fresh(), kinds: { of: FaceSet; index: Index; sets: number; sizes: Sizes }[] = [];
    for (const index of indexes) {
      if (index.status !== 'ok') continue;
      for (const { name: set } of index.faceSets) {
        const sizes = sizesOf(index, set), like = (k: { sizes: Sizes }) => match(sizes, k.sizes).stray < STRAY;
        if (known.some(like)) continue;
        const kind = kinds.find(like);
        if (kind) kind.sets++;
        else kinds.push({ of: { id: index.id, set }, index, sets: 1, sizes });
      }
    }
    return kinds.sort((a, b) => b.sets - a.sets).map(({ of, index, sets }) => ({ of, index, sets }));
  }

  /** The words for one set, or undefined when nobody has opened its file. */
  wordsOf({ id, set }: FaceSet): Map<string, FaceWord> | undefined {
    const index = this.#index(id);
    return index && this.read(index, set);
  }

  /** Which of these sets have to be looked at: those with words for less than half of their faces. */
  wanting(sets: FaceSet[]): FaceTasks {
    return sets.flatMap(of => {
      const index = this.#index(of.id), all = index?.faces.filter(f => f.set === of.set).length ?? 0;
      return index && all && this.read(index, of.set).size * 2 < all ? [{ id: of.id, index, of }] : [];
    });
  }

  get state(): string {
    return this.#store.stateOf('face.describe');
  }

  #fresh() {
    const state = this.#store.stateOf('face.describe');
    if (state !== this.#state) {
      // A set described again replaces what was said of it before.
      const last = new Map((this.#store.results('face.describe', 'words') as FaceWords[]).map(w => [`${w.id}/${w.set}`, w]));
      this.#known = [...last.values()].flatMap(({ id, set, faces }) => {
        const index = this.#index(id);
        return index ? [{ sizes: sizesOf(index, set), words: new Map(faces.map(({ path, moods, shows }) => [path, { moods, shows }])) }] : [];
      });
      this.#state = state;
    }
    return this.#known;
  }
}

function sizesOf(index: Index, set: string): Sizes {
  const sizes: Sizes = new Map(), count = new Map<string, number>();
  for (const { set: of, name, path, box: [left, top, right, bottom] } of index.faces) {
    if (of !== set) continue;
    const n = (count.get(name) ?? 0) + 1;
    count.set(name, n);
    sizes.set(`${name}#${n}`, { path, size: [right - left, bottom - top] });
  }
  return sizes;
}

/** `same`: the faces both sets have in one proportion. `stray`: the share of the faces of one name that are not. */
function match(mine: Sizes, theirs: Sizes): { same: string[]; stray: number } {
  const both = [...mine.keys()].filter(key => theirs.has(key));
  if (both.length < Math.max(FEWEST, SHARED * Math.min(mine.size, theirs.size))) return { same: [], stray: 1 };
  const sides = (key: string) => [0, 1].map(side => [mine.get(key)!.size[side]!, theirs.get(key)!.size[side]!] as const);
  const scales = both.flatMap(sides).map(([a, b]) => a / b).sort((a, b) => a - b), scale = scales[scales.length >> 1]!;
  const same = both.filter(key => sides(key).every(([a, b]) => Math.abs(a - b * scale) <= Math.max(PIXELS * Math.max(1, scale), OFF * a)));
  return { same, stray: 1 - same.length / both.length };
}

/** Tool `faces.wanting`: the sets nobody has described, of those given. */
export const facesWantingTool = (book: FaceBook): Tool => ({ name: 'faces.wanting', version: 1, call: async ({ sets }: { sets: FaceSet[] }) => book.wanting(sets) });

/** Tool `faces.words`: what the faces of a set show, by the path of the layer. */
export const facesWordsTool = (book: FaceBook): Tool => ({
  name: 'faces.words',
  // Whoever asked before the faces were described has to ask again.
  get version() {
    return `1-${book.state}`;
  },
  call: async (of: FaceSet) => Object.fromEntries(book.wordsOf(of) ?? []),
});
