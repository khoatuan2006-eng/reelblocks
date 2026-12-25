// The page where the user decides: who gets in, and what a click does.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Files, Store, type Step } from '#core';
import { openGateRoom } from '../apps/ui/server.ts';

const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-test-'))), said: unknown[] = [];
const room = await openGateRoom({ files, store: new Store(':memory:'), port: 0, now: { runner: { decide: (key, what) => void said.push([key, what]) }, film: 'f1', title: 'Thử', drawn: [] } });
after(() => room.close());
const { origin, searchParams } = new URL(room.door), port = Number(new URL(origin).port), cookie = `reelblocks=${searchParams.get('key')}`;

function ask(path: string, { method = 'GET', headers = {}, body = '' }: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; text: string; headers: Record<string, any> }> {
  return new Promise((ready, fail) => request({ host: '127.0.0.1', port, path, method, headers }, answer => {
    const parts: Buffer[] = [];
    answer.on('data', p => parts.push(p)).on('end', () => ready({ status: answer.statusCode!, text: Buffer.concat(parts).toString(), headers: answer.headers }));
  }).on('error', fail).end(body));
}
const click = (body: object, headers: Record<string, string> = {}, path = '/decide') => ask(path, { method: 'POST', body: JSON.stringify(body), headers: { cookie, origin, 'content-type': 'application/json', ...headers } });
const waiting: Step = { at: 'okStory', state: 'waiting', since: 5, gate: { key: 'k1', inputs: {}, block: 'gate.approve@1', given: { item: { needs: [], scenes: [] } }, directions: ['author'] } };

test('only the browser that was let in sees anything', async () => {
  for (const path of ['/', '/state', '/gate?key=k1', '/job?key=v1', '/log?key=v1', '/page.js', '/file/x']) assert.equal((await ask(path)).status, 403, path);
  assert.equal((await ask('/enter?key=sai')).status, 403);
  assert.equal((await ask('/', { headers: { cookie: 'reelblocks=sai' } })).status, 403);
  const inside = await ask(`/enter?key=${searchParams.get('key')}`);
  assert.deepEqual([inside.status, inside.headers.location], [302, '/']);
  assert.match(String(inside.headers['set-cookie']), /HttpOnly; SameSite=Strict/);
  const page = await ask('/', { headers: { cookie } });
  assert.deepEqual([page.status, /frame-ancestors 'none'/.test(page.headers['content-security-policy'])], [200, true]);
  // Every file one part of the page asks for is handed out.
  for (const file of ['page', 'dom', 'map', 'side', 'shows', 'gates', 'bell']) {
    const { status, text } = await ask(`/${file}.js`, { headers: { cookie } });
    assert.equal(status, 200, file);
    for (const [, other] of text.matchAll(/(?:from |Worker\()'\.?(\/[a-z]+\.js)'/g)) assert.equal((await ask(other!, { headers: { cookie } })).status, 200, other);
  }
  assert.equal((await ask('/state', { headers: { cookie, host: `evil.test:${port}` } })).status, 403, 'tên miền lạ trỏ về máy này');
});

test('a decision comes only from the page itself, once the work has stopped, and wakes the work', async () => {
  room.show([waiting], true);
  assert.match((await click({ key: 'k1', approve: null })).text, /Đang chạy dở/);
  room.show([waiting], false);
  assert.equal((await click({ key: 'k1', approve: null }, { origin: 'http://evil.test' })).status, 403);
  assert.equal((await click({ key: 'k1', approve: null }, { 'content-type': 'text/plain' })).status, 403);
  assert.equal((await click({ key: 'k1' })).status, 400);
  assert.equal((await click({ key: 'k1', sendBack: 'author', notes: [{ about: null, text: 'x', by: 'reviewer' }] })).status, 400, 'không được nhận là người khác');
  assert.deepEqual(said, []);

  const woken = room.decided();
  assert.equal((await click({ key: 'k1', sendBack: 'author', notes: [{ about: 'b1', text: 'Dài quá.' }] })).status, 200);
  await woken;
  assert.deepEqual(said, [['k1', { sendBack: 'author', notes: [{ by: 'user', about: 'b1', text: 'Dài quá.' }] }]]);
  assert.match((await click({ key: 'k1', approve: null })).text, /Đang chạy dở/, 'bấm hai lần thì lần sau không tính');
  room.show([{ at: 'cast', state: 'failed', error: 'mất mạng', since: 5 }], false);
  const again = room.decided();
  assert.equal((await click({}, {}, '/again')).status, 200);
  await again;
  assert.equal(said.length, 1);
});

test('knows when the user closed the page, and not before', async () => {
  let left = false;
  const leaving = room.left(300).then(() => (left = true));
  for (let i = 0; i < 8; i++) {
    await new Promise(r => setTimeout(r, 60));
    await ask('/state', { headers: { cookie } });
  }
  assert.equal(left, false, 'trang còn mở thì vẫn hỏi đều');
  const alive = setInterval(() => ask('/state'), 60);
  await leaving;
  clearInterval(alive);
});

test('shows what a gate was given, and plays a film from any place', async () => {
  const film = files.put(Buffer.from('0123456789'), 'mp4');
  room.show([waiting, { at: 'video', state: 'done', since: 6, key: 'v1', outputs: { video: { file: film } } }], false);
  const state = JSON.parse((await ask('/state', { headers: { cookie } })).text);
  assert.deepEqual(state.steps, [{ at: 'okStory', state: 'waiting', gate: 'k1', since: 5, tries: [] }, { at: 'video', state: 'done', key: 'v1', since: 6, tries: [] }]);
  assert.equal(JSON.parse((await ask('/gate?key=k1', { headers: { cookie } })).text).type, 'story');
  assert.equal((await ask('/gate?key=cũ'.replace('ũ', 'u'), { headers: { cookie } })).status, 404);
  const part = async (range: string) => { const got = await ask(`/file/${film}`, { headers: { cookie, range } }); return [got.status, got.text, got.headers['content-range']]; };
  assert.deepEqual(await part('bytes=2-4'), [206, '234', 'bytes 2-4/10']);
  assert.deepEqual(await part('bytes=7-'), [206, '789', 'bytes 7-9/10']);
  assert.deepEqual(await part('bytes=-2'), [206, '89', 'bytes 8-9/10']);
  assert.equal((await part('bytes=99-'))[0], 416);
  assert.equal((await ask('/file/..%2F..%2Fpackage.json', { headers: { cookie } })).status, 400);
});
