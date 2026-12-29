import { execFile } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentJob, Thinker, WorkDesk } from '#core';

/** Starts someone on the job of this id, which opens with these pictures, and tells what they said last. Ends when they stop or `signal` stops them. */
export type Call = (id: string, signal: AbortSignal, pictures: string[]) => Promise<string>;

/** One who stops halfway is called once more: the job is still on the desk, with all that was done to it. */
const CALLS = 2;

/** The call never reached the model: nobody stopped halfway, so it is waited for and made again. */
export class NoLine extends Error {}
const CUT = /Eligibility check failed|\bEOF\b|connection (refused|reset)|no such host|i\/o timeout|TLS handshake|\b50[234]\b|UNAVAILABLE/i;
/** Milliseconds between two tries while the line is cut. The last one repeats, for as long as the job has time. */
const PAUSES = [5_000, 10_000, 20_000, 30_000];

/**
 * An IDE the command calls by itself, a new one for every job, so a reviewer knows nothing of the directing. It works
 * at the same desk, in the same box and under the same name as one the user opened (BLUEPRINT 6).
 */
export class CalledIde implements Thinker {
  readonly executor = 'ide';
  readonly id: string;
  readonly #desk: WorkDesk;
  readonly #call: Call;
  readonly #say: (line: string) => void;
  readonly #pauses: number[];
  readonly #closed = new AbortController();

  constructor(desk: WorkDesk, call: Call, say: (line: string) => void = console.log, pauses = PAUSES) {
    this.id = desk.id;
    this.#desk = desk;
    this.#call = call;
    this.#say = say;
    this.#pauses = pauses;
  }

  think(job: AgentJob, { hold, log }: Parameters<Thinker['think']>[1]): Promise<void> {
    return hold('agy', async () => {
      const { id, done } = this.#desk.put(job), over = new AbortController(), started = Date.now(), { minutes } = job.block.budget;
      // Both calls together, so that one that hangs does not hold up the film.
      const late = new AbortController(), clock = setTimeout(() => late.abort(), minutes * 60_000), closed = this.#closed.signal, stop = AbortSignal.any([over.signal, late.signal, closed]);
      this.#say(`Antigravity nhận ${job.block.id}…`);
      try {
        let said = '', cut = '', waits = 0;
        for (let call = 0; call < CALLS && !job.done && !stop.aborted; call++) {
          try {
            said = await Promise.race([done.then(() => ''), this.#call(id, stop, job.opening.flatMap(p => ('picture' in p ? [p.picture] : [])))]);
            cut = '';
          } catch (error) {
            if (!(error instanceof NoLine)) throw error;
            call--;
            cut = error.message;
            if (!waits) this.#say(`Antigravity mất kết nối ở ${job.block.id}, đang chờ để gọi lại…`);
            await sleep(this.#pauses[Math.min(waits++, this.#pauses.length - 1)]!, undefined, { signal: stop }).catch(() => {});
            continue;
          }
          if (!job.done && said) log({ by: this.id, kind: 'stopped', text: said });
        }
        if (!job.done) {
          const why = late.signal.aborted ? `Antigravity chưa nộp bài sau ${minutes} phút${cut && `. Mất kết nối: ${cut}`}` : `Antigravity dừng ${CALLS} lần mà chưa nộp bài. Lời cuối: ${said || '(không nói gì)'}`;
          // Work cut short by the user is not finished work.
          if (closed.aborted) this.#desk.giveUp(id, 'Lệnh đã dừng');
          else if (await this.#desk.handInAsItLies(id, why)) this.#say(`${why}. Đã nộp bản đang có trên bàn.`);
        }
        await done;
        this.#say(`Antigravity xong ${job.block.id} sau ${Math.round((Date.now() - started) / 1000)} giây`);
      } finally {
        clearTimeout(clock);
        over.abort();
      }
    });
  }

  close(): void {
    this.#closed.abort();
  }
}

const program = (): string => {
  const own = join(homedir(), '.gemini/bin', process.platform === 'win32' ? 'agy.exe' : 'agy');
  return existsSync(own) ? own : 'agy';
};

/** The lock of the box once more: Antigravity takes a hook that is too slow for a yes, but never overrules these. */
const settings = JSON.stringify({ permissions: { deny: ['command(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)'] } });

function run(args: string[], folder: string, signal?: AbortSignal): Promise<{ out: string; error: string }> {
  // It signs in as the user. The keys of the API are not for it.
  const { GEMINI_API_KEY: _, ANTHROPIC_API_KEY: __, ...env } = process.env;
  return new Promise(tell => {
    const child = execFile(program(), args, { cwd: folder, env, signal, maxBuffer: 2 ** 26 }, (error, out, err) => tell({ out: out.trim(), error: error ? err.trim() || error.message : '' }));
    child.stdin?.end();
  });
}

/** Calls Antigravity's command line in `folder`. Fails right away when it is not there, not signed in, or lacks the model. */
export async function openAntigravity(model: string, folder: string): Promise<Call> {
  const { out, error } = await run(['models'], folder, AbortSignal.timeout(60_000)), known = out.split('\n').map(l => l.split('\t')[0]!.trim()).filter(l => /^[a-z][\w.-]*$/.test(l));
  if (error || !known.length) throw Error(`Chưa gọi được Antigravity. Cần cài bản dòng lệnh agy và đăng nhập bằng lệnh "agy login". ${(error || out).slice(0, 300)}`);
  if (!known.includes(model)) throw Error(`Antigravity không có model ${model}. Có: ${known.join(', ')}`);
  return async (id, signal, pictures) => {
    // It never shows the pictures of a tool to its model but lays them in files, and to open those took a turn of its own
    // every time. Tools run before files are opened, so with names agreed on before, one turn does both.
    const shown = join(folder, 'anh', id), at = (file: string) => join(shown, file).replaceAll('\\', '/');
    const brief = ['de.txt', ...pictures.map((p, i) => `de-${i + 1}${extname(p)}`)].map(at);
    const ask = `Gọi work_next với id "${id}" và look "de" để nhận đúng một việc. Ngay trong cùng lượt đó, sau work_next, gọi luôn read_file cho từng file: ${brief.join(', ')}.
Từ đó về sau, mỗi lần gọi work_tool mà sẽ có ảnh thì đặt look là một tên mới (a1, a2, a3…), và ngay trong cùng lượt đó, sau mọi work_tool, gọi luôn read_file cho ${at('<look>-1.jpg')} của từng tên. Thường mỗi lần gọi có một ảnh. Chỉ mở thêm -2, -3… khi lần gọi cùng kiểu trước đó đã trả về chừng ấy ảnh, hoặc khi xem một danh sách dài. File được mở sau khi công cụ đã chạy xong, nên đừng đợi tới lượt sau mới mở. Báo không có ảnh thì bỏ qua. Câu trả lời có ghi tên mọi ảnh: ảnh nào chưa mở thì mở nốt.
Nhìn hết các ảnh rồi mới làm tiếp. Làm xong thì nộp bằng work_submit. Khi được báo "Đã nhận bài" thì dừng hẳn: không gọi work_next nữa, không gọi subagent.`;
    const clear = () => rmSync(shown, { recursive: true, force: true, maxRetries: 3 });
    clear();
    try {
      const { out, error } = await run(['-p', ask, '--model', model, '--no-server', '--settings', settings], folder, signal);
      if (!out && !signal.aborted && CUT.test(error)) throw new NoLine(error.slice(-400));
      return (out || error).slice(-400);
    } finally {
      clear();
    }
  };
}
