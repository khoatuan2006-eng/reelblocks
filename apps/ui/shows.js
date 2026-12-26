// How each kind of result is drawn: in full for the panel (SHOWS), and small for the face of a node (FACES).
import { cell, changed, figure, film, first, h, KINDS, line, opens, picture, tidy } from './dom.js';

const list = rows => h('ul', {}, rows.map(r => h('li', {}, r)));
const said = { seen: ['good', 'Thấy'], 'not seen': ['bad', 'Không thấy'], unsure: ['so', 'Không chắc'] };
export const verdict = v => h('b', { class: said[v][0] }, said[v][1]);

const scene = s => [
  h('h3', {}, `${first(tidy(s.id))}. ${s.title}`), h('p', {}, s.context.story), h('p', { class: 'dim' }, `Không khí: ${s.context.mood}`),
  s.beats.map(b => h('div', { class: 'beat' }, h('p', { class: 'quote' }, b.quote.trim()), list(b.mustSee.map(m => `${m.level === 'must' ? 'Phải thấy' : 'Nên thấy'}: ${m.what}`)))),
];
const need = n => h('div', { class: 'item' }, h('div', {}, h('b', {}, n.name), ` (${KINDS[n.kind]})`, h('p', { class: 'dim' }, n.looks)));
/** What was looked at and turned down. With nothing chosen the nearest are what the user decides by, so they are open. `take` is what a click on one does. */
export const turnedDown = ({ asset, passed }, take) => passed.length > 0 && h('details', { open: !asset }, h('summary', {}, asset ? `Đã loại ${passed.length} món khác` : `${passed.length} món gần nhất trong kho`),
  passed.map(p => h('div', { class: 'near' }, p.seen && cell(p.seen), h('div', {}, h('b', {}, p.name), h('p', {}, p.why), take && h('button', { class: 'soft', onclick: () => take(p) }, 'Lấy món này')))));
const choice = c => h('div', { class: 'item two' }, c.before ? changed(c) : c.asset ? figure(c.asset) : h('div', { class: 'figure none' }, 'Kho không có'), h('div', {}, h('b', {}, c.need.name), c.asset && h('p', {}, `"${c.asset.card.name}"`), h('p', { class: 'dim' }, c.why), c.mend && !c.before && c.asset && h('p', {}, `Cần sửa: ${c.mend}`),
  turnedDown(c)));
const megabytes = n => `${(n / 1e6).toFixed(1)} MB`;

/** By the type of the result. What is not here is shown as it is stored. */
export const SHOWS = {
  StorySource: s => [h('h3', {}, s.title), h('p', { class: 'quote' }, s.text.trim())],
  StoryFacts: s => [h('h3', {}, 'Cần có hình của'), s.needs.map(need), s.scenes.map(scene)],
  Scene: scene,
  AssetNeed: need,
  Voice: v => h('p', {}, `Giọng ${v.id}, tốc độ ${v.speed}`),
  LibraryFile: f => h('p', {}, h('b', {}, f.name), ` ${megabytes(f.bytes)}`),
  'LibraryFile[]': files => (files.length ? list(files.map(f => `${f.name} (${megabytes(f.bytes)})`)) : h('p', { class: 'dim' }, 'Không có file nào.')),
  AssetIndex: i => (i.status === 'unreadable' ? h('p', { class: 'bad' }, `${i.name}: không đọc được. ${i.reason}`) : h('p', {}, h('b', {}, i.name), ' đọc được. Danh sách lớp nằm ở Dữ liệu gốc.')),
  AssetSheet: s => s.pages.map(p => opens(p.picture, 'Ảnh xem thử')),
  AssetCards: c => c.cards.map(a => h('div', { class: 'item' }, h('div', {}, h('b', {}, a.name), h('p', {}, a.looks), h('p', { class: 'dim' }, `${a.era}. ${a.art}`)))),
  CastChoice: choice,
  'CastChoice[]': all => all.map(choice),
  CastingLock: l => [l.gaps.length > 0 && [h('h3', { class: 'so' }, 'Còn thiếu'), list(l.gaps.flatMap(g => g.lost.map(x => `${first(tidy(x.scene))}: ${x.what}`)))], l.remarks.length > 0 && [h('h3', {}, 'Để cân nhắc'), list(l.remarks.map(tidy))], h('h3', {}, 'Tài nguyên'), l.choices.map(choice)],
  TimingLock: t => t.beats.map(b => h('div', { class: 'sound' }, h('p', {}, `${first(tidy(b.beat))}, ${b.seconds.toFixed(1)} giây`), h('audio', { src: `/file/${b.file}`, controls: true, preload: 'none' }))),
  ScenePack: p => [scene(p.scene), h('h3', {}, 'Lời đọc'), SHOWS.TimingLock(p.timing), h('h3', {}, 'Tài nguyên'), p.cast.map(({ need: n, asset }) => h('div', { class: 'item two' }, figure(asset), h('div', {}, h('b', {}, n.name), h('p', { class: 'dim' }, asset.card.looks)))), p.absent.length > 0 && h('p', { class: 'so' }, `Kho không có: ${p.absent.map(a => a.name).join(', ')}`)],
  SceneBrief: b => [opens(b.who.picture, 'Ai là ai'), list(b.who.names.map(n => `${n.name}: ${n.looks}`)), scene(b.scene)],
  ScenePlan: p => h('p', {}, `${p.cuts.length} cut${p.music.length ? `, nhạc và tiếng nền: ${p.music.map(m => m.name ?? m.file.slice(0, 6)).join(', ')}` : ', không có nhạc'}. Từng con số nằm ở Dữ liệu gốc.`),
  FrameSet: f => f.cuts.map(c => h('div', { class: 'cut' }, h('p', {}, h('b', {}, first(tidy(c.cut))), ` ${c.seconds.toFixed(1)} giây`), h('div', { class: 'row' }, c.shots.map(s => opens(s.picture, `${tidy(c.cut)}, giây ${(s.moment * c.seconds).toFixed(1)}`))))),
  SceneState: s => h('p', { class: 'dim' }, `Ai đứng đâu khi hết cảnh, để cảnh sau nối tiếp: ${s.places.map(p => `${p.place} (${p.things.length})`).join(', ')}`),
  ReviewReport: r => [h('p', { class: r.passed ? 'good' : 'bad' }, r.passed ? 'Đạt' : 'Chưa đạt'), h('ul', { class: 'saw' }, r.answers.map(a => h('li', {}, verdict(a.verdict), h('span', {}, tidy(a.sees))))), r.faults.length > 0 && [h('h3', {}, 'Góp ý'), h('ul', { class: 'saw' }, r.faults.map(f => h('li', {}, h('b', { class: f.weight === 'wrong' ? 'bad' : 'so' }, first(tidy(f.cut ?? 'cả cảnh'))), h('span', {}, tidy(f.what)))))]],
  SceneVideo: v => [film(v.file), h('p', { class: 'dim' }, `${(v.frames / 30).toFixed(1)} giây, độ to ${v.loudness.toFixed(1)} LUFS`)],
  'SceneVideo[]': all => all.map(v => [h('h3', {}, first(tidy(v.scene))), film(v.file)]),
  Video: v => [film(v.file), h('p', { class: 'dim' }, `${v.seconds.toFixed(1)} giây, độ to ${v.loudness.toFixed(1)} LUFS`)],
};
const PORTS = { source: 'Truyện', story: 'Truyện đã đọc', files: 'File hợp với truyện', fresh: 'File cần lập thẻ', index: 'File đã đọc', sheet: 'Ảnh xem thử', cards: 'Thẻ', need: 'Thứ cần có', choice: 'Lựa chọn', choices: 'Các lựa chọn', casting: 'Tài nguyên', timing: 'Lời đọc', voice: 'Giọng', pack: 'Gói cảnh', brief: 'Đề bài cho người soát', before: 'Cuối cảnh trước', plan: 'Bản dựng', frames: 'Khung hình', state: 'Cuối cảnh', report: 'Kết quả soát', video: 'Video', scene: 'Cảnh', scenes: 'Các cảnh', item: 'Thứ cần duyệt', file: 'File' };

export function show({ type, data }) {
  if (data === null) return h('p', { class: 'dim' }, 'Không có.');
  try {
    // "SceneState@1?" is version 1 of something that may be missing.
    const how = SHOWS[type.replace(/@\d+|\?$/g, '')];
    if (how) return how(data);
  } catch {
    // A result of an older version has another shape.
  }
  return h('pre', {}, JSON.stringify(data, null, 1));
}
export const ports = all => Object.entries(all).map(([port, one]) => h('section', {}, h('h3', { class: 'port' }, PORTS[port] ?? port), show(one)));

const out = (jobs, port) => jobs.flatMap(j => (j.outputs[port] ? [j.outputs[port].data] : []));
const grid = (columns, cells, ratio = '16 / 9') => h('div', { class: 'grid', style: { gridTemplateColumns: `repeat(${columns}, 1fr)` } }, cells.map(c => h('div', { class: `cell ${c.fit ? 'fit' : ''}`, style: { aspectRatio: c.ratio ?? ratio } }, c.show, c.name && h('small', { title: c.name }, c.name))));
/** The picture in the middle of a cut. */
const middle = c => c.shots.reduce((a, b) => (Math.abs(b.moment - 0.5) < Math.abs(a.moment - 0.5) ? b : a)).picture;

/** What the reviewer did not surely see, in the words of the scene. */
export function missedIn(report, brief) {
  const asked = new Map((brief?.scene.beats ?? []).flatMap(b => b.mustSee.map(m => [m.id, m.what])));
  return report.answers.filter(a => a.verdict !== 'seen').map(a => `${said[a.verdict][1]}: ${asked.get(a.mustSee) ?? tidy(a.mustSee)}`);
}

/** By the node: `full` is its face (`bare` when it needs no margins), `brief` the one thing left of it when it is seen from afar */
const FACES = {
  source: { full: ([j]) => { const s = j.inputs.source.data; return h('p', { class: 'clip', style: { webkitLineClamp: 7 } }, s.text.trim()); }, brief: ([j]) => j.inputs.source.data.title },
  facts: { full: jobs => out(jobs, 'story').map(s => [s.scenes.slice(0, 6).map((c, i) => h('p', {}, h('b', {}, `Cảnh ${i + 1} `), c.title)), s.scenes.length > 6 && h('p', { class: 'dim' }, `và ${s.scenes.length - 6} cảnh nữa`), h('p', { class: 'dim clip', style: { webkitLineClamp: 3 } }, `Cần có: ${s.needs.map(n => n.name).join(', ')}`)]), brief: jobs => out(jobs, 'story').map(s => `${s.scenes.length} cảnh, ${s.needs.length} thứ`)[0] },
  scout: { full: jobs => out(jobs, 'files').map((f, i) => h('p', {}, `${f.length} file hợp, ${out(jobs, 'fresh')[i].length} file cần lập thẻ`)), brief: jobs => `${out(jobs, 'files')[0]?.length ?? 0} file` },
  sheet: { bare: true, full: jobs => grid(3, out(jobs, 'sheet').slice(0, 9).map(s => ({ show: picture(s.pages[0].picture) }))) },
  describe: { full: jobs => h('p', { class: 'clip', style: { webkitLineClamp: 4 } }, out(jobs, 'cards').flatMap(c => c.cards.map(a => a.name)).join(', ')), brief: jobs => `${out(jobs, 'cards').flatMap(c => c.cards).length} thẻ` },
  cast: { bare: true, full: jobs => {
    const all = out(jobs, 'choice'), places = all.filter(c => c.need.kind === 'place' && c.asset), rest = all.filter(c => !places.includes(c)), cut = rest.slice(0, 12);
    return h('div', { class: 'grid' }, places.length > 0 && grid(places.length === 1 ? 1 : 2, places.slice(0, 4).map(c => ({ show: picture(c.asset.pictures[0].picture), name: c.need.name }))), cut.length > 0 && grid(4, cut.map(c => ({ show: c.asset ? figure(c.asset) : h('div', { class: 'none' }, 'Kho không có'), name: c.need.name, fit: true, ratio: '3 / 5' }))));
  } },
  edit: { full: jobs => {
    const done = out(jobs, 'choice').filter(c => c.before);
    return done.length ? grid(2, done.slice(0, 6).map(c => ({ show: figure(c.asset), name: c.need.name, fit: true, ratio: '1' }))) : h('p', { class: 'dim' }, 'Không món nào phải sửa');
  }, brief: jobs => `${out(jobs, 'choice').filter(c => c.before).length} món đã sửa` },
  faceSheet: { bare: true, full: jobs => grid(3, out(jobs, 'sheet').slice(0, 6).map(s => ({ show: picture(s.pages[0].picture) }))) },
  faceWords: { full: jobs => h('p', { class: 'clip', style: { webkitLineClamp: 4 } }, out(jobs, 'words').flatMap(w => w.faces.map(f => f.moods.join(', '))).join('; ')), brief: jobs => `${out(jobs, 'words').flatMap(w => w.faces).length} mặt` },
  timing: { bare: true, full: (jobs, all) => h('div', { class: 'lines' }, jobs.slice(0, 4).map(j => { const b = j.outputs.timing?.data.beats[0]; return b && line(j.inputs.scene.data.beats[0].quote.trim(), b.file); }), jobs.length > 4 && h('p', { class: 'dim more' }, `và ${all - 4} cảnh nữa`)), brief: jobs => `${jobs.length} cảnh có lời` },
  direct: { bare: true, full: jobs => out(jobs, 'frames').map(f => grid(3, f.cuts.slice(0, 12).map(c => ({ show: picture(middle(c), tidy(c.cut)), name: f.cuts.length > 12 ? '' : undefined })))) },
  review: { full: jobs => jobs.filter(j => j.outputs.report).map(j => {
    const r = j.outputs.report.data, missed = missedIn(r, j.inputs.brief?.data), ok = r.answers.length - missed.length;
    return [
      h('p', {}, h('b', { class: missed.length ? 'so' : 'good' }, `Thấy rõ ${ok} trên ${r.answers.length} điều. `), !r.faults.length && 'Không có góp ý.'),
      missed.length > 0 && h('p', { class: 'clip' }, missed.join('\n')),
      r.faults.length > 0 && [h('p', {}, `${r.faults.length} góp ý:`), h('p', { class: 'dim clip', style: { webkitLineClamp: 3 } }, tidy(r.faults[0].what))],
    ];
  }), brief: jobs => out(jobs, 'report').map(r => `Thấy ${r.answers.filter(a => a.verdict === 'seen').length}/${r.answers.length}`)[0] },
  render: { bare: true, full: jobs => out(jobs, 'video').map(v => film(v.file)) },
  video: { bare: true, full: jobs => out(jobs, 'video').map(v => film(v.file)) },
  // A scene that is signed, in one row.
  all: { bare: true, full: jobs => out(jobs, 'frames').map(f => grid(8, f.cuts.slice(0, 8).map(c => ({ show: picture(middle(c), tidy(c.cut)) })), '5 / 4')) },
};
export const isBare = name => Boolean(FACES[name]?.bare);
/** The face of a node, or null for results of an older version, which have another shape. */
export function faceOf(name, jobs, all) {
  try {
    const face = FACES[name];
    return { show: face.full(jobs, all), brief: face.brief?.(jobs) };
  } catch {
    return null;
  }
}
export const partOf = pictures => grid(3, pictures.map(p => ({ show: picture(p) })));
