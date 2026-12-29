import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname } from 'node:path';
import { z } from 'zod';
import type { Drawn, Files, Runner, Step, Store, WorkDesk } from '#core';
import { historyOf, jobOf, logOf, type Past, takenBy } from './past.ts';

export const GATE_PORT = 4311;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac' };
const PAGE = ['/index.html', '/page.css', '/page.js', '/dom.js', '/beat.js', '/bell.js', '/map.js', '/side.js', '/shows.js', '/gates.js', '/own.js'];

const Said = z.union([
  z.strictObject({ key: z.string(), approve: z.record(z.string(), z.unknown()).nullable() }),
  z.strictObject({ key: z.string(), sendBack: z.string(), notes: z.array(z.strictObject({ about: z.string().nullable(), text: z.string() })) }),
]);

/** The one place where the user decides, open to the user's browser only (BLUEPRINT 6 and 19.5). */
export interface GateRoom {
  /** Lets a browser in. It is handed to the browser and nowhere else: not printed, not logged, not given to an IDE. */
  readonly door: string;
  /** What the page shows. */
  show(steps: Step[], running: boolean): void;
  /** Resolves when the user decided something, or asks to try again. */
  decided(): Promise<void>;
  /** Resolves when the user closed the page, that is when it has asked for nothing for `quiet` ms. */
  left(quiet?: number): Promise<void>;
  close(): void;
}

/** Pictures the user adds for what the library lacks. */
export interface OwnPictures {
  /** The picture added for each need. */
  added(): Map<string, string>;
  /** Null takes it back. */
  add(need: string, bytes: Uint8Array | null): Promise<void>;
}

/** The largest picture that is taken, in bytes. */
const LARGEST = 40 * 2 ** 20;

export interface RoomOptions {
  files: Files;
  store: Store;
  port?: number;
  /** A film at work. Without it the room only shows films of before, and nothing can be decided. */
  now?: { runner: Pick<Runner, 'decide'>; film: string; title: string; drawn: Drawn[]; desk?: Pick<WorkDesk, 'presence'>; called?: boolean; pictures?: OwnPictures };
  past?: Past;
}

export async function openGateRoom({ files, store, port = GATE_PORT, now, past }: RoomOptions): Promise<GateRoom> {
  const secret = randomBytes(24).toString('base64url');
  let state: { steps: Step[]; running: boolean } = { steps: [], running: true }, wake = () => {}, asked = 0, choices: { need: { id: string; name: string; kind: string; looks: string }; asset: unknown }[] = [];
  /** What the library has nothing for, also once the user gave a picture of it. */
  const missing = () => {
    const added = now?.pictures?.added() ?? new Map<string, string>();
    return now?.pictures ? choices.filter(c => !c.asset || added.has(c.need.id)).map(({ need: { id, name, kind, looks } }) => ({ need: id, name, kind, looks, picture: added.get(id) ?? null })) : [];
  };
  const isUser = (request: IncomingMessage) => same(/(?:^|; )reelblocks=([^;]+)/.exec(request.headers.cookie ?? '')?.[1] ?? '', secret);
  const send = (response: ServerResponse, status: number, data: unknown) => response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data));

  const server: Server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1'), path = url.pathname === '/' ? '/index.html' : url.pathname, host = request.headers.host;
    // A page elsewhere may point its own name at this machine. It is not let in under that name.
    if (host !== `127.0.0.1:${(server.address() as { port: number }).port}`) return send(response, 403, { error: 'chỉ nhận từ máy này' });
    if (path === '/enter') {
      if (!same(url.searchParams.get('key') ?? '', secret)) return send(response, 403, { error: 'mã không đúng' });
      return response.writeHead(302, { 'set-cookie': `reelblocks=${secret}; HttpOnly; SameSite=Strict; Path=/`, location: '/' }).end();
    }
    if (!isUser(request)) return send(response, 403, { error: 'Trang này chỉ mở từ cửa sổ mà lệnh tự bật lên.' });
    asked = Date.now();
    try {
      if (request.method === 'GET') {
        const key = url.searchParams.get('key') ?? '', after = Number(url.searchParams.get('after') ?? 0);
        if (path === '/state' && past) return send(response, 200, { past: true, running: false, films: past.films(), ...past.film(url.searchParams.get('film')) });
        if (path === '/state' && now) {
          const tries = historyOf(store, now.film);
          const steps = state.steps.map(({ at, state, error, gate, key, since }) => ({ at, state, error, key, since, gate: gate?.key, ms: takenBy(store, state, key), tries: tries.get(at) ?? [] }));
          return send(response, 200, { running: state.running, title: now.title, drawn: now.drawn, steps, missing: missing(), ide: now.desk && { ...now.desk.presence(), called: now.called } });
        }
        if (path === '/job') {
          const job = jobOf(store, key);
          return job ? send(response, 200, job) : send(response, 404, { error: 'Sổ không có việc này.' });
        }
        if (path === '/log') return send(response, 200, logOf(store, key, after));
        if (path === '/gate') {
          const step = state.steps.find(s => s.gate?.key === url.searchParams.get('key'));
          return step ? send(response, 200, { ...step.gate, at: step.at, state: step.state, type: typeOf(step.gate!.given.item) }) : send(response, 404, { error: 'Cổng này không còn. Nội dung vừa đổi.' });
        }
        if (path.startsWith('/file/')) return stream(files.pathOf(path.slice(6)), request, response);
        if (PAGE.includes(path)) return response.writeHead(200, { 'content-type': `${TYPES[extname(path)]}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" }).end(readFileSync(new URL(`.${path}`, import.meta.url)));
      }
      if (request.method === 'POST' && (path === '/decide' || path === '/again')) {
        if (!now) return send(response, 403, { error: 'Đang xem phim cũ, không quyết định gì ở đây được.' });
        if (!request.headers['content-type']?.startsWith('application/json') || request.headers.origin !== `http://${host}`) return send(response, 403, { error: 'chỉ nhận từ trang duyệt' });
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        if (state.running) throw Error('Đang chạy dở, hãy đợi vài giây rồi bấm lại');
        const said = path === '/decide' ? Said.parse(JSON.parse(Buffer.concat(chunks).toString('utf8'))) : null;
        if (said) {
          const step = state.steps.find(s => s.gate?.key === said.key);
          if (!step?.gate) return send(response, 409, { error: 'Nội dung đã thay đổi. Hãy mở lại bản đang chờ duyệt.' });
          if ('approve' in said && step.state === 'done' && typeOf(step.gate.given.item) === 'scene') {
            return send(response, 200, { ok: true });
          }
        }
        if (said) now.runner.decide(said.key, 'approve' in said ? { approve: said.approve } : { sendBack: said.sendBack, notes: said.notes.map(n => ({ ...n, by: 'user' as const })) });
        state.running = true;
        wake();
        return send(response, 200, { ok: true });
      }
      if (request.method === 'POST' && path === '/picture') {
        const need = url.searchParams.get('need') ?? '', one = missing().find(m => m.need === need);
        if (request.headers.origin !== `http://${host}` || !request.headers['content-type']?.startsWith('image/')) return send(response, 403, { error: 'Hãy chọn một file ảnh.' });
        if (!one) throw Error('Phim không thiếu món này.');
        if (one.kind === 'role') throw Error('Chưa nhận ảnh cho nhân vật, vì nhân vật cần nhiều dáng và nét mặt.');
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of request) {
          if ((size += (chunk as Buffer).length) > LARGEST) throw Error(`Ảnh lớn quá, tối đa ${LARGEST / 2 ** 20} MB.`);
          chunks.push(chunk as Buffer);
        }
        await now!.pictures!.add(need, size ? Buffer.concat(chunks) : null);
        // While something is at work it is heard of between two scenes.
        if (!state.running) (state.running = true), wake();
        return send(response, 200, { ok: true });
      }
      send(response, 404, { error: `không có ${path}` });
    } catch (error) {
      send(response, 400, { error: error instanceof z.ZodError ? 'yêu cầu không đúng dạng' : (error as Error).message });
    }
  });
  await new Promise<void>((ready, fail) => server.once('error', (error: NodeJS.ErrnoException) => fail(error.code === 'EADDRINUSE' ? Error(`Cổng ${port} đang bận: có một lệnh film hay monitor khác đang chạy. Dừng lệnh đó rồi chạy lại.`) : error)).listen(port, '127.0.0.1', ready));
  return {
    door: `http://127.0.0.1:${(server.address() as { port: number }).port}/enter?key=${secret}`,
    show(steps, running) {
      state = { steps, running };
      choices = (steps.find(s => s.at === 'join' && s.state === 'done')?.outputs as { casting?: { choices: typeof choices } } | undefined)?.casting?.choices ?? choices;
    },
    decided: () => new Promise(ready => (wake = ready)),
    left(quiet = 10_000) {
      asked = Date.now();
      return new Promise(ready => {
        const watch = setInterval(() => Date.now() - asked >= quiet && (clearInterval(watch), ready()), quiet / 10).unref();
      });
    },
    close: () => (server.closeAllConnections(), void server.close()),
  };
}

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Which view fits. Told by what the thing holds, since values do not carry the name of their type. */
const typeOf = (item: any): 'casting' | 'scene' | 'other' => (item?.choices && item?.gaps ? 'casting' : item?.scene && item?.file ? 'scene' : 'other');

/** Serves a part when asked for one, so that a video can be wound to any place. */
function stream(path: string, request: IncomingMessage, response: ServerResponse): void {
  const { size } = statSync(path), type = TYPES[extname(path)] ?? 'application/octet-stream', asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  const start = asked ? (asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]))) : 0, end = asked?.[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
  if (start > end) return void response.writeHead(416, { 'content-range': `bytes */${size}` }).end();
  response.writeHead(asked ? 206 : 200, { 'content-type': type, 'content-length': end - start + 1, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable', ...(asked && { 'content-range': `bytes ${start}-${end}/${size}` }) });
  createReadStream(path, { start, end }).on('error', () => response.destroy()).pipe(response);
}
