import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { hashOf, type Tool } from '#core';
import { Box, Mark, type Taken } from '#contracts';

/**
 * One spot marked on one picture of a library asset: a hand of a pose, the hilt of a sword. In pixels of the asset's
 * canvas, so it holds in every film that uses the asset. `box` is where the picture lay on the canvas when it was
 * marked: a picture cut again into another place has to be marked again.
 */
export const HandMark = Mark.omit({ what: true }).extend({
  card: z.string().min(1),
  box: Box,
  /** `user`: put or approved by the user, used in every film. `director`: what a director marked in a film, only offered to the user. */
  by: z.enum(['user', 'director']),
  at: z.string(),
});
export type HandMark = z.infer<typeof HandMark>;

type Spot = Pick<Mark, 'spot' | 'x' | 'y' | 'tilt'>;
type Cast = { need: { id: string }; asset: Taken }[];

const same = (a: Pick<HandMark, 'card' | 'picture' | 'spot'>, b: Pick<HandMark, 'card' | 'picture' | 'spot'>) => a.card === b.card && a.picture === b.picture && a.spot === b.spot;
const sameBox = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);

/**
 * The knowledge store `hands`: where things are held on every pose of every asset, marked once and kept for good
 * (BLUEPRINT 9.2). Its own database, `data/hands.sqlite`, so that no film and no cache ever wipes it.
 */
export class HandBook {
  #db: DatabaseSync;
  #marks: HandMark[];

  /** `:memory:` keeps nothing. */
  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec('CREATE TABLE IF NOT EXISTS marks(card TEXT NOT NULL, picture TEXT NOT NULL, spot TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(card, picture, spot)) WITHOUT ROWID');
    this.#marks = this.#db.prepare('SELECT data FROM marks ORDER BY card, picture, spot').all().map(row => HandMark.parse(JSON.parse(String(row.data))));
  }

  get state(): string {
    return hashOf(this.#marks.filter(m => m.by === 'user'));
  }

  /** Everything marked on one asset, the director's too. */
  of(card: string): HandMark[] {
    return this.#marks.filter(m => m.card === card);
  }

  /** What the user marked or approved on the pictures of a scene's cast, named as a plan names them. */
  forCast(cast: Cast): Mark[] {
    return cast.flatMap(({ need, asset }) => asset.pictures.flatMap(picture =>
      this.#marks.filter(m => m.by === 'user' && m.card === asset.card.id && m.picture === picture.name && sameBox(m.box, picture.box)).map(({ picture, spot, x, y, tilt }) => ({ what: need.id, picture, spot, x, y, tilt }))));
  }

  /** Marks spots on one picture, each replacing a spot of the same name. A director never moves what the user put. */
  put(asset: Taken, picture: string, spots: Spot[], by: HandMark['by']): void {
    const pose = asset.pictures.find(p => p.name === picture);
    if (!pose) throw Error(`"${asset.card.name}" không có hình "${picture}"`);
    const [left, top, right, bottom] = pose.box, off = spots.filter(s => s.x < left || s.x > right || s.y < top || s.y > bottom);
    if (off.length) throw Error(`${off.map(s => `"${s.spot}" (${s.x}, ${s.y})`).join(', ')} nằm ngoài hình, hình này từ (${left}, ${top}) tới (${right}, ${bottom})`);
    const marks = spots.map((s): HandMark => ({ card: asset.card.id, picture, spot: s.spot, x: Math.round(s.x), y: Math.round(s.y), tilt: ((Math.round(s.tilt) % 360) + 360) % 360, box: pose.box, by, at: new Date().toISOString() }));
    if (by === 'director') {
      const kept = marks.filter(m => this.#marks.some(o => o.by === 'user' && same(o, m) && sameBox(o.box, m.box)));
      if (kept.length) throw Error(`Người dùng đã đánh dấu ${kept.map(m => `"${m.spot}"`).join(', ')} trên hình này, chỗ đó dùng luôn được và không đổi được. Cần chỗ khác thì đặt tên khác`);
    }
    this.#write(marks, []);
  }

  /** The director's marks on one asset become the user's. */
  approve(card: string, spots: Pick<HandMark, 'picture' | 'spot'>[]): void {
    this.#write(this.#marks.filter(m => m.card === card && m.by === 'director' && spots.some(s => s.picture === m.picture && s.spot === m.spot)).map(m => ({ ...m, by: 'user', at: new Date().toISOString() })), []);
  }

  remove(card: string, picture: string, spot: string): void {
    this.#write([], [{ card, picture, spot }]);
  }

  close(): void {
    this.#db.close();
  }

  #write(put: HandMark[], gone: Pick<HandMark, 'card' | 'picture' | 'spot'>[]): void {
    const save = this.#db.prepare('INSERT OR REPLACE INTO marks(card, picture, spot, data) VALUES(?, ?, ?, ?)'), drop = this.#db.prepare('DELETE FROM marks WHERE card = ? AND picture = ? AND spot = ?');
    this.#db.exec('BEGIN');
    try {
      for (const m of gone) drop.run(m.card, m.picture, m.spot);
      for (const m of put) save.run(m.card, m.picture, m.spot, JSON.stringify(m));
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
    this.#marks = [...this.#marks.filter(o => !put.some(m => same(o, m)) && !gone.some(g => same(o, g))), ...put];
  }
}

/** Tool `hands.read`: the spots the user marked on the pictures of a scene's cast. */
export const handsReadTool = (book: HandBook): Tool => ({
  name: 'hands.read',
  // A spot marked later is for whoever asks after it.
  get version() {
    return `1-${book.state}`;
  },
  call: async ({ cast }: { cast: Cast }) => book.forCast(cast),
});

/** Tool `hands.mark`: keeps what a director marked, for the user to approve. Refuses to move a spot the user put. */
export const handsMarkTool = (book: HandBook): Tool => ({
  name: 'hands.mark',
  version: 1,
  call: async ({ asset, picture, spots }: { asset: Taken; picture: string; spots: Spot[] }) => book.put(asset, picture, spots, 'director'),
});
