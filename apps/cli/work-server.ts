import { createServer, type Server } from 'node:http';
import type { Files, Part, WorkDesk } from '#core';

export const WORK_PORT = 4310;

/**
 * Lets an IDE reach the work desk of the command that is running. Only this machine can connect, and there is no
 * way to approve anything here (BLUEPRINT 6).
 *   POST /next    {id?}                 the next job, or null; with an id, that job
 *   POST /tool    {id, tool, input}     use a tool of that job; `submit` hands it in
 *   POST /giveup  {id, why}
 *   POST /status
 */
export function serveWork(desk: WorkDesk, files: Files, port = WORK_PORT): Promise<Server> {
  // A picture comes with its place on disk: an IDE opens it there.
  const show = (parts: Part[]) => parts.map(p => ('picture' in p ? { ...p, path: files.pathOf(p.picture) } : p));
  const routes: Record<string, (body: any) => unknown> = {
    '/next': ({ id }) => {
      const work = id === undefined ? desk.next() : desk.read(String(id));
      return work ? { ...work, parts: show(work.parts) } : null;
    },
    '/tool': async ({ id, tool, input }) => {
      const reply = await desk.use(id, tool, input);
      return { ...reply, parts: show(reply.parts) };
    },
    '/giveup': ({ id, why }) => (desk.giveUp(id, String(why)), { ok: true }),
    '/status': () => desk.status(),
  };
  const server = createServer(async (request, response) => {
    const send = (status: number, data: unknown) => response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
    // A web page in a browser can send requests to this machine too, but not with this content type or host name.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '')) return send(403, { error: 'chỉ nhận từ máy này' });
    if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) return send(405, { error: 'chỉ nhận POST kiểu application/json' });
    const route = routes[request.url ?? ''];
    if (!route) return send(404, { error: `không có ${request.url}` });
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      send(200, await route(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')));
    } catch (error) {
      send(400, { error: (error as Error).message });
    }
  });
  return new Promise((ready, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => ready(server)));
}
