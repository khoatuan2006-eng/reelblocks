import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tool } from '#core';
import type { Box, Cutout, Taken } from '#contracts';
import type { AssetTools } from './look.ts';

export interface CutJob {
  card: string;
  /** The shared set of faces to wear, for a character whose file has only a sample face. */
  faces: { card: string; set: string } | null;
}

interface Cut {
  file: string;
  box: Box;
  /** The solid strokes, without soft shadows. */
  ink: Box;
}

/** A calm face, best first: how someone usually looks, and what tells where a set of shared faces sits. */
const CALM = ['微笑', '平静', '正常', '冷漠'];
const calmest = <T extends { name: string }>(faces: T[]): T => CALM.map(name => faces.find(f => f.name === name)).find(f => f !== undefined) ?? faces[0]!;
const first = <T>(one: T, all: T[]): T[] => [one, ...all.filter(x => x !== one)];

/** Tool `assets.cut`: takes one asset out of the library as separate pictures. Answers with `Taken`. */
export const assetsCutTool = (options: AssetTools): Tool => ({
  name: 'assets.cut',
  version: 6,
  needs: 'psd',
  async call(job: CutJob): Promise<Taken> {
    const { shelf } = options, card = shelf.card(job.card), index = card && shelf.index(card.file);
    if (!card || !index) throw Error(`Kho không có thẻ ${job.card}`);
    const cut = (file: string, layers: { path: string | null; name: string }[]) => cutLayers(options, file, layers);

    if (card.kind === 'place' || !index.poses.length) {
      // A file that is one place is one finished picture. Anything else is its own layers, if the file keeps them apart.
      const layers = card.kind === 'place' && !card.layers.length ? [] : index.items.filter(i => !card.layers.length || card.layers.includes(i.path));
      const { canvas, cuts } = await cut(card.file, layers.length ? layers : [{ path: null, name: card.name }]);
      return { card, canvas, pictures: apart(cuts.map(plain)), faces: [], worn: [] };
    }

    // The main set comes first, so that its faces keep their plain names.
    const rank = (set: string) => index.faceSets.findIndex(s => s.name === set);
    const own = card.faceSource === 'own' ? [...index.faces].sort((a, b) => rank(a.set) - rank(b.set)) : [];
    // Paths tell the parts apart again: a layer with nothing to see is left out.
    const { canvas, cuts } = await cut(card.file, [...index.poses, ...own, ...index.items]);
    const pick = (layers: { path: string }[]) => cuts.filter(c => layers.some(l => l.path === c.path));
    const shifts = new Map(index.faceSets.map(s => [s.name, s.shift]));
    const faces = own.length
      ? pick(own).map(c => {
          const set = own.find(f => f.path === c.path)!.set;
          return { ...plain(c), set, from: { file: card.file, path: c.path! }, box: move(c.box, shifts.get(set) ?? [0, 0]) };
        })
      : card.faceSource === 'shared' && job.faces && index.sampleFace
        ? await borrow(job.faces, index.sampleFace.box)
        : [];
    const poses = pick(index.poses).map(plain), usual = poses.find(p => p.name === '站立') ?? poses[0]!;
    return { card, canvas, pictures: apart(first(usual, poses)), faces: apart(faces.length ? first(calmest(faces.filter(f => f.set === faces[0]!.set)), faces) : []), worn: pick(index.items).map(plain) };

    /** Shared faces are drawn on another canvas: the calm one is laid over the sample face, the others keep step. */
    async function borrow({ card: id, set }: { card: string; set: string }, head: Box): Promise<Taken['faces']> {
      const from = shelf.card(id), theirs = from && shelf.index(from.file)?.faces.filter(f => f.set === set);
      if (!theirs?.length) throw Error(`${id} không có bộ mặt "${set}"`);
      const { cuts } = await cut(from!.file, theirs);
      const calm = calmest(cuts).ink;
      const scale = (head[2] - head[0]) / (calm[2] - calm[0]);
      const at = (v: number, axis: 0 | 1) => Math.round((head[axis] + head[axis + 2]!) / 2 + (v - (calm[axis] + calm[axis + 2]!) / 2) * scale);
      return cuts.map(c => ({ ...plain(c), set, from: { file: from!.file, path: c.path! }, box: [at(c.box[0], 0), at(c.box[1], 1), at(c.box[2], 0), at(c.box[3], 1)] as Box }));
    }
  },
});

const move = ([l, t, r, b]: Box, [x, y]: [number, number]): Box => [l + x, t + y, r + x, b + y];
const plain = ({ name, picture, box }: Cutout & { ink: Box }): Cutout => ({ name, picture, box });

/** Pictures are asked for by name, so no two may share one: the second "微笑" becomes "微笑 2". */
function apart<T extends { name: string }>(cuts: T[]): T[] {
  const seen = new Map<string, number>();
  return cuts.map(c => {
    const count = (seen.get(c.name) ?? 0) + 1;
    seen.set(c.name, count);
    return count === 1 ? c : { ...c, name: `${c.name} ${count}` };
  });
}

async function cutLayers({ library, workers, files }: AssetTools, file: string, layers: { path: string | null; name: string }[]) {
  const folder = mkdtempSync(join(tmpdir(), 'reelblocks-cut-'));
  try {
    const answer = await workers.ask<{ canvas: [number, number]; cuts: (Cut | null)[] }>({ do: 'cut', id: file, path: library.pathOf(file), layers: layers.map(l => l.path), folder });
    if ('error' in answer) throw Error(`Không trích được ${file}: ${answer.error}`);
    const cuts = answer.cuts.flatMap((c, i) => (c ? [{ path: layers[i]!.path, name: layers[i]!.name, picture: files.put(readFileSync(c.file), 'png'), box: c.box, ink: c.ink }] : []));
    if (!cuts.length) throw Error(`${file}: không lớp nào có hình`);
    return { canvas: answer.canvas, cuts };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
