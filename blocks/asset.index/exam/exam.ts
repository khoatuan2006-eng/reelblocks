import type { Library } from '#assets';
import type { AssetIndex, LibraryFile } from '#contracts';
import type { Question } from '#core';
import sampleFaces from './sample-faces.json' with { type: 'json' };

type Readable = Extract<AssetIndex, { status: 'ok' }>;

/** A file of the real library and what must be true of its index. */
interface Case {
  file: string;
  about: string;
  mistakes(index: Readable): string[];
}

const same = (what: string, got: unknown, want: unknown): string[] =>
  JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: cần ${JSON.stringify(want)}, nhận ${JSON.stringify(got)}`];

const character = (file: string, about: string, poses: number, faces: number): Case => ({
  file,
  about,
  mistakes: i => [
    ...same('dạng', i.shape, 'character'),
    ...same('nguồn mặt', i.faceSource, 'own'),
    ...same('số dáng', i.poses.length, poses),
    ...same('số lớp mặt', i.faces.length, faces),
  ],
});

const built = (file: string, about: string, shape: Readable['shape'], items?: number): Case => ({
  file,
  about,
  mistakes: i => [...same('dạng', i.shape, shape), ...(items === undefined ? [] : same('số món', i.items.length, items))],
});

const TOLERANCE = 6;

const cases: Case[] = [
  // The old index recorded all 24 as having no face. The boxes were checked by eye, drawn over each pose.
  ...sampleFaces.map(
    ({ id, name, anchor }): Case => ({
      file: id,
      about: `${name}: có một mặt mẫu, dùng mặt chung`,
      mistakes: i => [
        ...same('nguồn mặt', i.faceSource, 'shared'),
        ...(i.sampleFace?.box.every((v, k) => Math.abs(v - anchor[k]!) <= TOLERANCE)
          ? []
          : [`điểm neo: cần khoảng ${anchor}, nhận ${i.sampleFace?.box}`]),
      ],
    }),
  ),
  character('psd_0d8580d685549e4d99ee', '大圣 (Tôn Ngộ Không)', 28, 73),
  character('psd_d264eb29820654a8f4a3', '列车长: ảnh thu nhỏ trống mặt nhưng file có mặt', 22, 122),
  character('psd_01a82ed1d575b263f811', '唐僧 (Đường Tăng)', 28, 121),
  character('psd_8ae5fe5e284a88bb7c7f', '少年卡卡西 (Kakashi trẻ), hai bộ mặt', 52, 146),
  character('psd_85d7d4e3345d63a92f25', '大筒木舍人 (Toneri): nhóm dáng tên là 组 1', 28, 122),
  character('psd_d36b0151b0143418fca8', '真狐: nhóm dáng tên là 动作表情', 28, 122),
  {
    file: 'psd_2055365aa7b9fca749bd',
    about: '卡卡西 (Kakashi): 28 dáng để rời, không có lớp mặt',
    mistakes: i => [...same('dạng', i.shape, 'character'), ...same('số dáng', i.poses.length, 28), ...same('nguồn mặt', i.faceSource, 'unseen')],
  },
  character('psd_370e50cf5369ee60b89e', '一柠: nhóm mặt nằm trong nhóm dáng', 28, 122),
  character('psd_5d513860b0ff4054b7c5', '新表情（张嘴闭嘴）: bộ mặt dùng chung, không có dáng', 0, 1353),
  character('psd_e61134ecbbdf13208531', '【新表情】豆豆眼: bộ mặt dùng chung, 73 mặt để rời không có nhóm', 0, 73),
  {
    file: 'psd_4885696c16cc6390e0cd',
    about: '齐天大圣: bộ 表情豆豆眼 còn nằm ở vị trí mặc định, lệch lên trán',
    mistakes: i => {
      const [main, dots] = i.faceSets;
      const [x, y] = dots?.shift ?? [0, 0];
      return [
        ...same('bộ chính', main, { name: '表情', shift: [0, 0] }),
        ...(Math.abs(x + 12) <= TOLERANCE && Math.abs(y - 62) <= TOLERANCE ? [] : [`độ dời: cần khoảng -12,62, nhận ${dots?.shift}`]),
      ];
    },
  },
  {
    file: 'psd_4d1080e9a0b786fa0c17',
    about: 'Q版白卫衣男: bộ mắt chấm được đặt tay, không được dời',
    mistakes: i => same('độ dời', i.faceSets.map(s => s.shift), [[0, 0], [0, 0]]),
  },
  built('psd_ce434a6d55bca4559a37', 'Tám món trong một file, có phong thư, lớp không có tên thật', 'sheet', 8),
  built('psd_a4879872da707f211a5a', 'Đấu trường vẽ bằng hai mươi mấy lớp, không lớp nào tự phủ kín', 'scene'),
  built('psd_e6345fafa419569e831c', 'Phòng mổ: tranh nền thường gặp nhất, một lớp đặc phủ kín', 'scene', 1),
  built('psd_c98dd9bc58f171fec1e6', '黄河: tranh nền gom hết vào một nhóm', 'scene', 1),
  built('psd_5bc93deb3b10053c91fd', 'Phòng trống có chiếc giường: không còn lớp, chỉ có ảnh đã gộp', 'merged', 0),
  built('psd_32c8b99bcae4a7f023c2', '情绪贴纸: 39 nhãn dán gom trong một nhóm, hầu hết đang ẩn', 'sheet', 39),
  built('psd_29b264714e886c79e465', 'Xe cứu thương trên phông trắng: một món, không phải bối cảnh', 'single', 1),
];

export default function exam(library: Library): Question<{ file: typeof LibraryFile }, { index: typeof AssetIndex }>[] {
  const byId = new Map(library.files.map(f => [f.id, f]));
  const missing = cases.filter(c => !byId.has(c.file));
  if (missing.length) throw Error(`Kho thiếu file của đề thi: ${missing.map(c => `${c.about} (${c.file})`).join('; ')}`);
  return cases.map(c => ({
    about: `${c.about} (${c.file})`,
    input: { file: byId.get(c.file)! },
    mistakes: ({ index }) => (index.status === 'ok' ? c.mistakes(index) : [index.reason]),
  }));
}
