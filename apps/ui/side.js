// The panel of one node: what went in, what came out, how it was done, and the bare data.
import { $, clock, h, NAMES, opens, tidy, whoOf } from './dom.js';
import { ports } from './shows.js';

let nameOf = id => id;
const need = input => (input?.need ? ` của ${nameOf(input.need)}` : '');
/** What a use of a tool means, in the words of the user. A tool that is not here is told by its name. */
export const DOINGS = {
  'stage.put': i => `Bày sân khấu: ${i.things.map(t => t.name).join(', ')}`, 'action.put': i => `Ghi hành động: ${i.actions.map(a => a.id).join(', ')}`, 'cut.put': i => tidy(`Đặt máy quay cut ${i.cuts.map(c => c.id).join(', ')}`), 'plan.set_effects': () => 'Đặt hiệu ứng của nơi chốn', 'plan.set_sounds': () => 'Đặt nhạc và tiếng động', 'plan.read': () => 'Đọc lại những gì đã ghi',
  'plan.change': i => tidy(`Chỉnh ${i.changes.map(c => c.at).join(', ')}`), 'plan.drop': i => tidy(`Bỏ ${[...(i.actions ?? []), ...(i.cuts ?? [])].join(', ')}`), 'plan.open': i => tidy(`Mở khóa cut ${i.cuts.join(', ')}: ${i.why}`), 'plan.view': i => tidy(`Xem kỹ cut ${i.cut}`), 'plan.overview': () => 'Xem lại cả cảnh',
  'cast.look': i => `Xem các ${i.show === 'faces' ? 'mặt' : 'dáng'}${need(i)}`, 'cast.mark': i => `${i.spots?.length ? 'Đánh dấu chỗ gắn trên' : 'Xem kỹ'} hình ${i.picture}${need(i)}`, 'cast.refuse': i => `Trả lại tài nguyên${need(i)}`, 'sounds.look': () => 'Xem danh sách nhạc', 'frames.closer': () => 'Phóng to để soát lại',
  'story.put_needs': i => `Ghi ${i.needs.length} thứ cần có hình`, 'story.put_scene': i => `Ghi cảnh "${i.title}"`, 'story.show': () => 'Xem lại bài đang làm',
  'board.set_idea': () => 'Ghi ý của cảnh', 'board.put_place': () => 'Bố trí một nơi', 'board.put_cut': i => tidy(`Phác cut ${i.id}`), 'board.drop_cut': i => tidy(`Bỏ cut ${i.id}`), 'board.show': () => 'Đọc lại phân cảnh', 'board.sketch': () => 'Xem ảnh phác cả cảnh',
  'edit.look': i => (i.picture ? `Xem kỹ hình ${i.picture}` : 'Xem hình gốc và bảng màu'), 'edit.try': i => `Thử sửa: ${i.steps.map(s => ({ recolour: 'đổi màu', erase: 'bỏ chi tiết', add: 'ghép thêm', shatter: 'đập vỡ' })[s.do]).join(', ')}`,
  'assets.reference': () => 'Xem hình tham khảo', 'generate.try': () => 'Thử vẽ đạo cụ',
  'assets.discover': () => 'Tìm tranh theo tên và hình', 'assets.chosen': () => 'Lấy thẻ của món đã chọn',
  'library.search': () => 'Tìm file theo tên', 'assets.search': () => 'Tìm trong kho thẻ', 'assets.compare': () => 'So các ứng viên', 'assets.view': () => 'Xem kỹ ứng viên', submit: () => 'Nộp bài',
};
const doing = (tool, input) => { try { return DOINGS[tool](input); } catch { return tool; } };
const textOf = parts => parts.flatMap(p => (p.text ? [p.text] : [])).join('\n');

function told(e, from) {
  const row = (words, ...more) => h('li', { class: e.failed ? 'refused' : '' }, h('time', {}, clock(Date.parse(e.at) - from)), h('div', {}, h('p', {}, words), more));
  if (e.kind === 'started') return row(`Bắt đầu${e.by ? `, người làm: ${whoOf(e.by)}` : ''}`);
  if (e.kind === 'taken') return row(`${whoOf(e.by)} nhận việc`);
  if (e.kind === 'done') return row(h('b', { class: 'good' }, 'Xong'));
  if (e.kind === 'sent back') return row(h('b', { class: 'so' }, 'Trả việc lại cho bước trước'), e.notes.map(n => h('p', {}, tidy(n.text))));
  if (e.kind === 'asked') {
    const words = e.text || e.trouble || e.error || e.why;
    return words ? row(e.kind === 'asked' && e.by ? `${whoOf(e.by)} dừng khi chưa nộp` : e.text ? 'Model nói' : 'Trục trặc', h('p', { class: 'dim quote' }, tidy(words))) : null;
  }
  const text = textOf(e.parts), pictures = e.parts.filter(p => p.picture), name = e.late ? 'Hết giờ, nộp bản đang có' : doing(e.tool, e.input);
  return row([name, e.failed && h('b', { class: 'bad' }, e.tool === 'submit' ? ': bị trả lại' : ': không được')], e.failed && h('p', { class: 'quote' }, tidy(text)), pictures.length > 0 && h('div', { class: 'mini' }, pictures.map(p => opens(p.picture, name))),
    h('details', {}, h('summary', {}, 'Chi tiết'), h('p', { class: 'dim' }, 'Gửi vào'), h('pre', {}, JSON.stringify(e.input, null, 1)), !e.failed && text && [h('p', { class: 'dim' }, 'Chữ trả về'), h('p', { class: 'quote' }, text)]));
}

function doings(log, step) {
  if (!log) return h('p', { class: 'dim' }, 'Đang mở sổ…');
  if (!log.length) return h('p', { class: 'dim' }, 'Sổ không có gì về việc này. Việc làm trước khi có màn hình theo dõi thì không được ghi.');
  // Work that was cut short and begun again is one job, timed anew at every start.
  const fromOf = e => Date.parse((log.findLast(s => s.kind === 'started' && s.seq <= e.seq) ?? log[0]).at), acts = log.filter(e => e.kind !== 'started');
  return [
    step.state === 'running' && h('p', { class: 'last' }, 'Thao tác cuối cách đây ', h('span', { class: 'tick', 'data-since': String(Date.parse((acts.at(-1) ?? log[0]).at)) }, clock(Date.now() - Date.parse((acts.at(-1) ?? log[0]).at)))),
    !log.some(e => e.kind === 'used') && h('p', { class: 'dim' }, step.state === 'running' ? 'Chưa có thao tác nào.' : 'Việc này được làm trước khi có màn hình theo dõi, nên từng thao tác không được ghi.'),
    h('ol', { class: 'told' }, log.map(e => told(e, fromOf(e)))),
  ];
}

const itemName = (step, model) => {
  const job = model.jobs.get(step.key), id = step.at.split('/').at(-1), data = job?.inputs;
  return data?.need?.data.name ?? data?.choice?.data.need.name ?? data?.file?.data.name ?? data?.index?.data.name ?? data?.scene?.data.title ?? model.story()?.needs.find(n => n.id === id)?.name ?? id;
};
const MARK = { done: '', failed: ' (hỏng)', running: ' (đang làm)', blocked: ' (chưa tới lượt)', stopped: ' (dừng giữa chừng)', waiting: '' };

let drawn = '';
/** Draws the panel of the open node, if anything about it changed. */
export function drawSide(model, nodes, on) {
  const side = $('side'), node = nodes.find(n => n.id === model.open);
  side.hidden = !node;
  if (!node) return void (drawn = '');
  nameOf = id => model.story()?.needs.find(n => n.id === id)?.name ?? id;
  const { pick } = model, step = node.steps.find(s => s.at === pick.at) ?? node.steps.find(s => s.state === 'running') ?? node.steps.find(s => s.state === 'failed') ?? node.steps[0], tries = step?.tries ?? [];
  const key = tries.some(t => t.key === pick.key) ? pick.key : step?.key, job = key && model.jobs.get(key), log = key && model.logs.get(key), old = tries.find(t => t.key === key), agent = node.kind === 'agent';
  const tab = pick.tab === 'how' && !agent ? 'out' : pick.tab;
  on.want(key, tab === 'how');
  const sign = JSON.stringify([node.id, tab, key, step?.at, step?.state, step?.error, Boolean(job), Object.keys(job?.outputs ?? {}), tab === 'how' && log?.length, tries, node.steps.map(s => s.state), model.running, node.first]);
  if (sign === drawn) return;
  const page = side.querySelector('.page'), same = page?.dataset.of === `${node.id} ${tab} ${key}`, live = tab === 'how' && step?.state === 'running' && key === step.key;
  // At work the newest line is what counts, until the user scrolls up to read.
  const end = live && (!same || page.scrollHeight - page.scrollTop - page.clientHeight < 40), scroll = same ? page.scrollTop : 0;
  drawn = sign;
  const latest = key === step?.key;
  const body = {
    in: () => (node.name === 'source' ? h('p', { class: 'dim' }, 'Đây là file truyện bạn đưa vào.') : job ? ports(job.inputs) : h('p', { class: 'dim' }, step?.key ? 'Đang mở…' : 'Chưa có gì, vì chưa tới lượt.')),
    out: () => {
      if (!step || step.state === 'blocked') return h('p', { class: 'dim' }, `Chưa có gì: ${node.first ?? 'chưa tới lượt'}.`);
      if (node.name === 'source') return job && ports({ source: job.inputs.source });
      return [
        old?.notes.length > 0 && h('div', { class: 'back' }, h('b', {}, 'Bị trả lại với góp ý:'), old.notes.map(n => h('p', {}, n.about && h('b', {}, `${tidy(nameOf(n.about))}: `), tidy(n.text)))),
        latest && step.state === 'failed' && h('div', { class: 'back' }, h('b', { class: 'bad' }, 'Hỏng'), h('p', { class: 'quote' }, tidy(step.error)), !model.past && h('button', { class: 'solid', disabled: model.running, onclick: on.again }, model.running ? 'Đợi việc khác chạy xong' : 'Chạy lại')),
        latest && step.state === 'running' && h('p', { class: 'dim' }, agent ? 'Đang làm. Xem từng thao tác ở Quá trình.' : 'Đang làm.'),
        latest && step.state === 'stopped' && h('p', { class: 'so' }, 'Lệnh dừng khi việc này đang làm dở.'),
        job?.sentBack && h('div', { class: 'back' }, h('b', {}, 'Không làm, trả lại bước trước:'), job.sentBack.notes.map(n => h('p', {}, tidy(n.text)))),
        job && Object.keys(job.outputs).length > 0 && ports(job.outputs),
        latest && step.state === 'waiting' && h('p', {}, 'Bước này đang chờ duyệt.'),
      ];
    },
    how: () => (step?.key ? doings(log, latest ? step : { state: 'done' }) : h('p', { class: 'dim' }, 'Chưa tới lượt.')),
    raw: () => (job ? h('pre', {}, JSON.stringify({ 'nhận vào': data(job.inputs), 'trả ra': data(job.outputs) }, null, 1)) : h('p', { class: 'dim' }, 'Chưa có gì.')),
  };
  const tabs = { in: 'Nhận vào', out: 'Trả ra', ...(agent && { how: 'Quá trình' }), raw: 'Dữ liệu gốc' };
  side.replaceChildren(
    h('div', { class: 'cap' }, h('h2', {}, node.label ?? NAMES[node.name]), node.lane && model.unfolded.has(node.lane) && h('button', { class: 'soft', onclick: () => on.fold(node.lane) }, 'Thu gọn cảnh'), h('button', { class: 'soft', onclick: on.shut }, 'Đóng')),
    h('div', { class: 'picks' },
      node.many && node.steps.length > 1 && h('select', { 'aria-label': 'Chọn từng việc', onchange: e => on.pick({ at: e.target.value, key: undefined }) }, node.steps.map(s => h('option', { value: s.at, selected: s === step }, itemName(s, model) + MARK[s.state]))),
      tries.length > 1 && h('div', { class: 'tries', role: 'group', 'aria-label': 'Các lần làm' }, tries.map((t, i) => h('button', { ariaPressed: String(t.key === key), onclick: () => on.pick({ key: t.key }) }, `Lần ${i + 1}${t.key === step.key ? ', đang dùng' : ''}`)))),
    h('div', { class: 'tabs', role: 'tablist' }, Object.entries(tabs).map(([id, name]) => h('button', { role: 'tab', ariaSelected: String(id === tab), onclick: () => on.pick({ tab: id }) }, name))),
    h('div', { class: 'page', tabIndex: 0, 'data-of': `${node.id} ${tab} ${key}` }, body[tab]()),
  );
  const now = side.querySelector('.page');
  now.scrollTop = end ? now.scrollHeight : scroll;
}
const data = all => Object.fromEntries(Object.entries(all).map(([port, one]) => [port, one.data]));
