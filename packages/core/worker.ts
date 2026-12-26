import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

/** One Python process that answers one JSON line per JSON line, one at a time. Starts on first use and again after a crash. */
export class Worker {
  #python: string;
  #args: string[];
  #timeoutMs: number;
  #process: ChildProcessWithoutNullStreams | undefined;
  #answer: ((line: string) => void) | undefined;
  #fail: ((error: Error) => void) | undefined;

  constructor(python: string, args: string[], timeoutMs: number) {
    this.#python = python;
    this.#args = args;
    this.#timeoutMs = timeoutMs;
  }

  async ask(job: { id: string }): Promise<any> {
    const child = (this.#process ??= this.#start());
    const line = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(Error(`Xử lý ${job.id} quá ${this.#timeoutMs / 1000} giây`));
      }, this.#timeoutMs);
      this.#answer = l => (clearTimeout(timer), resolve(l));
      this.#fail = e => (clearTimeout(timer), reject(e));
      child.stdin.write(JSON.stringify(job) + '\n');
    });
    const { id, ...answer } = JSON.parse(line);
    if (id !== job.id) throw Error(`Tiến trình Python trả lời nhầm việc: hỏi ${job.id}, nhận ${id}`);
    return answer;
  }

  close(): void {
    this.#process?.stdin.end();
    this.#process = undefined;
  }

  #start(): ChildProcessWithoutNullStreams {
    const child = spawn(this.#python, ['-I', ...this.#args], { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', d => (stderr = (stderr + d).slice(-500)));
    child.stdin.on('error', () => {}); // the exit handler reports it
    createInterface({ input: child.stdout }).on('line', l => {
      if (this.#process === child) this.#answer?.(l);
    });
    const gone = (why: string) => {
      if (this.#process !== child) return; // a process already replaced must not fail the job of its successor
      this.#process = undefined;
      this.#fail?.(Error(`Tiến trình Python dừng: ${why}`));
    };
    child.on('error', e => gone(e.message));
    child.on('exit', code => gone(stderr.trim() || `mã thoát ${code}`));
    return child;
  }
}
