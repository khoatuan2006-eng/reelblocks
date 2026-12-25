import type { AssetIndex, AssetSheet, SheetCell } from '#contracts';
import type { Question } from '#core';
import indexes from './indexes.json' with { type: 'json' };

type Index = Extract<AssetIndex, { status: 'ok' }>;

/**
 * Indexes of real files, frozen so that a mistake here is a mistake of this block. After changing `asset.index`,
 * renew them. The exam counts what is on the pictures; that they look right was judged by eye, and has to be again
 * after any change to the drawing: npm run library -- sheet <name>.
 */
const cases: Record<string, (index: Index, cells: SheetCell[], sheet: AssetSheet) => string[]> = {
  齐天大圣: (index, cells) => [
    ...counts(cells, { pose: 6, head: 1, face: 5 }),
    ...(index.faceSets.every(s => cells.some(c => c.shows === 'face' && c.name.startsWith(`${s.name}/`))) ? [] : ['phải thấy mặt của cả hai bộ']),
  ],
  大圣: (index, cells) => [
    ...counts(cells, { pose: 6, head: 1, face: 5 }),
    ...(cells.filter(c => c.shows === 'pose').every(c => c.layers.at(-1) === index.items[0]!.path) ? [] : ['dáng nào cũng phải đeo 猴脸']),
  ],
  拉苏: (index, cells) => [
    ...counts(cells, { pose: 6, head: 1, face: 5 }),
    ...(cells.find(c => c.shows === 'head')?.layers.length === 1 ? [] : ['ô đầu phải để trống mặt, vì mắt đã vẽ sẵn trong dáng']),
  ],
  天使路人: (_, cells) => counts(cells, { pose: 1, head: 1, face: 1 }),
  卡卡西: (_, cells) => counts(cells, { pose: 6 }),
  '【新表情】豆豆眼': (_, cells) => counts(cells, { face: 20 }),
  情绪贴纸: (index, cells, sheet) => [
    ...counts(cells, { item: 39 }),
    ...(index.items.every(i => cells.some(c => c.layers[0] === i.path)) ? [] : ['sót món']),
    ...(sheet.pages.length === 2 ? [] : [`cần 2 ảnh, nhận ${sheet.pages.length}`]),
  ],
  '水滴结晶（动态）': (_, cells) => counts(cells, { item: 20 }),
  '120救护车': (_, cells) => counts(cells, { item: 1 }),
  古代比武场: (_, cells) => [...counts(cells, { whole: 1, item: 12 }), ...(cells[0]!.shows === 'whole' ? [] : ['toàn cảnh phải đứng đầu'])],
  '空旷的房间 (1)': (_, cells) => counts(cells, { whole: 1 }),
};

/** Among other heads the bare one is mistaken for them. */
const headAlone = (sheet: AssetSheet): string[] => (sheet.pages.every(p => p.cells.length === 1 || p.cells.every(c => c.shows !== 'head')) ? [] : ['đầu chưa ghép mặt phải nằm riêng một ảnh']);

function counts(cells: SheetCell[], want: Partial<Record<SheetCell['shows'], number>>): string[] {
  const got = Object.fromEntries([...Map.groupBy(cells, c => c.shows)].map(([k, v]) => [k, v.length]));
  return [...new Set([...Object.keys(got), ...Object.keys(want)])]
    .filter(k => got[k] !== want[k as SheetCell['shows']])
    .map(k => `ô ${k}: cần ${want[k as SheetCell['shows']] ?? 0}, nhận ${got[k] ?? 0}`);
}

export default function exam(): Question<{ index: typeof AssetIndex }, { sheet: typeof AssetSheet }>[] {
  const known = new Map((indexes as unknown as Index[]).map(i => [i.name, i]));
  return Object.entries(cases).map(([name, mistakes]) => {
    const index = known.get(name);
    if (!index) throw Error(`indexes.json thiếu ${name}`);
    return { about: `${name} (${index.id})`, input: { index }, mistakes: ({ sheet }) => [...mistakes(index, sheet.pages.flatMap(p => p.cells), sheet), ...headAlone(sheet)] };
  });
}
