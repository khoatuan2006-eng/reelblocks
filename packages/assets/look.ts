import { z } from 'zod';
import type { Files, Part, Tool } from '#core';
import { CardId, type AssetCard, type AssetIndex, type Box } from '#contracts';
import type { Library } from './library.ts';
import { drawPsd } from './psd-draw.ts';
import type { PsdWorkers } from './python.ts';

/** What the described library knows. Kept by packages/knowledge. */
export interface Shelf {
  card(id: string): AssetCard | undefined;
  index(file: string): Extract<AssetIndex, { status: 'ok' }> | undefined;
}
export interface AssetTools {
  library: Library;
  workers: PsdWorkers;
  files: Files;
  shelf: Shelf;
}

export interface TileJob {
  tiles: { picture: string; at: Box }[];
}

/** Tool `pictures.tile`: parts of stored pictures side by side on one, numbered from 1. Answers with its name. */
export const picturesTileTool = ({ workers, files }: Pick<AssetTools, 'workers' | 'files'>): Tool => ({
  name: 'pictures.tile',
  version: 1,
  needs: 'psd',
  async call({ tiles }: TileJob): Promise<string> {
    const n = tiles.length, columns = n <= 4 ? n : n <= 6 ? 3 : n <= 8 ? 4 : 6;
    const width = Math.floor(1280 / columns), height = Math.min(640, Math.round(width * 1.15));
    const answer = await workers.ask<{ jpeg: string }>({
      do: 'tile',
      id: 'tile',
      width: 1280,
      height: height * Math.ceil(n / columns),
      tiles: tiles.map(({ picture, at }, i) => {
        const x = (i % columns) * width, y = Math.floor(i / columns) * height;
        return { n: i + 1, at: [x, y, x + width, y + height], path: files.pathOf(picture), crop: at };
      }),
    });
    if ('error' in answer) throw Error(`Không ghép được ảnh: ${answer.error}`);
    return files.put(Buffer.from(answer.jpeg, 'base64'), 'jpg');
  },
});

const known = (shelf: Shelf, id: string): AssetCard => {
  const card = shelf.card(id);
  if (!card) throw Error(`Kho không có thẻ ${id}`);
  return card;
};
/** Tool `assets.card`: one card by its id. For the code of blocks. */
export const assetsCardTool = (shelf: Shelf): Tool => ({ name: 'assets.card', version: 1, call: async ({ id }: { id: string }) => known(shelf, id) });

const ids = (most: number) => z.object({ ids: z.array(CardId).min(1).max(most) });

/** Tool `assets.compare`: a first look at many cards on one picture. */
export const assetsCompareTool = (options: AssetTools): Tool => ({
  name: 'assets.compare',
  version: 1,
  needs: 'psd',
  offer: { about: 'Đặt tối đa 12 thẻ cạnh nhau trên một ảnh, để loại nhanh và so phong cách. Ảnh nhỏ: thứ định chọn vẫn phải mở bằng assets.view.', input: ids(12) },
  async call({ ids }: { ids: string[] }): Promise<Part[]> {
    const cards = ids.map(id => known(options.shelf, id));
    const picture = (await picturesTileTool(options).call({ tiles: cards.map(c => c.seen[0]!) })) as string;
    return [{ picture }, { text: cards.map((c, i) => `${i + 1}. ${c.id} ${c.name}`).join('\n') }];
  },
});

/** Tool `assets.view`: the cards in full. */
export const assetsViewTool = (options: AssetTools): Tool => ({
  name: 'assets.view',
  version: 1,
  needs: 'psd',
  offer: { about: 'Mở ảnh lớn của tối đa 4 thẻ. Nhân vật: các dáng đã ghép mặt, đầu chưa ghép mặt và vài khuôn mặt. Phải mở thẻ rồi mới được chọn nó.', input: ids(4) },
  async call({ ids }: { ids: string[] }): Promise<Part[]> {
    const views: Part[][] = [];
    for (const id of ids) {
      const card = known(options.shelf, id);
      // A thing from a crowded sheet had one small cell there, so it is drawn again, large.
      const pictures = card.layers.length ? [await enlarge(options, card)] : [...new Set(card.seen.map(s => s.picture))];
      views.push([{ text: `${card.id} ${card.name}` }, ...pictures.map(picture => ({ picture }))]);
    }
    return views.flat();
  },
});

async function enlarge(options: AssetTools, card: AssetCard): Promise<string> {
  const step = Math.max(1, card.layers.length / 6), chosen = card.layers.filter((_, i) => Math.floor(i / step) !== Math.floor((i - 1) / step)).slice(0, 6);
  const columns = Math.min(3, chosen.length), width = Math.floor(960 / columns), height = chosen.length === 1 ? 720 : 400;
  const cells = chosen.map((path, i) => {
    const x = (i % columns) * width, y = Math.floor(i / columns) * height;
    return { n: i + 1, at: [x, y, x + width, y + height] as Box, layers: [{ path, shift: [0, 0] as [number, number] }], crop: null };
  });
  return (await drawPsd(options, { id: card.file, width: 960, height: height * Math.ceil(chosen.length / columns), cells })).file;
}
