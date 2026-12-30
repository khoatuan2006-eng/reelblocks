// Asks the command how the film stands, and keeps the map, the panel and the gates in step with it.
import { ring, bell } from './bell.js';
import { $, ask, clock, GONE, h, NAMES, notice } from './dom.js';
import { enterGate, refreshGate } from './gates.js';
import { drawMap, fly, follow, forget, listen, reveal } from './map.js';
import { enterOwn, lack, refreshOwn } from './own.js';
import { drawSide } from './side.js';

const model = {
  drawn: [], steps: [], title: '', running: true, past: false, gone: false, ready: false, open: null, pick: { tab: 'out' }, unfolded: new Set(),
  /** Jobs that ended never change, so each is asked for once. */
  jobs: new Map(),
  logs: new Map(),
  story() {
    return this.jobs.get(this.steps.find(s => s.at === 'facts' && s.state === 'done')?.key)?.outputs.story?.data;
  },
  /** The newest picture of every cut a director has put down so far. */
  partial(steps) {
    const cuts = new Map();
    for (const step of steps) for (const e of this.logs.get(step.key) ?? []) if (e.kind === 'used' && !e.failed && e.tool === 'cut.put') e.parts.filter(p => p.picture).forEach((p, i) => cuts.set(`${e.input.cuts[0].id}/${i}`, p.picture));
    return [...cuts].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([, p]) => p).slice(0, 12);
  },
};
let chosen = null, wanted = {}, asking = false;

const DOING = { facts: 'Đang đọc truyện', scout: 'Đang dò kho', index: 'Đang đọc file', sheet: 'Đang vẽ xem thử', describe: 'Đang lập thẻ', cast: 'Đang chọn tài nguyên', join: 'Đang gom tài nguyên', timing: 'Đang đọc lời', pack: 'Đang gom gói', hands: 'Đang lấy chỗ cầm', direct: 'Đang dựng', render: 'Đang xuất', video: 'Đang ghép phim' };
const label = n => n.label ?? NAMES[n.name];
const IDE = { nobody: ['so', 'Chưa có IDE nào vào. Mở IDE ở thư mục ide-workspace.'], free: ['', 'IDE đang chờ việc'], busy: ['good', 'IDE đang làm'], silent: ['bad', 'IDE im lặng'] };

function news(nodes) {
  const of = state => nodes.filter(n => n.state === state), chips = [], failed = of('failed'), waiting = of('waiting'), busy = of('running'), go = n => () => (fly(n.id), open(n));
  if (model.gone) chips.push(h('p', { class: 'broke' }, GONE));
  for (const n of failed.slice(0, 3)) chips.push(h('button', { class: 'broke', onclick: go(n) }, `Hỏng: ${label(n).toLowerCase()}`));
  for (const n of waiting) chips.push(model.past ? h('p', {}, `Dừng ở: ${label(n).toLowerCase()}`) : h('button', { class: 'call', onclick: () => open(n) }, `Chờ bạn: ${label(n).toLowerCase()}`));
  for (const n of busy.slice(0, 2)) chips.push(h('button', { onclick: go(n) }, h('i', { class: 'spin' }), `${DOING[n.name]}${n.nth ? ` cảnh ${n.nth}` : ''}${n.many ? ` ${n.done}/${n.steps.length}` : ''}`, h('span', { class: 'tick', 'data-since': String(n.since) }, clock(Date.now() - n.since))));
  if (busy.length > 2) chips.push(h('p', {}, `và ${busy.length - 2} việc nữa`));
  if (!chips.length) chips.push(h('p', {}, model.past && !nodes.some(n => n.name === 'video' && n.state === 'done') ? 'Phim này chưa làm xong' : model.running ? 'Đang chạy…' : 'Đã xong'));
  if (!model.gone && lack(model.missing)) chips.push(h('button', { onclick: () => enterOwn(model, look) }, lack(model.missing)));
  const sign = chips.map(c => c.className + c.textContent.replace(/\d+:\d\d$/, '')).join('|');
  if ($('news').dataset.sign !== sign) ($('news').dataset.sign = sign), $('news').replaceChildren(...chips);
  $('title').textContent = model.title;
  way(nodes);
  bell(!model.past && !model.gone);
  if (!model.past && model.ready) ring({ title: model.title, gone: model.gone, wants: model.running ? [] : [...waiting, ...failed].map(n => ({ id: n.steps.find(s => s.gate)?.gate ?? `${n.id} ${n.steps.find(s => s.error)?.error}`, text: n.state === 'waiting' ? `Chờ bạn: ${label(n).toLowerCase()}` : `Hỏng: ${label(n).toLowerCase()}`, go: go(n) })), done: !model.running && nodes.some(n => n.name === 'video' && n.state === 'done') });
  const calls = model.past ? 0 : failed.length + waiting.length;
  document.title = `${calls ? `(${calls}) ` : ''}${model.title || 'reelblocks'}`;
  $('follow').hidden = model.past || !busy.length;
  $('ide').hidden = !model.ide;
  if (model.ide) {
    const { state, heard, called } = model.ide, [look, words] = called && state === 'nobody' ? ['', `${called} sẽ được gọi khi có việc`] : called && state === 'free' ? ['', `${called} đang rảnh`] : IDE[state];
    $('ide').className = look;
    $('ide').textContent = (called ? words.replace('IDE', called) : words) + (heard && state !== 'busy' ? `, lần cuối cách đây ${clock(Date.now() - heard)}` : '');
  }
}

/** How far the film is, by what the user has signed. */
function way(nodes) {
  const box = $('way'), scenes = model.story()?.scenes ?? [], done = at => model.steps.some(s => s.at === at && s.state === 'done');
  box.hidden = !nodes.some(n => n.name === 'facts');
  if (box.hidden) return;
  const signed = scenes.filter(s => done(`scene/${s.id}/okScene`)).length;
  const all = [['Truyện', done('facts')], ['Tài nguyên', done('okCasting')], [scenes.length ? `Xong ${signed} trên ${scenes.length} cảnh` : 'Các cảnh', scenes.length > 0 && signed === scenes.length], ['Phim', done('video')]], now = all.findIndex(([, ok]) => !ok);
  const sign = JSON.stringify(all);
  if (box.dataset.sign === sign) return;
  box.dataset.sign = sign;
  box.replaceChildren(...all.map(([name, ok], i) => h('li', { class: ok ? 'done' : i === now ? 'now' : '', 'aria-current': i === now && 'step' }, `${ok ? '✓ ' : ''}${name}`, i === 2 && scenes.length > 1 && !ok && h('progress', { max: scenes.length, value: signed, 'aria-hidden': 'true' }))));
}

const on = {
  click: node => open(node),
  again: () => ask('/again', {}).then(look, error => notice(error.message)),
  fold: lane => { model.unfolded.delete(lane); on.shut(); },
  shut: () => { model.open = null; draw(); },
  pick: change => { model.pick = { ...model.pick, ...change }; draw(); feed(); },
  want: (key, log) => { wanted = { key, log }; },
};
function open(node) {
  if (node.name === 'all') return model.unfolded.add(node.lane), draw();
  const gate = node.steps[0]?.gate;
  if (gate && !model.past) return enterGate(gate, label(node), model).catch(error => notice(error.message));
  model.open = node.id;
  model.pick = { tab: node.state === 'running' && node.kind === 'agent' ? 'how' : 'out' };
  draw();
  reveal(node.id);
  feed();
}

function draw() {
  const nodes = drawMap(model, on);
  drawSide(model, nodes, on);
  news(nodes);
  refreshGate(model);
  refreshOwn();
}

/** Fetches what is shown and not here yet. */
async function feed() {
  const need = new Set(model.steps.filter(s => s.key && s.state === 'done').map(s => s.key));
  if (wanted.key) need.add(wanted.key);
  // The job of a step at work has no results yet, so it is asked for again later.
  const ended = key => !model.steps.some(s => s.key === key && s.state !== 'done');
  const news = [...need].filter(key => !model.jobs.has(key) || (model.jobs.get(key).early && ended(key)));
  let changed = false;
  for (let i = 0; i < news.length; i += 8)
    await Promise.all(news.slice(i, i + 8).map(async key => {
      const job = await ask(`/job?key=${encodeURIComponent(key)}`).catch(() => null);
      if (job) (model.jobs.set(key, { ...job, early: !ended(key) }), (changed = true));
    }));
  const heard = new Set(model.steps.filter(s => s.state === 'running' && s.at.endsWith('direct')).map(s => s.key));
  if (wanted.key && wanted.log) heard.add(wanted.key);
  for (const key of heard) {
    const log = model.logs.get(key) ?? [], more = await ask(`/log?key=${encodeURIComponent(key)}&after=${log.at(-1)?.seq ?? 0}`).catch(() => []);
    if (more.length || !model.logs.has(key)) (model.logs.set(key, [...log, ...more]), (changed = true));
  }
  const first = !model.ready;
  model.ready = true;
  if (changed || first) draw();
}

async function look() {
  if (asking) return;
  asking = true;
  try {
    const state = await ask(`/state${chosen ? `?film=${encodeURIComponent(chosen)}` : ''}`);
    Object.assign(model, { ide: undefined, missing: undefined, past: false }, state, { gone: false });
    if (state.films) films(state);
    draw();
    await feed();
  } catch (error) {
    model.gone = error.message === GONE;
    if (!model.gone) model.title = error.message;
    // What is here stays to be looked at, and what was typed stays too.
    draw();
  } finally {
    asking = false;
  }
}

function films({ films, film }) {
  const pick = $('films'), sign = JSON.stringify(films);
  pick.hidden = films.length < 2;
  if (pick.dataset.sign === sign) return;
  pick.dataset.sign = sign;
  pick.replaceChildren(...films.map(f => h('option', { value: f.id, selected: f.id === film }, `${f.title}, ${new Date(f.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`)));
  pick.onchange = () => { chosen = pick.value; model.open = null; model.unfolded.clear(); model.ready = false; forget(); look(); };
}

listen();
addEventListener('keydown', e => { if (e.key === 'Escape' && model.open && !document.querySelector('dialog[open]')) on.shut(); });
setInterval(() => { for (const t of document.querySelectorAll('.tick')) t.textContent = clock(Date.now() - Number(t.dataset.since)); }, 1000);
new Worker('/beat.js').onmessage = look;
look();
