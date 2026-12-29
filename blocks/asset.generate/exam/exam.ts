import type { Question } from '#core';
import type { CastChoice } from '#contracts';

type Ports = { choice: typeof CastChoice };
export default function exam(): Question<Ports, Ports>[] {
  return [
    ['dia-ca', 'Đĩa cá', 'Một con cá nguyên con trên đĩa sứ trắng, thấy trọn vành đĩa.'],
    ['xe-kem', 'Xe bán kem', 'Xe nhìn ngang, có hai bánh, tủ kem và mái che sọc đỏ trắng.'],
    ['robot', 'Robot hút bụi', 'Máy tròn dẹt nhìn chếch từ trên, có chổi cạnh và nút nguồn.'],
  ].map(([id, name, looks]) => ({
    about: name!,
    input: { choice: {
      need: { id: id!, kind: 'prop', name: name!, looks: looks!, usedBy: null, quotes: [], neededFor: [] },
      asset: null, before: null, mend: null, passed: [], why: 'Kho chưa có hình phù hợp.',
    } },
    mistakes({ choice }) {
      if (!choice.asset) return [choice.why];
      const { card, pictures } = choice.asset;
      return card.id.startsWith('gen_') && card.file.endsWith('.svg') && pictures[0]?.picture.endsWith('.png')
        && choice.need.id === id && !choice.mend ? [] : ['Thiếu ảnh hoặc sai nguồn'];
    },
  }));
}

