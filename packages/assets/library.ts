import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { LibraryFile } from '#contracts';

export interface Library {
  readonly files: LibraryFile[];
  /** The only place that turns an id into a path on disk. */
  pathOf(id: string): string;
  /** What the site it came from filed it under. Undefined where that cannot be told. */
  groupOf(id: string): string | undefined;
}

/** From this moment, in milliseconds, until the next entry the site uploaded this group. Null: several things at once. */
export type LibraryGroup = { from: number; group: string | null };

/** Lists every PSD under `root`. The library is read-only for this project. */
export function openLibrary(root: string, groups: readonly LibraryGroup[] = []): Library {
  if (!existsSync(root)) throw Error(`Không thấy kho PSD ở ${root}. Sửa "psdLibrary" trong config/paths.local.json`);
  const paths = new Map<string, string>(), grouped = new Map<string, string>(), files: LibraryFile[] = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && /\.psd$/i.test(entry.name)) {
        const { size, mtimeMs } = statSync(path);
        const id = fileId(relative(root, path));
        paths.set(id, path);
        const posted = Number(/_(\d{13})\.psd$/i.exec(entry.name)?.[1] ?? 0), group = groups.findLast(g => g.from <= posted)?.group;
        if (group) grouped.set(id, group);
        files.push({ id, name: displayName(entry.name), bytes: size, modified: Math.round(mtimeMs) });
      }
    }
  };
  walk(root);
  return {
    files,
    pathOf(id) {
      const path = paths.get(id);
      if (!path) throw Error(`Kho PSD không có ${id}`);
      return path;
    },
    groupOf: id => grouped.get(id),
  };
}

/** Same ids as the old repo, so its casting files and the exam answers still point at the right PSD. */
export const fileId = (relativePath: string): string =>
  'psd_' + createHash('sha256').update(relativePath.replace(/\\/g, '/').toLowerCase()).digest('hex').slice(0, 20);

/** "大圣_1761033851366.psd" → "大圣" */
export const displayName = (fileName: string): string => fileName.replace(/\.psd$/i, '').replace(/_\d{10,}$/, '').trim();
