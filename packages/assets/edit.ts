import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tool } from '#core';
import type { Box, Cutout, EditStep } from '#contracts';
import type { AssetTools } from './look.ts';

export interface EditJob {
  pictures: Cutout[];
  /** `art` is the picture an "add" lays on, already cut out. */
  steps: (EditStep & { art?: Cutout })[];
}
type Given = Pick<AssetTools, 'workers' | 'files'>;

/** Tool `pictures.edit`: the same pictures after some changes, each trimmed to what is left. The library is never touched. */
export const picturesEditTool = ({ workers, files }: Given): Tool => ({
  name: 'pictures.edit',
  version: 1,
  needs: 'psd',
  async call({ pictures, steps }: EditJob): Promise<Cutout[]> {
    const folder = mkdtempSync(join(tmpdir(), 'reelblocks-edit-'));
    try {
      const answer = await workers.ask<{ cuts: ({ file: string; box: Box } | null)[] }>({
        do: 'edit', id: 'edit', folder,
        pictures: pictures.map(p => ({ path: files.pathOf(p.picture), box: p.box })),
        steps: steps.map(({ art, ...step }) => (art ? { ...step, art: files.pathOf(art.picture), ratio: (art.box[3] - art.box[1]) / (art.box[2] - art.box[0]) } : step)),
      });
      if ('error' in answer) throw Error(`Không sửa được hình: ${answer.error}`);
      return pictures.map((p, i) => {
        const cut = answer.cuts[i];
        return cut ? { ...p, picture: files.put(readFileSync(cut.file), 'png'), box: cut.box } : p;
      });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
});

/** Tool `pictures.colours`: the main colours of some pictures together, the largest first. */
export const picturesColoursTool = ({ workers, files }: Given): Tool => ({
  name: 'pictures.colours',
  version: 1,
  needs: 'psd',
  async call({ pictures }: { pictures: Cutout[] }): Promise<{ hex: string; share: number }[]> {
    const answer = await workers.ask<{ colours: { hex: string; share: number }[] }>({ do: 'colours', id: 'colours', pictures: pictures.map(p => files.pathOf(p.picture)) });
    if ('error' in answer) throw Error(`Không đọc được màu: ${answer.error}`);
    return answer.colours;
  },
});
