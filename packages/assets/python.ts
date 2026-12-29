import { fileURLToPath } from 'node:url';
import { Worker } from '#core';

/** Opens PSD files in separate processes. `size` must equal the "psd" limit, which is what keeps callers from outnumbering workers. */
export class PsdWorkers {
  #all: Worker[];
  #idle: Worker[];

  constructor(size: number, python = 'python', timeoutMs = 120_000) {
    const script = fileURLToPath(new URL('./psd_worker.py', import.meta.url));
    this.#all = Array.from({ length: size }, () => new Worker(python, [script], timeoutMs));
    this.#idle = [...this.#all];
  }

  async ask<T>(job: { do: 'read' | 'draw' | 'tile' | 'drawn' | 'cut' | 'edit' | 'colours' | 'style'; id: string; [more: string]: unknown }): Promise<T | { error: string }> {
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
