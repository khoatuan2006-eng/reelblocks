import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

/** One Python process that answers one JSON line per JSON line. Starts on first use and again after a crash. */
class Worker {
  #script: string;
  #python: string;
  #timeoutMs: number;
  #process: ChildProcessWithoutNullStreams | undefined;
  #answer: ((line: string) => void) | undefined;
  #fail: ((error: Error) => void) | undefined;

  constructor(script: string, python: string, timeoutMs: number) {
    this.#script = script;
    this.#python = python;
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
    const child = spawn(this.#python, ['-I', this.#script], { windowsHide: true });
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

/** Opens PSD files in separate processes. `size` must equal the "psd" limit, which is what keeps callers from outnumbering workers. */
export class PsdWorkers {
  #all: Worker[];
  #idle: Worker[];

  constructor(size: number, python = 'python', timeoutMs = 120_000) {
    const script = fileURLToPath(new URL('./psd_worker.py', import.meta.url));
    this.#all = Array.from({ length: size }, () => new Worker(script, python, timeoutMs));
    this.#idle = [...this.#all];
  }

  async ask<T>(job: { do: 'read' | 'draw' | 'tile' | 'cut'; id: string; [more: string]: unknown }): Promise<T | { error: string }> {
    const worker = this.#idle.pop();
    if (!worker) throw Error('Hết tiến trình đọc PSD: "psd" trong limits.json phải bằng số tiến trình');
    try {
      return await worker.ask(job);
    } finally {
      this.#idle.push(worker);
    }
  }

  close(): void {
    for (const worker of this.#all) worker.close();
  }
}
