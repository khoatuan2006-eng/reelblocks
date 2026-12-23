import { defineBlock } from '#core';
import { AssetIndex, LibraryFile } from '#contracts';
import type { PsdTree } from '#assets';
import { classify } from './classify.ts';

/** BLUEPRINT 19.1. What each PSD contains: poses, faces, separate items and where a shared face goes. */
export default defineBlock({
  id: 'asset.index',
  version: 1,
  kind: 'code',
  input: { file: LibraryFile },
  output: { index: AssetIndex },
  tools: ['psd.read'],

  async run({ file }, { tool }) {
    const tree = await tool<PsdTree>('psd.read', file);
    // A damaged file is a finding, not a failure: the rest of the library must still be indexed.
    const index: AssetIndex =
      'error' in tree ? { status: 'unreadable', id: file.id, name: file.name, reason: tree.error } : classify(file, tree);
    return { index };
  },

  check({ file }, { index }) {
    const problems: string[] = [];
    if (index.id !== file.id) problems.push(`mã ${index.id} khác file ${file.id}`);
    if (index.status === 'unreadable') return problems;
    const paths = [...index.poses, ...index.faces, ...index.items].map(l => l.path);
    if (new Set(paths).size !== paths.length) problems.push('một lớp được dùng cho hai vai trò');
    if ((index.shape === 'character') !== (index.faceSource !== null)) problems.push('nguồn mặt chỉ có ở nhân vật, và nhân vật nào cũng phải có');
    if ((index.faceSource === 'shared') !== (index.faceAnchor !== null)) problems.push('mặt dùng chung phải có điểm neo');
    return problems;
  },
});
