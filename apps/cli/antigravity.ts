import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentJob, Thinker, WorkDesk } from '#core';

/** Starts someone on the job of this id, and tells what they said last. Ends when they stop or `signal` stops them. */
export type Call = (id: string, signal: AbortSignal) => Promise<string>;

/** One who stops halfway is called once more: the job is still on the desk, with all that was done to it. */
const CALLS = 2;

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
  readonly #closed = new AbortController();

  constructor(desk: WorkDesk, call: Call, say: (line: string) => void = console.log) {
    this.id = desk.id;
    this.#desk = desk;
    this.#call = call;
    this.#say = say;
  }

  think(job: AgentJob, { hold, log }: Parameters<Thinker['think']>[1]): Promise<void> {
    return hold('agy', async () => {
      const { id, done } = this.#desk.put(job), over = new AbortController(), started = Date.now(), { minutes } = job.block.budget;
      // Both calls together, so that one that hangs does not hold up the film.
      const late = new AbortController(), clock = setTimeout(() => late.abort(), minutes * 60_000), closed = this.#closed.signal, stop = AbortSignal.any([over.signal, late.signal, closed]);
      this.#say(`Antigravity nhận ${job.block.id}…`);
      try {
        let said = '';
        for (let call = 0; call < CALLS && !job.done && !stop.aborted; call++) {
          said = await Promise.race([done.then(() => ''), this.#call(id, stop)]);
          if (!job.done && said) log({ by: this.id, kind: 'stopped', text: said });
        }
        if (!job.done) {
          const why = late.signal.aborted ? `Antigravity chưa nộp bài sau ${minutes} phút` : `Antigravity dừng ${CALLS} lần mà chưa nộp bài. Lời cuối: ${said || '(không nói gì)'}`;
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
  return async (id, signal) => {
    const ask = `Gọi work_next với id "${id}" để nhận đúng một việc. Nhìn hết các ảnh rồi mới làm. Làm xong thì nộp bằng work_submit. Khi được báo "Đã nhận bài" thì dừng hẳn: không gọi work_next nữa, không gọi subagent.`;
    const { out, error } = await run(['-p', ask, '--model', model, '--no-server', '--settings', settings], folder, signal);
    return (out || error).slice(-400);
  };
}
