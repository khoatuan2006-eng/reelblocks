import { readFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import type { StorySource } from '#contracts';

/** A line of nothing but stars or dashes parts a text for the eye. It is neither read aloud nor shown. */
const RULE = /^[ \t]*[*_~=#–—-][*_~=#–— \t-]*$/gm;

/** A text file as a story. Its name is the title. */
export function readStory(path: string): StorySource {
  const text = readFileSync(resolve(path), 'utf8').replace(/^\uFEFF/, '');
  if (/[\uFFFD\0]/.test(text)) throw Error(`${basename(path)} không phải UTF-8 nên đọc sẽ sai chữ. Hãy lưu lại file với mã UTF-8`);
  const told = text.replace(/\r\n?/g, '\n').replace(RULE, '');
  if (!/[\p{L}\p{N}]/u.test(told)) throw Error(`${basename(path)} không có chữ nào`);
  return { title: basename(path, extname(path)), text: told };
}
