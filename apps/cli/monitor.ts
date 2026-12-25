// npm run monitor
// Shows films that were made, without running or changing anything (BLUEPRINT 6).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Files, Flow, Store } from '#core';
import { pastOf } from '../ui/past.ts';
import { openGateRoom } from '../ui/server.ts';
import { showUser } from './browser.ts';
import { shelf } from './shelf.ts';

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const store = new Store(fileURLToPath(root('data/reelblocks.sqlite'))), files = new Files(fileURLToPath(root('data/files')));
try {
  if (!store.films().length) {
    console.log('Chưa có phim nào để xem. Chỉ xem được phim đã chạy bằng lệnh film từ khi có màn hình này.');
    process.exit(0);
  }
  const past = pastOf(store, flow => new Flow(JSON.parse(readFileSync(root(`flows/${flow}.flow.json`), 'utf8')), shelf).drawn);
  const room = await openGateRoom({ files, store, past });
  showUser(room.door);
  console.log('Đã mở trong trình duyệt. Đóng trang thì lệnh tự dừng.');
  await room.left();
  room.close();
} finally {
  store.close();
}
