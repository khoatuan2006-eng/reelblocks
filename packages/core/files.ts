import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/** The name of a stored picture or sound, for use in contracts. */
export const FileName = z.string().regex(/^[0-9a-f]{64}\.[a-z0-9]+$/);

/**
 * Pictures and sounds. A file is named by the hash of its content, so a result can hold the name and stay immutable.
 * Only tools read and write here; blocks pass names around.
 */
export class Files {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
    mkdirSync(folder, { recursive: true });
  }

  put(bytes: Uint8Array, extension: string): string {
    return this.#keep(createHash('sha256').update(bytes).digest('hex'), extension, aside => writeFileSync(aside, bytes));
  }

  /** Copies in a file that may be too large to hold in memory. */
  async putFile(from: string, extension: string): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(from)) hash.update(chunk);
    return this.#keep(hash.digest('hex'), extension, aside => copyFileSync(from, aside));
  }

  #keep(hash: string, extension: string, write: (path: string) => void): string {
    const name = `${hash}.${extension}`;
    if (!FileName.safeParse(name).success) throw Error(`Đuôi file không hợp lệ: ${extension}`);
    const path = join(this.folder, name);
    if (!existsSync(path)) {
      // Written aside, then renamed: a crash never leaves half a file under a real name.
      const aside = `${path}.${randomUUID()}.tmp`;
      write(aside);
      renameSync(aside, path);
    }
    return name;
  }

  has(name: string): boolean {
    return FileName.safeParse(name).success && existsSync(join(this.folder, name));
  }

  pathOf(name: string): string {
    if (!FileName.safeParse(name).success) throw Error(`Tên file không hợp lệ: ${name}`);
    const path = join(this.folder, name);
    if (!existsSync(path)) throw Error(`Kho kết quả thiếu file ${name}`);
    return path;
  }
}
