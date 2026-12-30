// Builds small PSD files with psd_tools and reads them back through the real worker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Files } from '#core';
import { openLibrary, psdDrawnTool, psdDrawTool, psdReadTool, PsdWorkers, type Drawn, type PsdTree } from '#assets';

const folder = mkdtempSync(join(tmpdir(), 'reelblocks-psd-'));
const BUILD = `
import os, sys
from PIL import Image, ImageDraw
from psd_tools import PSDImage
def psd(name, build):
    p = PSDImage.new('RGBA', (400, 300)); build(p); p.save(sys.argv[1] + '/' + name, encoding='gbk')
def layer(p, image, name, **at):
    l = p.create_pixel_layer(image, **at); l.name = name; return l  # the setter also writes the Unicode name real files carry
def face(width):
    im = Image.new('RGBA', (200, 160), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 199, 159], outline=(248, 0, 18, 255), width=width); d.rectangle([60, 50, 139, 109], fill=(20, 20, 20, 255)); return im
def person(p):
    g = p.create_group(name='动作'); g.append(layer(p, Image.new('RGBA', (100, 200), (90, 90, 90, 255)), '站立', top=50, left=40))
    hidden = layer(p, Image.new('RGBA', (60, 60), (0, 160, 0, 255)), '动作二', top=60, left=60); hidden.visible = False; g.append(hidden)
    g.append(layer(p, Image.new('RGBA', (60, 60), (0, 0, 0, 0)), 'trống', top=60, left=60))
    p.append(layer(p, face(4), '表情_通用', top=30, left=100))
psd('nguoi_1761147326701.psd', person)
psd('canh.psd', lambda p: p.append(layer(p, Image.effect_noise((400, 300), 90).convert('RGB'), '图层 1')))
def head(p, extra):
    def pixel(name, draw):
        im = Image.new('RGBA', (400, 300), (0, 0, 0, 0)); draw(ImageDraw.Draw(im)); p.append(layer(p, im, name))
    black, skin = (20, 20, 20, 255), (250, 225, 210, 255)
    def body(d):
        d.ellipse([120, 60, 280, 260], fill=skin, outline=black, width=4); d.pieslice([115, 50, 285, 200], 180, 360, fill=(90, 50, 30, 255), outline=black, width=4); extra(d, black)
    pixel('站立', body)
    pixel('微笑', lambda d: (d.ellipse([160, 145, 175, 170], fill=black), d.ellipse([225, 145, 240, 170], fill=black), d.arc([180, 185, 220, 215], 20, 160, fill=black, width=4)))
sys.argv[1] = sys.argv[1] + '-dau'; os.mkdir(sys.argv[1])
psd('tron.psd', lambda p: head(p, lambda d, ink: d.line([170, 60, 165, 135], fill=ink, width=4)))  # a strand of hair
psd('mat.psd', lambda p: head(p, lambda d, ink: d.ellipse([185, 150, 203, 164], fill=ink)))
psd('mieng.psd', lambda p: head(p, lambda d, ink: d.line([120, 195, 280, 200], fill=ink, width=6)))  # runs into the outline
`;
const workers = new PsdWorkers(1);
const read = (name: string) => workers.ask<PsdTree>({ do: 'read', id: name, path: join(folder, name) });
before(() => {
  writeFileSync(join(folder, 'build.py'), BUILD);
  execFileSync('python', [join(folder, 'build.py'), folder], { stdio: ['ignore', 'ignore', 'inherit'] });
  writeFileSync(join(folder, 'hong.psd'), 'đây không phải PSD');
  writeFileSync(join(folder, 'rong.psd'), '');
  writeFileSync(join(folder, 'dang-do.psd'), readFileSync(join(folder, 'canh.psd')).subarray(0, 60_000));
});
after(() => {
  workers.close();
  rmSync(`${folder}-dau`, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('names, boxes and the sample face survive the trip; its red guide frame does not', async () => {
  const tree = await read('nguoi_1761147326701.psd');
  assert.ok('layers' in tree);
  assert.deepEqual(tree.canvas, [400, 300]);
  assert.deepEqual(tree.layers.map(l => [l.path, l.name, l.kind]), [['0', '动作', 'group'], ['0/0', '站立', 'pixel'], ['0/1', '动作二', 'pixel'], ['0/2', 'trống', 'pixel'], ['1', '表情_通用', 'pixel']]);
  assert.deepEqual(tree.layers[1]!.box, [40, 50, 140, 250]);
  assert.deepEqual(tree.layers[4]!.ink, [160, 80, 240, 140]);
});

test('a full layer reports whether it is solid and whether it is one plain colour', async () => {
  const tree = await read('canh.psd');
  assert.ok('layers' in tree);
  assert.equal(tree.layers[0]!.opaque, 1);
  assert.equal(tree.layers[0]!.flat, false);
});

test('a damaged file is an answer that says why, and the worker keeps going', async () => {
  const why = async (name: string) => (await read(name) as { error: string }).error;
  assert.equal(await why('hong.psd'), 'không phải file PSD');
  assert.equal(await why('rong.psd'), 'file rỗng, 0 byte');
  assert.match(await why('dang-do.psd'), /^file tải dở, có 0\.1 MB nhưng cần ít nhất 0\.\d MB$/);
  assert.ok('layers' in (await read('canh.psd')));
});

test('a file belongs to the group that was being uploaded at the time in its name', () => {
  const root = mkdtempSync(join(tmpdir(), 'nhom-'));
  for (const name of ['白猫_1000000000005.psd', '茶杯_1000000000010.psd', 'nhãn_1000000000020.psd', 'không giờ.psd', 'sớm_1000000000001.psd']) writeFileSync(join(root, name), 'x');
  const { files, groupOf } = openLibrary(root, [{ from: 1000000000005, group: 'động vật' }, { from: 1000000000010, group: 'đồ vật' }, { from: 1000000000020, group: null }]);
  assert.deepEqual(Object.fromEntries(files.map(f => [f.name, groupOf(f.id)])), { '白猫': 'động vật', '茶杯': 'đồ vật', 'nhãn': undefined, 'không giờ': undefined, 'sớm': undefined });
  rmSync(root, { recursive: true, force: true });
});

test('the tool rereads a file only when it changed', async () => {
  const library = openLibrary(folder);
  assert.deepEqual(library.files.map(f => f.name).sort(), ['canh', 'dang-do', 'hong', 'nguoi', 'rong']);
  const file = library.files.find(f => f.name === 'canh')!;
  assert.equal(file.bytes, statSync(library.pathOf(file.id)).size);
  const cachePath = join(folder, 'trees.sqlite');
  const first = psdReadTool({ library, cachePath, workers });
  const tree = await first.call(file);
  first.close();
  // With a Python that cannot start, only the saved tree can answer.
  const second = psdReadTool({ library, cachePath, workers: new PsdWorkers(1, 'khong-co-python') });
  assert.deepEqual(await second.call(file), tree);
  await assert.rejects(second.call({ ...file, modified: file.modified + 1 }), /Tiến trình Python dừng/);
  second.close();
});

test('a cell shows its layers one over the other, hidden ones too, without the guide frame', async () => {
  const library = openLibrary(folder), files = new Files(join(folder, 'anh'));
  const id = library.files.find(f => f.name === 'nguoi')!.id;
  const at = (path: string, shift: [number, number] = [0, 0]) => ({ path, shift });
  const drawn = (await psdDrawTool({ library, workers, files }).call({
    id,
    width: 300,
    height: 100,
    cells: [
      { n: 1, at: [0, 0, 100, 100], layers: [at('0/0'), at('1', [20, 10])], crop: [120, 70, 320, 270] },
      { n: 2, at: [100, 0, 200, 100], layers: [at('0/1')], crop: null },
      { n: 3, at: [200, 0, 300, 100], layers: [at('0/2')], crop: null },
    ],
  })) as Drawn;
  assert.deepEqual(drawn.blank, [3], 'ô không có điểm ảnh nào phải được báo');
  // The face, moved to x 180..260 and y 90..150; the pose ending at x 140; nothing; where the guide frame ran, x 120..123; the hidden layer.
  const spots = [[48, 26], [7, 84], [91, 46], [5, 46], [150, 60]];
  const LOOK = `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); print(json.dumps([im.size, [im.getpixel(tuple(p)) for p in json.loads(sys.argv[2])]]))`;
  const [size, colours] = JSON.parse(execFileSync('python', ['-I', '-c', LOOK, files.pathOf(drawn.file), JSON.stringify(spots)], { encoding: 'utf8' }));
  assert.deepEqual(size, [300, 100]);
  const near = (got: number[], want: number[]) => got.every((v, i) => Math.abs(v - want[i]!) < 25);
  for (const [i, want] of [[20, 20, 20], [90, 90, 90], [153, 170, 187], [90, 90, 90], [0, 160, 0]].entries()) {
    assert.ok(near(colours[i], want), `điểm ${spots[i]}: cần ${want}, nhận ${colours[i]}`);
  }
});

test('a bare head is told from one with an eye or a mouth of its own, and hair does not count', async () => {
  const library = openLibrary(`${folder}-dau`), ask = (name: string, path: string, shift: [number, number] = [0, 0]) =>
    psdDrawnTool({ library, workers }).call({ id: library.files.find(f => f.name === name)!.id, body: '0', face: { path, shift, box: [160, 145, 241, 216] } });
  assert.deepEqual([await ask('tron', '1'), await ask('mat', '1'), await ask('mieng', '1')], [false, true, true]);
  await assert.rejects(ask('tron', '9'), /Không đo được đầu/);
});
