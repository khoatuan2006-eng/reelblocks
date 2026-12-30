import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, type Embedder, type Files } from '#core';

export const siglip = {
  model: 'siglip2-base-patch16-224',
  files: {
    'text_model_int8.onnx': { url: 'https://huggingface.co/onnx-community/siglip2-base-patch16-224/resolve/main/onnx/text_model_int8.onnx', sha256: '3a0603d3a00c05a80a6ded4743c16aaac7b1e62cdcc7e362e7ce418659b96400' },
    'vision_model_int8.onnx': { url: 'https://huggingface.co/onnx-community/siglip2-base-patch16-224/resolve/main/onnx/vision_model_int8.onnx', sha256: '0dd31785a2713f1113ef2272472165c69d580473dae38d7b47568ac587795e70' },
    'tokenizer.json': { url: 'https://huggingface.co/onnx-community/siglip2-base-patch16-224/resolve/main/tokenizer.json', sha256: 'cb9140fae3ac5122c972d37adf83e1248471a38147ad76f8215c8872c6fd8322' },
  },
};

/** Only the offline command loads the vision tower. The film embeds English queries. */
export class Siglip implements Embedder {
  readonly id = siglip.model + '/int8-v1';
  #folder: string;
  #files: Files;
  #workers: Worker[];
  #queue: Promise<unknown> = Promise.resolve();
  #count = 0;

  constructor(models: string, files: Files, python: string, parallel = 3) {
    this.#files = files;
    this.#folder = join(models, siglip.model);
    const script = fileURLToPath(new URL('./siglip.py', import.meta.url));
    this.#workers = Array.from({ length: parallel + 1 }, (_, i) => new Worker(python, [script, this.#folder, i ? 'vision' : 'text'], 180_000));
  }

  vectors(inputs: readonly string[], as: 'asked' | 'told'): Promise<Float32Array[]> {
    const job = this.#queue.then(() => this.#vectors(inputs, as));
    this.#queue = job.catch(() => {});
    return job;
  }

  async #vectors(inputs: readonly string[], as: 'asked' | 'told'): Promise<Float32Array[]> {
    for (const name of Object.keys(siglip.files)) {
      if (!existsSync(join(this.#folder, name))) throw Error('Thiếu ' + name + '. Chạy npm run library -- model');
    }
    const workers = as === 'asked' ? this.#workers.slice(0, 1) : this.#workers.slice(1);
    const out: Float32Array[] = [];
    let next = 0;
    const jobs = await Promise.allSettled(workers.map(async worker => {
      while (next < inputs.length) {
        const start = next;
        next += 8;
        const part = inputs.slice(start, next);
        const body = as === 'asked' ? { texts: part } : { crops: part.map(key => {
          const [picture, at] = JSON.parse(key);
          return { path: this.#files.pathOf(picture), at };
        }) };
        const { error, vectors, size } = await worker.ask({ id: 'siglip-' + ++this.#count, ...body });
        if (error) throw Error('SigLIP 2: ' + error);
        const flat = new Float32Array(new Uint8Array(Buffer.from(vectors, 'base64')).buffer);
        if (size !== 768 || flat.length !== size * part.length) throw Error('Sai kích thước vector SigLIP 2');
        for (let i = 0; i < part.length; i++) out[start + i] = flat.slice(i * size, (i + 1) * size);
      }
    }));
    for (const job of jobs) if (job.status === 'rejected') throw job.reason;
    return out;
  }

  close(): void {
    this.#workers.forEach(w => w.close());
  }
}
