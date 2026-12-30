import { z } from 'zod';
import type { Part, Tool } from '#core';
import { CardId } from '#contracts';
import { assetsViewTool, type AssetTools } from './look.ts';

/** Only generation pays for FLA inspection. Keep each measurement beside its own preview. */
export const assetsReferenceTool = (options: AssetTools): Tool => ({
  name: 'assets.reference',
  version: 1,
  needs: 'psd',
  offer: {
    about: 'Mở ảnh và đọc nét, màu, lớp từ FLA tương ứng của từng thẻ.',
    input: z.object({ ids: z.array(CardId).min(1).max(4) }),
  },
  async call({ ids }: { ids: string[] }): Promise<Part[]> {
    const out: Part[] = [];
    for (const id of ids) {
      out.push(...await assetsViewTool(options).call({ ids: [id] }) as Part[]);
      const card = options.shelf.card(id)!;
      try {
        const result = await options.workers.ask<{ style?: object; reason?: string }>({
          do: 'style', id, psd: options.library.pathOf(card.file), layer: card.layers[0] ?? null,
        });
        if ('style' in result && result.style) {
          out.push({ text: id + ' • FLA, hình đầu, lớp từ sau ra trước: ' + JSON.stringify(result.style) });
          continue;
        }
        out.push({ text: 'reason' in result && result.reason || 'FLA không đọc được, dùng ảnh mẫu.' });
      } catch {
        out.push({ text: 'Không đo được FLA, dùng ảnh mẫu.' });
      }
    }
    return out;
  },
});

