// Where a thing may be held, found from the pixels of a picture, so that whoever marks a hand only picks a number.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import type { Box, Taken } from '#contracts';
import { gripsOf } from '#engine';
import { files } from './helpers/stage.ts';

const SKIN = '#f2c9a0';
const card = (kind: 'character' | 'prop') => ({ id: `psd_${'e'.repeat(20)}`, file: 'x', fileName: 'x', kind, name: 'x', looks: 'x', era: 'x', art: 'x', knownAs: [], words: [], layers: [], seen: [], poses: 0, faces: 0, faceSets: [], faceSource: null });

/** A body 400 by 900 with a head at (200, 150), arms ending in skin-coloured hands where asked. */
function body(hands: [number, number][]): Buffer {
  const c = createCanvas(400, 900), x = c.getContext('2d');
  x.fillStyle = '#334155', x.fillRect(140, 220, 120, 340), x.fillRect(160, 560, 80, 340);
  x.lineWidth = 30, x.strokeStyle = '#334155', x.lineCap = 'round';
  for (const [hx, hy] of hands) x.beginPath(), x.moveTo(hx < 200 ? 150 : 250, 240), x.lineTo(hx, hy), x.stroke();
  x.fillStyle = SKIN;
  for (const [hx, hy] of hands) x.beginPath(), x.arc(hx, hy, 18, 0, 7), x.fill();
  x.beginPath(), x.arc(200, 150, 62, 0, 7), x.fill();
  return c.toBuffer('image/png');
}
const role = (pictures: [string, [number, number][]][]): Taken => ({
  card: card('character'), canvas: [400, 900], worn: [],
  pictures: pictures.map(([name, hands]) => ({ name, picture: files.put(body(hands), 'png'), box: [0, 0, 400, 900] as Box })),
  faces: [{ name: 'mặt', picture: files.put(createCanvas(140, 140).toBuffer('image/png'), 'png'), box: [130, 82, 270, 222], set: 'chính' }],
}) as never;

test('on a role the hands are among the points, each on its side of the picture, and so is the chest', async () => {
  const lan = role([['buông', [[110, 500], [290, 500]]], ['giơ', [[110, 500], [330, 80]]], ['chỉ', [[110, 500], [385, 330]]]]);
  for (const { name } of lan.pictures) {
    const grips = await gripsOf(files, lan, name);
    const near = (hx: number, hy: number) => grips.filter(g => g.kind === 'tay' && Math.hypot(g.x - hx, g.y - hy) < 16);
    const own = name === 'buông' ? [[110, 500], [290, 500]] : name === 'giơ' ? [[110, 500], [330, 80]] : [[110, 500], [385, 330]];
    for (const [hx, hy] of own) assert.ok(near(hx!, hy!).length, `${name}: không có điểm nào ở bàn tay (${hx}, ${hy}): ${JSON.stringify(grips)}`);
    assert.ok(near(own[1]![0]!, own[1]![1]!).every(g => g.side === 'phải') && near(110, 500).every(g => g.side === 'trái'));
    assert.ok(grips.some(g => g.kind === 'ngực' && g.y > 222 && g.y < 420), 'có điểm giữa ngực');
    assert.ok(grips.every(g => g.y < 720), 'không có điểm ở chân');
    assert.deepEqual(grips.map(g => g.n), grips.map((_, i) => i + 1));
  }
});

test('on a prop the points run along its longer side, each pointing to the end further away', async () => {
  const c = createCanvas(90, 420), x = c.getContext('2d');
  x.fillStyle = '#ccd', x.fillRect(32, 10, 26, 290), x.fillStyle = '#741', x.fillRect(35, 300, 20, 110);
  const sword: Taken = { card: card('prop'), canvas: [90, 420], pictures: [{ name: 'kiếm', picture: files.put(c.toBuffer('image/png'), 'png'), box: [0, 0, 90, 420] }], faces: [], worn: [] } as never;
  const grips = await gripsOf(files, sword, 'kiếm');
  assert.ok(grips.length >= 7 && grips.every(g => g.kind === 'vật' && Math.abs(g.x - 45) < 4));
  const hilt = grips.reduce((a, b) => (Math.abs(b.y - 356) < Math.abs(a.y - 356) ? b : a));
  assert.ok(Math.abs(hilt.y - 356) < 22, `điểm gần cán nhất ở y ${hilt.y}`);
  assert.equal(hilt.tilt, 0, 'từ cán, kiếm chĩa lên');
  assert.equal(grips.find(g => g.y < 100)!.tilt, 180, 'từ mũi, kiếm chĩa xuống');
});
