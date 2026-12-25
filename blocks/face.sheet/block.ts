import { defineBlock } from '#core';
import { AssetIndex, FaceSet, FaceSheet, type Box } from '#contracts';
import type { DrawJob, Drawn } from '#assets';

const WIDTH = 1280, COLUMNS = 4, PER_PAGE = 12, CELL: [number, number] = [320, 250];

/** BLUEPRINT 19.15. Every face of one set by itself, large enough to read brows and mouth. */
export default defineBlock({
  id: 'face.sheet',
  version: 1,
  kind: 'code',
  input: { index: AssetIndex, of: FaceSet },
  output: { sheet: FaceSheet },
  tools: ['psd.draw'],

  async run({ index, of }, { tool }) {
    const faces = index.status === 'ok' && index.id === of.id ? index.faces.filter(f => f.set === of.set) : [];
    if (!faces.length) throw Error(`${index.name} không có bộ mặt "${of.set}"`);
    // Without the head: a fringe hides the brows, and brows tell anger from surprise.
    const crop = around(faces.map(f => f.box)), pages: FaceSheet['pages'] = [];
    for (let from = 0; from < faces.length; from += PER_PAGE) {
      const part = faces.slice(from, from + PER_PAGE).map((f, i) => ({ n: from + i + 1, path: f.path, name: f.name, at: cellAt(i) }));
      const job: DrawJob = { id: index.id, width: WIDTH, height: Math.ceil(part.length / COLUMNS) * CELL[1], cells: part.map(({ n, path, at }) => ({ n, at, layers: [{ path, shift: [0, 0] }], crop })) };
      const { file, blank } = await tool<Drawn>('psd.draw', job), seen = part.filter(f => !blank.includes(f.n));
      if (seen.length) pages.push({ picture: file, faces: seen.map(({ n, path, name }) => ({ n, path, name })) });
    }
    if (!pages.length) throw Error(`${index.name}: bộ mặt "${of.set}" trống hoàn toàn`);
    return { sheet: { id: index.id, set: of.set, pages } };
  },
});

/** The same part of the canvas for all, so that a mouth is where the mouth of the next one is. Marks beside the head stay in sight. */
function around(boxes: Box[]): Box {
  const middle = (side: 0 | 1 | 2 | 3) => boxes.map(b => b[side]).sort((a, b) => a - b)[boxes.length >> 1]!;
  const [l, t, r, b] = [middle(0), middle(1), middle(2), middle(3)], x = (l + r) / 2, y = (t + b) / 2;
  const width = Math.max((r - l) * 1.7, ((b - t) * 1.5 * CELL[0]) / CELL[1]), height = (width * CELL[1]) / CELL[0];
  return [x - width / 2, y - height / 2, x + width / 2, y + height / 2].map(Math.round) as Box;
}

const cellAt = (i: number): Box => {
  const x = (i % COLUMNS) * CELL[0], y = Math.floor(i / COLUMNS) * CELL[1];
  return [x, y, x + CELL[0], y + CELL[1]];
};
