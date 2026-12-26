import { DatabaseSync } from 'node:sqlite';

/** Lower case, with a space around every Chinese character, because the index would take a run of them as one word. */
const spaced = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\p{Script=Han}/gu, ' $& ');
/** Without marks, so that "thuỷ" finds "thủy" and "dao" finds "đao". */
const bare = (text: string): string => spaced(text).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const tokens = (text: string): string[] => text.match(/[\p{L}\p{N}]+/gu) ?? [];

/** Finds things by words, best match first (BLUEPRINT 11). `called` is what a thing is named, `about` the rest. */
export class WordIndex {
  #db = new DatabaseSync(':memory:');

  constructor(things: { id: string; called: string; about: string }[]) {
    this.#db.exec(`CREATE VIRTUAL TABLE things USING fts5(id UNINDEXED, called, about, bare, tokenize = "unicode61 remove_diacritics 0")`);
    const add = this.#db.prepare('INSERT INTO things VALUES(?, ?, ?, ?)');
    this.#db.exec('BEGIN');
    for (const t of things) add.run(t.id, spaced(t.called), spaced(t.about), bare(`${t.called} ${t.about}`));
    this.#db.exec('COMMIT');
  }

  /** Every phrase counts as a whole and by its single words, so a longer match ranks higher but none is needed. */
  find(phrases: string[]): string[] {
    const wanted = (column: string, text: (p: string) => string): string[] =>
      phrases.map(p => tokens(text(p))).filter(t => t.length).flatMap(t => [...new Set([t.join(' '), ...t])].map(q => `${column} : "${q}"`));
    const query = [...wanted('{called about}', spaced), ...wanted('bare', bare)].join(' OR ');
    if (!query) return [];
    return this.#db.prepare('SELECT id FROM things WHERE things MATCH ? ORDER BY bm25(things, 0, 4, 2, 1), id').all(query).map(r => String(r.id));
  }

  close(): void {
    this.#db.close();
  }
}
