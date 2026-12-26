// The picture tools of asset.edit, through the real worker: small drawings with a dark outline, as the library has them.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createCanvas, loadImage, type SKRSContext2D as Context } from '@napi-rs/canvas';
import { Files } from '#core';
import { PsdWorkers, picturesColoursTool, picturesEditTool } from '#assets';
import type { Cutout, EditStep } from '#contracts';

const folder = mkdtempSync(join(tmpdir(), 'reelblocks-edit-')), files = new Files(folder), workers = new PsdWorkers(1);
after(() => {
  workers.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
const drawn = (name: string, box: Cutout['box'], w: number, h: number, draw: (ctx: Context) => void): Cutout => {
  const canvas = createCanvas(w, h);
  draw(canvas.getContext('2d'));
  return { name, picture: files.put(canvas.toBuffer('image/png'), 'png'), box };
};
/** A white ball with a dark outline, a blue eye and a red patch. It lies on its canvas at half its size, from 103 to 197 with its line. */
const ball = drawn('bóng', [100, 100, 200, 200], 200, 200, ctx => {
  const disc = (x: number, y: number, r: number, fill: string, line?: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) { ctx.lineWidth = line; ctx.strokeStyle = '#333333'; ctx.stroke(); }
  };
  disc(100, 100, 90, '#fffdf4', 8);
  disc(60, 70, 14, '#4080ff', 4);
  disc(140, 140, 12, '#e02020');
});
const edit = (steps: EditStep[], pictures = [ball]) => picturesEditTool({ workers, files }).call({ pictures, steps }) as Promise<Cutout[]>;
/** The colour of a picture at a place of its canvas. */
async function reader({ picture, box: [l, t, r, b] }: Cutout) {
  const image = await loadImage(files.pathOf(picture)), canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const at = (x: number, y: number) => {
    const px = Math.floor(((x - l) / (r - l)) * image.width), py = Math.floor(((y - t) / (b - t)) * image.height);
    return px < 0 || py < 0 || px >= image.width || py >= image.height ? [0, 0, 0, 0] : [...ctx.getImageData(px, py, 1, 1).data];
  };
  return { at, all: ctx.getImageData(0, 0, image.width, image.height).data };
}
const near = (got: number[], want: number[], what: string) => assert.ok(want.every((v, i) => Math.abs(v - got[i]!) <= 12), `${what}: ${got} thay vì ${want}`);

test('the main colours are told, the largest first', async () => {
  const colours = (await picturesColoursTool({ workers, files }).call({ pictures: [ball] })) as { hex: string; share: number }[];
  assert.match(colours[0]!.hex, /^#ff[c-f][0-9a-f]f[0-9a-f]$/);
  for (const hue of [/^#3[0-9a-f]3/, /^#4[0-9a-f]8[0-9a-f]f/, /^#e[0-9a-f]2/]) assert.ok(colours.some(c => hue.test(c.hex)), `${hue} trong ${colours.map(c => c.hex)}`);
});

test('a colour becomes another, nothing else does, and no light rim is left along the lines', async () => {
  const [black] = await edit([{ do: 'recolour', colours: [{ from: '#fffdf4', to: '#2c2a36' }, { from: '#333333', to: '#0e0d12' }], tolerance: 15, picture: null, within: null }]);
  assert.deepEqual(black!.box, [103, 103, 197, 197], 'cắt sát nét vẽ, chỗ nằm không đổi');
  const { at, all } = await reader(black!);
  near(at(150, 150), [44, 42, 54, 255], 'lông');
  near(at(130, 135), [64, 128, 255, 255], 'mắt giữ nguyên');
  near(at(170, 170), [224, 32, 32, 255], 'vệt đỏ giữ nguyên');
  let light = 0;
  for (let i = 0; i < all.length; i += 4) if (all[i + 3]! > 200 && Math.min(all[i]!, all[i + 1]!, all[i + 2]!) > 90) light++;
  assert.equal(light, 0, 'không còn điểm sáng nào của lông trắng');
});

test('a step may be kept to one picture and to one part of it', async () => {
  const step: EditStep = { do: 'recolour', colours: [{ from: '#fffdf4', to: '#00aa00' }], tolerance: 15, picture: 2, within: [100, 100, 150, 200] };
  const [one, two] = await edit([step], [ball, { ...ball, name: 'bóng 2' }]);
  assert.deepEqual(one, ball, 'hình khác không bị đụng');
  const { at } = await reader(two!);
  near(at(120, 160), [0, 170, 0, 255], 'nửa trái');
  near(at(175, 125), [255, 253, 244, 255], 'nửa phải');
});

test('a detail is cut away, or painted over, and the picture shrinks to what is left', async () => {
  const [gone] = await edit([{ do: 'erase', colours: ['#e02020'], tolerance: 15, picture: null, within: [160, 160, 180, 180], fill: null }]);
  assert.equal((await reader(gone!)).at(170, 170)[3], 0);
  const [over] = await edit([{ do: 'erase', colours: ['#e02020'], tolerance: 15, picture: null, within: [160, 160, 180, 180], fill: '#fffdf4' }]);
  near((await reader(over!)).at(170, 170), [255, 253, 244, 255], 'tô đè');
  const [half] = await edit([{ do: 'erase', colours: [], tolerance: 15, picture: null, within: [90, 90, 150, 210], fill: null }]);
  assert.ok(half!.box[0] >= 149 && half!.box[2] >= 196, String(half!.box));
});

test('another thing is laid over or under, where it was asked to be', async () => {
  const fish = drawn('cá', [0, 0, 40, 20], 80, 40, ctx => { ctx.fillStyle = '#ff8800'; ctx.fillRect(0, 0, 80, 40); });
  const add = (under: boolean): EditStep => ({ do: 'add', card: 'psd_' + '1'.repeat(20), source: 1, at: [200, 150], width: 60, tilt: 0, under, picture: null });
  const put = async (under: boolean) => (await picturesEditTool({ workers, files }).call({ pictures: [ball], steps: [{ ...add(under), art: fish }] }) as Cutout[])[0]!;
  const over = await put(false), under = await put(true);
  assert.deepEqual(over.box, [103, 103, 230, 197], 'khung nở ra vừa đủ');
  near((await reader(over)).at(180, 150), [255, 136, 0, 255], 'nằm trên');
  near((await reader(under)).at(180, 150), [255, 253, 244, 255], 'nằm dưới');
  near((await reader(under)).at(220, 150), [255, 136, 0, 255], 'phần ló ra');
});

test('a whole thing breaks into pieces that lie apart, the same way every time', async () => {
  const step: EditStep = { do: 'shatter', pieces: 6, picture: null }, [first] = await edit([step]), [again] = await edit([step]);
  assert.equal(first!.picture, again!.picture);
  const [l, t, r, b] = first!.box, image = await loadImage(files.pathOf(first!.picture)), canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
  assert.ok(r - l > 110 && b - t < 100, `mảnh nằm rải ngang: ${first!.box}`);
  assert.ok(Math.abs(b - 197) <= 2, 'vẫn nằm trên mặt sàn cũ');
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height), seen = new Uint8Array(image.width * image.height);
  let parts = 0;
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || data[i * 4 + 3]! < 120) continue;
    let size = 0;
    for (const stack = [i]; stack.length; ) {
      const p = stack.pop()!;
      if (seen[p] || data[p * 4 + 3]! < 120) continue;
      seen[p] = 1;
      size++;
      if (p % image.width) stack.push(p - 1);
      if ((p + 1) % image.width) stack.push(p + 1);
      if (p >= image.width) stack.push(p - image.width);
      if (p < seen.length - image.width) stack.push(p + image.width);
    }
    if (size > 60) parts++;
  }
  assert.ok(parts >= 3, `${parts} cụm rời nhau`);
});

test('steps that change nothing, or leave nothing, are refused and say why', async () => {
  await assert.rejects(edit([{ do: 'recolour', colours: [{ from: '#00ff00', to: '#000000' }], tolerance: 5, picture: null, within: null }]), /bước 1 không đổi được gì/);
  await assert.rejects(edit([{ do: 'erase', colours: [], tolerance: 15, picture: null, within: [0, 0, 300, 300], fill: null }]), /không còn gì/);
  await assert.rejects(edit([{ do: 'shatter', pieces: 6, picture: 3 }]), /không có hình số 3/);
});
