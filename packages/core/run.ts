import { spawn } from 'node:child_process';
import type { Writable } from 'node:stream';

/** A program that ended badly. `said` is what it wrote about it. */
export class Failed extends Error {
  readonly said: string;
  readonly code: number | null;

  constructor(said: string, program: string, code: number | null) {
    super(`${program} hỏng: ${said}`);
    this.said = said;
    this.code = code;
  }
}

/** Runs a program to its end and answers with what it wrote. */
export function run(program: string, args: string[], feed?: (to: Writable) => Promise<void>): Promise<Buffer> {
  return new Promise((ready, fail) => {
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }), out: Buffer[] = [], said: Buffer[] = [];
    let trouble: Error | undefined;
    child.stdout.on('data', b => out.push(b));
    child.stderr.on('data', b => said.push(b));
    child.on('error', error => fail(Error(`Không chạy được ${program}: ${error.message}`)));
    child.on('close', code => {
      if (trouble && code === 0) return fail(trouble);
      if (code === 0) return ready(Buffer.concat(out));
      fail(trouble ?? new Failed(Buffer.concat(said).toString().trim().slice(-600) || `mã ${code}`, program, code));
    });
    // When the program dies its own words say why, not the broken pipe. Whoever is still feeding it must not wait for ever.
    child.stdin.on('error', () => {});
    child.on('exit', () => child.stdin.destroy(Error('đã dừng')));
    if (!feed) child.stdin.end();
    else
      feed(child.stdin).then(
        () => child.stdin.end(),
        error => ((trouble = error), child.kill()),
      );
  });
}
