// npm run hands                        mark where things are held on the roles and props of the films made so far
// npm run hands -- <card ids>          only these assets, by the ids of their cards (psd_…, or psd_…#7 for one item of a sheet)
// npm run hands -- sheet [<card ids>]  draw every pose with its marks into data/hands/, to look over without the page
// What is marked once is used in every film after (BLUEPRINT 9.2). Spends nothing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { CastingLock, Taken } from '#contracts';
import { openHandRoom, type Marking } from '../ui/hands-room.ts';
import { showUser } from './browser.ts';
import { drawHandSheet } from './hand-sheet.ts';
import { openServices, type Services } from './services.ts';

const { positionals } = parseArgs({ allowPositionals: true });
const sheet = positionals[0] === 'sheet', cards = sheet ? positionals.slice(1) : positionals;
if (cards.some(c => !/^(psd_[0-9a-f]{20}(#\d+)?|gen_[0-9a-f]{64}|own_[0-9a-f]{64})$/.test(c))) throw Error('Cách dùng: npm run hands [-- sheet] [-- <mã thẻ psd_… hay psd_…#7>]');

const services = await openServices();
try {
  const assets = await chosen(services, cards);
  if (!assets.length) throw Error(cards.length ? 'Không mở được tài nguyên nào trong số đó.' : 'Chưa có phim nào chọn vai hay đồ vật. Ghi mã thẻ, như npm run hands -- psd_…');
  if (sheet) {
    const folder = fileURLToPath(new URL('../../data/hands/', import.meta.url));
    mkdirSync(folder, { recursive: true });
    for (const { name, asset } of assets) {
      const path = `${folder}${asset.card.id.replace('#', '-')}.png`;
      writeFileSync(path, await drawHandSheet(services.files, asset, services.hands.of(asset.card.id)));
      console.log(`${name}: ${path}`);
    }
  } else {
    const room = await openHandRoom({ book: services.hands, files: services.files, assets });
    showUser(room.door);
    console.log(`Đã mở trang đánh dấu cho ${assets.length} tài nguyên. Đóng trang thì lệnh tự dừng.`);
    await room.left();
    room.close();
  }
} finally {
  services.close();
}

/** The assets named, or else every role and prop the films so far were cast with, the latest first. */
async function chosen({ runner, store }: Services, cards: string[]): Promise<Marking[]> {
  const cast = (store.results('face.tell', 'casting') as CastingLock[]).reverse().flatMap(c => c.choices).flatMap(c => (c.asset && c.need.kind !== 'place' ? [{ name: c.need.name, kind: c.need.kind, asset: c.asset }] : []));
  const once = cast.filter((one, i) => cast.findIndex(o => o.asset.card.id === one.asset.card.id) === i);
  if (!cards.length) return once;
  return Promise.all(cards.map(async card => once.find(o => o.asset.card.id === card) ?? (async () => {
    const asset = await runner.tool<Taken>('assets.cut', { card, faces: null });
    return { name: asset.card.name, kind: asset.card.kind === 'character' ? 'role' : 'prop', asset } satisfies Marking;
  })()));
}
