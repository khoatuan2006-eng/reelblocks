import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { z } from 'zod';
import type { Files } from '#core';
import type { Taken } from '#contracts';
import type { HandBook } from '#knowledge';

export const HANDS_PORT = 4312;
const PAGE: Record<string, string> = { '/hands.html': 'text/html', '/hands.js': 'text/javascript' };

/** One asset to mark, under the name a film knows it by. */
export interface Marking {
  name: string;
  kind: 'role' | 'prop' | 'place';
  asset: Taken;
}

const Spot = z.strictObject({ card: z.string(), picture: z.string(), spot: z.string().regex(/^[a-z0-9][a-z0-9-]{0,23}$/, 'tên chỗ gắn chỉ gồm chữ thường không dấu, số và dấu gạch, như tay-phai') });
const Put = Spot.extend({ x: z.number(), y: z.number(), tilt: z.number() });

export interface HandRoom {
  /** Lets a browser in, once. Handed to the browser only. */
  readonly door: string;
  /** Resolves when the page has asked for nothing for `quiet` ms: it asks every 10 seconds while it is open. */
  left(quiet?: number): Promise<void>;
  close(): void;
}

/**
 * A page for marking where things are held, by clicking on every pose: a hand of a role, the hilt of a sword
 * (BLUEPRINT 9.2). What is marked here is used in every film from then on. Open to this machine only.
 */
export async function openHandRoom({ book, files, assets, port = HANDS_PORT }: { book: HandBook; files: Files; assets: Marking[]; port?: number }): Promise<HandRoom> {
  const secret = randomBytes(24).toString('base64url');
  let asked = Date.now();
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const send = (response: ServerResponse, status: number, data: unknown) => response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data));
  const isUser = (request: IncomingMessage) => same(/(?:^|; )reelblocks-hands=([^;]+)/.exec(request.headers.cookie ?? '')?.[1] ?? '', secret);
  const assetOf = (card: string) => {
    const found = assets.find(a => a.asset.card.id === card);
    if (!found) throw Error('Trang không có tài nguyên này.');
    return found.asset;
  };
  const shown = () => assets.map(({ name, kind, asset }) => ({
    name, kind, card: asset.card.id, canvas: asset.canvas, pictures: asset.pictures,
    // A pose is seen with its usual face and what is worn on it, as a film shows it.
    over: kind === 'role' ? [...asset.faces.slice(0, 1), ...asset.worn] : [],
    marks: book.of(asset.card.id).map(({ picture, spot, x, y, tilt, by, box }) => ({ picture, spot, x, y, tilt, by, stale: !asset.pictures.some(p => p.name === picture && p.box.every((v, i) => v === box[i])) })),
  }));
  const allowed = new Set(assets.flatMap(({ asset }) => [...asset.pictures, ...asset.faces.slice(0, 1), ...asset.worn].map(p => p.picture)));

  const server: Server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1'), path = url.pathname === '/' ? '/hands.html' : url.pathname, host = request.headers.host;
    if (host !== `127.0.0.1:${(server.address() as { port: number }).port}`) return send(response, 403, { error: 'chỉ nhận từ máy này' });
    if (path === '/enter') {
      if (!same(url.searchParams.get('key') ?? '', secret)) return send(response, 403, { error: 'mã không đúng' });
      return response.writeHead(302, { 'set-cookie': `reelblocks-hands=${secret}; HttpOnly; SameSite=Strict; Path=/`, location: '/' }).end();
    }
    if (!isUser(request)) return send(response, 403, { error: 'Trang này chỉ mở từ cửa sổ mà lệnh tự bật lên.' });
    asked = Date.now();
    try {
      if (request.method === 'GET') {
        if (path === '/alive') return send(response, 200, { ok: true });
        if (path === '/assets') return send(response, 200, shown());
        if (path.startsWith('/file/')) {
          const name = path.slice(6);
          if (!allowed.has(name)) return send(response, 404, { error: 'không có file này' });
          return response.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600' }).end(readFileSync(files.pathOf(name)));
        }
        if (PAGE[path]) return response.writeHead(200, { 'content-type': `${PAGE[path]}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" }).end(readFileSync(new URL(`.${path}`, import.meta.url)));
      }
      if (request.method === 'POST' && ['/put', '/approve', '/remove'].includes(path)) {
        if (!request.headers['content-type']?.startsWith('application/json') || request.headers.origin !== `http://${host}`) return send(response, 403, { error: 'chỉ nhận từ trang đánh dấu' });
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (path === '/put') {
          const { card, picture, spot, x, y, tilt } = Put.parse(body);
          book.put(assetOf(card), picture, [{ spot, x, y, tilt }], 'user');
        } else {
          const { card, picture, spot } = Spot.parse(body);
          assetOf(card);
          if (path === '/approve') book.approve(card, [{ picture, spot }]);
          else book.remove(card, picture, spot);
        }
        return send(response, 200, shown());
      }
      send(response, 404, { error: `không có ${path}` });
    } catch (error) {
      send(response, 400, { error: error instanceof z.ZodError ? error.issues.map(i => i.message).join('; ') : (error as Error).message });
    }
  });
  await new Promise<void>((ready, fail) => server.once('error', (error: NodeJS.ErrnoException) => fail(error.code === 'EADDRINUSE' ? Error(`Cổng ${port} đang bận: có một lệnh hands khác đang chạy.`) : error)).listen(port, '127.0.0.1', ready));
  return {
    door: `http://127.0.0.1:${(server.address() as { port: number }).port}/enter?key=${secret}`,
    left: (quiet = 40_000) => new Promise(done => {
      const look = setInterval(() => Date.now() - asked > quiet && (clearInterval(look), done()), 5000);
    }),
    close: () => server.close(),
  };
}
