import { defineBlock } from '#core';
import { AssetIndex, AssetSheet, type LayerRef } from '#contracts';
import type { DrawJob, Drawn } from '#assets';
import { layout } from './layout.ts';

/** BLUEPRINT 19.2. The pictures a model looks at to know what a PSD shows, with the faces already on the poses. */
export default defineBlock({
  id: 'asset.sheet',
  version: 3,
  kind: 'code',
  input: { index: AssetIndex },
  output: { sheet: AssetSheet },
  tools: ['psd.draw'],

  async run({ index }, { tool }) {
    if (index.status === 'unreadable') throw Error(`${index.name} là file hỏng, không vẽ được: ${index.reason}`);
    const pages: AssetSheet['pages'] = [];
    for (const { width, height, cells } of layout(index)) {
      const job: DrawJob = { id: index.id, width, height, cells: cells.map(({ n, at, layers, crop }) => ({ n, at, layers, crop })) };
      const { file, blank } = await tool<Drawn>('psd.draw', job);
      const seen = cells.filter(c => !blank.includes(c.n));
      if (seen.length) pages.push({ picture: file, width, height, cells: seen.map(({ n, shows, name, at, layers }) => ({ n, shows, name, at, layers: layers?.map(l => l.path) ?? [] })) });
    }
    if (!pages.length) throw Error(`${index.name}: ảnh xem thử trống hoàn toàn`);
    return { sheet: { id: index.id, pages } };
  },

  check({ index }, { sheet }) {
    if (index.status === 'unreadable') return ['file hỏng không thể có ảnh xem thử'];
    const problems: string[] = [];
    const cells = sheet.pages.flatMap(p => p.cells);
    if (sheet.id !== index.id) problems.push(`mã ${sheet.id} khác chỉ mục ${index.id}`);
    if (index.poses.length && index.faceSource !== 'unseen') {
      const shifts = new Map(index.faceSets.map(s => [s.name, s.shift]));
      const placed = ({ set, box: [l, t, r, b] }: (typeof index.faces)[number]): LayerRef['box'] => {
        const [x, y] = shifts.get(set) ?? [0, 0];
        return [l + x, t + y, r + x, b + y];
      };
      const faces = new Map(index.faces.map(f => [f.path, placed(f)]));
      if (index.sampleFace) faces.set(index.sampleFace.path, index.sampleFace.box);
      const poses = new Map(index.poses.map(p => [p.path, p]));
      for (const cell of cells.filter(c => c.shows === 'pose')) {
        const pose = poses.get(cell.layers[0]!), face = cell.layers.map(l => faces.get(l)).find(Boolean);
        if (!pose || !face || !onHead(face, pose.box)) problems.push(`ô ${cell.n} (${cell.name}): mặt không nằm trong vùng đầu`);
      }
    }
    return problems;
  },
});

/** The library draws every pose around the same head, in the upper part of the figure. */
function onHead(face: LayerRef['box'], [l, t, r, b]: LayerRef['box']): boolean {
  const x = (face[0] + face[2]) / 2, y = (face[1] + face[3]) / 2;
  return x > l && x < r && y > t && y < t + (b - t) * 0.6;
}
