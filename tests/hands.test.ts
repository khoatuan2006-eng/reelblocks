// Where things are held, marked once on every pose and kept for every film.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Runner, Store } from '#core';
import type { Mark, SceneState } from '#contracts';
import { HandBook, handsMarkTool, handsReadTool } from '#knowledge';
import { openHandRoom } from '../apps/ui/hands-room.ts';
import sceneHands from '../blocks/scene.hands/block.ts';
import { files, pack, prop, role } from './helpers/stage.ts';

const hand = (x: number, y: number, tilt = 0) => [{ spot: 'tay', x, y, tilt }];

test('a hand the user marked is kept on disk, named by the asset, and handed to every scene that casts it', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'hands-')), 'hands.sqlite'), book = new HandBook(path);
  book.put(role, 'đứng', hand(200, 200), 'user');
  book.put(role, 'giơ tay', hand(250, 120, -90), 'user');
  book.close();
  const again = new HandBook(path);
  assert.deepEqual(again.forCast(pack.cast), [
    { what: 'lan', picture: 'đứng', spot: 'tay', x: 200, y: 200, tilt: 0 },
    { what: 'lan', picture: 'giơ tay', spot: 'tay', x: 250, y: 120, tilt: 270 },
  ]);
  // The same asset under another need in another film.
  assert.deepEqual(again.forCast([{ need: { id: 'co-gai' }, asset: role }]).map(m => m.what), ['co-gai', 'co-gai']);
  assert.throws(() => again.put(role, 'đứng', hand(600, 200), 'user'), /nằm ngoài hình/);
  assert.throws(() => again.put(role, 'ngồi', hand(150, 200), 'user'), /không có hình "ngồi"/);
});

test('what a director marks waits for the user, never moves what the user put, and is used once approved', () => {
  const book = new HandBook(':memory:');
  book.put(role, 'đứng', hand(200, 200), 'user');
  assert.throws(() => book.put(role, 'đứng', hand(120, 210), 'director'), /Người dùng đã đánh dấu "tay"/);
  book.put(role, 'giơ tay', hand(250, 120), 'director');
  assert.deepEqual(book.forCast(pack.cast).map(m => m.picture), ['đứng']);
  book.approve(role.card.id, [{ picture: 'giơ tay', spot: 'tay' }]);
  assert.deepEqual(book.forCast(pack.cast).map(m => m.picture), ['đứng', 'giơ tay']);
  book.remove(role.card.id, 'đứng', 'tay');
  assert.deepEqual(book.of(role.card.id).map(m => [m.picture, m.by]), [['giơ tay', 'user']]);
});

test('a picture cut again into another place of its canvas has to be marked again', () => {
  const book = new HandBook(':memory:');
  book.put(role, 'đứng', hand(200, 200), 'user');
  const moved = { ...role, pictures: role.pictures.map(p => (p.name === 'đứng' ? { ...p, box: [90, 100, 190, 300] as typeof p.box } : p)) };
  assert.deepEqual(book.forCast([{ need: { id: 'lan' }, asset: moved }]), []);
});

test('a scene starts from the hands the user marked, over whatever a director marked in the scene before', async () => {
  const book = new HandBook(':memory:'), runner = new Runner({ store: new Store(':memory:'), tools: [handsReadTool(book), handsMarkTool(book)], limits: {}, thinkerFor: () => assert.fail() });
  const guessed: Mark = { what: 'lan', picture: 'đứng', spot: 'tay', x: 120, y: 290, tilt: 0 }, other: Mark = { ...guessed, spot: 'lung' };
  const before: SceneState = { marks: [guessed, other], places: [{ place: 'phong', scene: 'S00', things: [] }] };
  book.put(role, 'đứng', hand(200, 200), 'user');
  const { state } = (await runner.run(sceneHands, { pack, before })).outputs;
  assert.deepEqual(state.marks.map(m => [m.spot, m.x]), [['lung', 120], ['tay', 200]]);
  assert.deepEqual(state.places, before.places);
  assert.deepEqual((await runner.run(sceneHands, { pack, before: null })).outputs.state, { marks: [{ ...guessed, x: 200, y: 200 }], places: [] });
});

test('the page marks by click what the user means, for this machine only, and shows no other file', async () => {
  const book = new HandBook(':memory:'), room = await openHandRoom({ book, files, assets: [{ name: 'Lan', kind: 'role', asset: role }, { name: 'Thư', kind: 'prop', asset: prop }], port: 0 });
  try {
    const door = new URL(room.door), base = door.origin, cookie = (await fetch(door, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0]!;
    assert.equal((await fetch(`${base}/assets`)).status, 403, 'không có mã thì không vào');
    const asked = (path: string, body?: object, origin = base) => fetch(`${base}${path}`, body ? { method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers: { cookie } });
    const shown = await (await asked('/assets')).json();
    assert.deepEqual(shown.map((a: { name: string; pictures: unknown[] }) => [a.name, a.pictures.length]), [['Lan', 2], ['Thư', 1]]);
    assert.equal((await asked(`/file/${role.pictures[0]!.picture}`)).status, 200);
    assert.equal((await asked(`/file/${room.door.length}.png`)).status, 404);
    const put = { card: role.card.id, picture: 'giơ tay', spot: 'tay-phai', x: 250.4, y: 120, tilt: 90 };
    assert.equal((await asked('/put', put, 'http://evil.example')).status, 403);
    assert.match((await (await asked('/put', { ...put, spot: 'Tay Phải' })).json()).error, /chữ thường không dấu/);
    const after = await (await asked('/put', put)).json();
    assert.deepEqual(after[0].marks.map((m: { spot: string; x: number; by: string }) => [m.spot, m.x, m.by]), [['tay-phai', 250, 'user']]);
    assert.deepEqual(book.forCast([{ need: { id: 'lan' }, asset: role }]).map(m => m.spot), ['tay-phai']);
    await asked('/remove', { card: role.card.id, picture: 'giơ tay', spot: 'tay-phai' });
    assert.deepEqual(book.of(role.card.id), []);
  } finally {
    room.close();
  }
});
