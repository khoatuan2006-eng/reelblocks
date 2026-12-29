import { z } from 'zod';
import { hashOf, type Part, type Tool } from '#core';
import type { AssetNeed, LibraryFile, Shape } from '#contracts';
import type { Meanings } from './meanings.ts';
import type { AssetShelf } from './shelf.ts';

const MOST = 10;
/** What may play each kind of need. An animal in three poses is a sheet. */
export const PLAYS: Record<AssetNeed['kind'], Shape[]> = { role: ['character', 'sheet', 'single', 'merged'], place: ['scene', 'merged'], prop: ['sheet', 'single', 'merged'] };
const SHAPES: Record<Shape, string> = { character: 'nhân vật nhiều lớp', scene: 'cảnh nền', sheet: 'nhiều món rời', single: 'một món', merged: 'tranh liền một lớp', empty: 'rỗng' };

/**
 * The knowledge store `library`: every file by its name, which is all that is known of most of them (BLUEPRINT 11).
 * Found by meaning, because a name may be in another language than the question.
 */
export class LibraryNames {
  /** Changes when files were added or taken away, or when another model does the finding. */
  readonly state: string;
  #files: ReadonlyMap<string, LibraryFile>;
  #shelf: AssetShelf;
  #meanings: Meanings;
  /** "戒指，手表，U盘" names three things, so each counts by itself. */
  #things: string[];
  #bearers = new Map<string, LibraryFile[]>();

  constructor(files: readonly LibraryFile[], shelf: AssetShelf, meanings: Meanings) {
    this.#files = new Map(files.map(f => [f.id, f]));
    this.#shelf = shelf;
    this.#meanings = meanings;
    for (const file of files) for (const thing of thingsIn(file.name)) this.#bearers.set(thing, [...(this.#bearers.get(thing) ?? []), file]);
    this.#things = [...this.#bearers.keys()];
    this.state = hashOf([meanings.id, files.map(f => [f.id, f.modified])]);
  }

  file(id: string): Found | undefined {
    const file = this.#files.get(id);
    return file && { file, described: this.#shelf.described(file) };
  }

  /** For each question the files whose names come nearest, best first. One that was opened has to be sound and of a fitting shape. */
  async near(questions: readonly string[], kind: AssetNeed['kind'], most = MOST): Promise<{ file: LibraryFile; shape: Shape | undefined }[][]> {
    return (await this.#meanings.near(questions, this.#things)).map(near => {
      const found = new Map<string, { file: LibraryFile; shape: Shape | undefined }>();
      for (const thing of [...near.keys()].sort((a, b) => near[b]! - near[a]!)) {
        for (const file of this.#bearers.get(this.#things[thing]!)!) {
          // The library holds copies of files.
          const copy = `${file.name}/${file.bytes}`;
          if (found.has(copy)) continue;
          const index = this.#shelf.opened(file.id), shape = index?.status === 'ok' ? index.shape : undefined;
          if (index && !(shape && PLAYS[kind].includes(shape))) continue;
          found.set(copy, { file, shape });
          if (found.size === most) return [...found.values()];
        }
      }
      return [...found.values()];
    });
  }
}

/** Numbers at the end only tell files of one name apart: "厨房2", "手枪 (1)". */
export const thingsIn = (name: string): string[] => {
  const things = name.normalize('NFC').split(/[，,、。;；|]+/).map(t => t.replace(/\s*[(（]?\d+[)）]?\s*$/, '').trim()).filter(Boolean);
  return things.length ? [...new Set(things)] : [name];
};

/** Tool `library.search`. */
export const librarySearchTool = (names: LibraryNames): Tool => ({
  name: 'library.search',
  version: `1-${names.state.slice(0, 16)}`,
  offer: {
    about: `Tìm file trong kho tranh theo nghĩa của tên file. Mỗi câu trong "ask" cho ra ${MOST} file có tên gần nghĩa nhất, sát nhất đứng đầu. Luôn có kết quả, kể cả khi kho không có thứ đó, nên hãy đọc tên rồi tự xét.`,
    input: z.object({
      need: z.string().describe('Mã của thứ đang tìm'),
      kind: z.enum(['role', 'place', 'prop']).describe('role: người, con vật. place: nơi chốn. prop: đồ vật'),
      ask: z.array(z.string().trim().min(1)).min(1).max(6).describe('Các cách gọi thứ đó, bằng thứ tiếng nào cũng được. Mỗi cách một cụm ngắn như một tên file'),
    }),
  },
  async call({ need, kind, ask }: { need: string; kind: AssetNeed['kind']; ask: string[] }): Promise<Part[]> {
    const told = new Set<string>();
    const lines = (await names.near(ask, kind)).flatMap((found, i) => {
      const fresh = found.filter(f => !told.has(f.file.id));
      for (const f of fresh) told.add(f.file.id);
      return [`«${ask[i]}»${fresh.length ? '' : ' không ra thêm file nào'}`, ...fresh.map(({ file, shape }) => `- ${file.id} ${file.name} [${shape ? SHAPES[shape] : 'chưa mở'}]`)];
    });
    return [{ text: [`Tìm cho ${need}:`, ...lines].join('\n') }];
  },
});

/** What `library.file` answers: the file, and whether it has cards already, whoever wrote them. */
export interface Found {
  file: LibraryFile;
  described: boolean;
}

/** Tool `library.file`, for the code of blocks: the file with this id, or null. */
export const libraryFileTool = (names: LibraryNames): Tool => ({
  name: 'library.file',
  version: 2,
  call: async ({ id }: { id: string }): Promise<Found | null> => names.file(id) ?? null,
});
