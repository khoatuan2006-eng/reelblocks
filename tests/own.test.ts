// Pictures the user adds for what the library lacks: how a file from anywhere becomes something a scene can be staged with.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Files } from '#core';
import { Taken, type AssetNeed } from '#contracts';
import { ownAsset } from '#engine';

const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-test-')));
const need = (kind: 'prop' | 'place' | 'role'): AssetNeed => ({ id: 'bat', kind, name: 'Bát thuốc', looks: 'Bát gốm', usedBy: null, neededFor: [], quotes: [] });
/** A red square of 100 on a ground of 300 by 200. */
function drawn(ground: string | null, type: 'image/png' | 'image/jpeg' = 'image/png'): Buffer {
  const canvas = createCanvas(300, 200), ctx = canvas.getContext('2d');
  if (ground) (ctx.fillStyle = ground), ctx.fillRect(0, 0, 300, 200);
  ctx.fillStyle = '#d01010';
  ctx.fillRect(120, 60, 100, 100);
  return type === 'image/png' ? canvas.toBuffer('image/png') : canvas.toBuffer('image/jpeg');
}
async function pixels(name: string) {
  const image = await loadImage(files.pathOf(name)), canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return { width: image.width, height: image.height, at: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data] };
}

test('a thing on a clear ground, or on one of a single colour, is cut out of it', async () => {
  for (const bytes of [drawn(null), drawn('#ffffff'), drawn('#ffffff', 'image/jpeg')]) {
    const asset = Taken.parse(await ownAsset(files, need('prop'), bytes)), { width, height, at } = await pixels(asset.pictures[0]!.picture);
    assert.ok(Math.abs(width - 100) <= 4 && Math.abs(height - 100) <= 4, `${width} x ${height}`);
    assert.ok(at(50, 50)[0]! > 180 && at(50, 50)[3] === 255);
    assert.deepEqual([asset.card.kind, asset.canvas], ['prop', [width, height]]);
    assert.match(asset.card.id, /^own_/);
  }
});

test('a thing on a busy ground is refused, and so is what is no picture', async () => {
  const canvas = createCanvas(300, 200), ctx = canvas.getContext('2d');
  for (let x = 0; x < 300; x += 10) (ctx.fillStyle = x % 20 ? '#224466' : '#eecc88'), ctx.fillRect(x, 0, 10, 200);
  await assert.rejects(ownAsset(files, need('prop'), canvas.toBuffer('image/png')), /nền trong suốt hoặc nền một màu/);
  await assert.rejects(ownAsset(files, need('prop'), createCanvas(300, 200).toBuffer('image/png')), /trống/);
  await assert.rejects(ownAsset(files, need('prop'), Buffer.from('không phải ảnh')), /Không đọc được ảnh/);
  await assert.rejects(ownAsset(files, need('role'), drawn(null)), /nhân vật/);
});

test('a place is taken whole', async () => {
  const asset = Taken.parse(await ownAsset(files, need('place'), drawn('#ffffff')));
  assert.deepEqual([asset.card.kind, asset.canvas, asset.pictures[0]!.box], ['place', [300, 200], [0, 0, 300, 200]]);
});
