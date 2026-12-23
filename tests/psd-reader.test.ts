// Builds small PSD files with psd_tools and reads them back through the real worker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { openLibrary, PsdReader, psdReadTool } from '#assets';

const folder = mkdtempSync(join(tmpdir(), 'reelblocks-psd-'));
const BUILD = `
import sys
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
    p.append(layer(p, face(4), '表情_通用', top=30, left=100))
psd('nguoi_1761147326701.psd', person)
psd('canh.psd', lambda p: p.append(layer(p, Image.effect_noise((400, 300), 90).convert('RGB'), '图层 1')))
`;
const reader = new PsdReader();
before(() => {
  writeFileSync(join(folder, 'build.py'), BUILD);
  execFileSync('python', [join(folder, 'build.py'), folder], { stdio: ['ignore', 'ignore', 'inherit'] });
  writeFileSync(join(folder, 'hong.psd'), 'đây không phải PSD');
  writeFileSync(join(folder, 'rong.psd'), '');
  writeFileSync(join(folder, 'dang-do.psd'), readFileSync(join(folder, 'canh.psd')).subarray(0, 60_000));
});
after(() => {
  reader.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('names, boxes and the sample face survive the trip; its red guide frame does not', async () => {
  const tree = await reader.read('a', join(folder, 'nguoi_1761147326701.psd'));
  assert.ok('layers' in tree);
  assert.deepEqual(tree.canvas, [400, 300]);
  assert.deepEqual(tree.layers.map(l => [l.path, l.name, l.kind]), [['0', '动作', 'group'], ['0/0', '站立', 'pixel'], ['1', '表情_通用', 'pixel']]);
  assert.deepEqual(tree.layers[1]!.box, [40, 50, 140, 250]);
  assert.deepEqual(tree.layers[2]!.ink, [160, 80, 240, 140]);
});

test('a full layer reports whether it is solid and whether it is one plain colour', async () => {
  const tree = await reader.read('b', join(folder, 'canh.psd'));
  assert.ok('layers' in tree);
  assert.equal(tree.layers[0]!.opaque, 1);
  assert.equal(tree.layers[0]!.flat, false);
});

test('a damaged file is an answer that says why, and the worker keeps going', async () => {
  const why = async (name: string) => (await reader.read(name, join(folder, name)) as { error: string }).error;
  assert.equal(await why('hong.psd'), 'không phải file PSD');
  assert.equal(await why('rong.psd'), 'file rỗng, 0 byte');
  assert.match(await why('dang-do.psd'), /^file tải dở, có 0\.1 MB nhưng cần ít nhất 0\.\d MB$/);
  assert.ok('layers' in (await reader.read('d', join(folder, 'canh.psd'))));
});

test('the tool rereads a file only when it changed', async () => {
  const library = openLibrary(folder);
  assert.deepEqual(library.files.map(f => f.name).sort(), ['canh', 'dang-do', 'hong', 'nguoi', 'rong']);
  const file = library.files.find(f => f.name === 'canh')!;
  assert.equal(file.bytes, statSync(library.pathOf(file.id)).size);
  const cachePath = join(folder, 'trees.sqlite');
  const first = psdReadTool({ library, cachePath, workers: 1 });
  const tree = await first.call(file);
  first.close();
  // With a Python that cannot start, only the saved tree can answer.
  const second = psdReadTool({ library, cachePath, workers: 1, python: 'khong-co-python' });
  assert.deepEqual(await second.call(file), tree);
  await assert.rejects(second.call({ ...file, modified: file.modified + 1 }), /Bộ đọc PSD dừng/);
  second.close();
});
