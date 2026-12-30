// The film as a map: what every node made, and what goes where. Kept up to date piece by piece, so that a film that plays goes on playing.
import { $, clock, h, long, NAMES, tidy } from './dom.js';
import { faceOf, isBare, partOf } from './shows.js';

/**
 * Where a node stands: left edge and width of its column. Those with the same `stack` stand over one another, in
 * the order of the flow. A node of a flow must be here. The map is as narrow as can be, because its width decides how small the words
 * get when all of it is in sight; a window has height to spare.
 */
export const PLACES = {
  source: { x: 0, w: 270, stack: 'story' }, facts: { x: 0, w: 270, stack: 'story' },
  scout: { x: 340, w: 230, stack: 'library' }, index: { x: 340, w: 230, stack: 'library' }, sheet: { x: 340, w: 230, stack: 'library' }, describe: { x: 340, w: 230, stack: 'library' },
  asks: { x: 640, w: 350, stack: 'cast' }, cast: { x: 640, w: 350, stack: 'cast' }, edit: { x: 640, w: 350, stack: 'cast' }, join: { x: 640, w: 350, stack: 'cast' }, okCasting: { x: 640, w: 350, stack: 'cast' }, faceList: { x: 640, w: 350, stack: 'cast' }, faceSheet: { x: 640, w: 350, stack: 'cast' }, faceWords: { x: 640, w: 350, stack: 'cast' }, faces: { x: 640, w: 350, stack: 'cast' }, timing: { x: 640, w: 350, stack: 'cast' },
  pack: { x: 1050, w: 40 }, hands: { x: 1050, w: 40 }, direct: { x: 1140, w: 570 }, render: { x: 1140, w: 300 }, okScene: { x: 1470, w: 240 }, all: { x: 1140, w: 570 },
  video: { x: 1780, w: 430 },
};
const LANE = ['pack', 'hands', 'direct', 'render', 'okScene'];
const DOTS = new Set(['index', 'asks', 'join', 'faceList', 'faces', 'pack', 'hands']);
/** They only help: one file that cannot be read stops nothing. */
const HELPERS = new Set(['scout', 'index', 'sheet', 'describe', 'faceSheet', 'faceWords']);

/** Every node with its steps, as things stand. */
export function nodesOf(model) {
  const top = model.drawn.filter(d => !d.name.includes('.') && !LANE.includes(d.name)), inner = model.drawn.filter(d => !top.includes(d)), nodes = [];
  const put = (id, name, steps, more = {}) => nodes.push({ id, name, steps, ...more, ...stateOf(name, steps, model) });
  if (top.some(d => d.name === 'facts')) put('source', 'source', model.steps.filter(s => s.at === 'facts').map(s => ({ ...s, state: 'done', ms: undefined })));
  for (const { name, many, kind } of top) put(name, name, model.steps.filter(s => (many ? s.at.startsWith(`${name}/`) : s.at === name)), { many, kind });
  if (!inner.length) return nodes;
  const lanes = inner[0].name.includes('.') ? (model.story()?.scenes.map(s => ({ prefix: `scene/${s.id}/`, title: s.title })) ?? [{ prefix: 'scene/?/', title: '' }]) : [{ prefix: '', title: '' }];
  for (const [i, { prefix, title }] of lanes.entries()) {
    const own = model.steps.filter(s => s.at.startsWith(prefix) && LANE.includes(s.at.slice(prefix.length))), signed = own.some(s => s.at === `${prefix}okScene` && s.state === 'done'), direct = own.find(s => s.at === `${prefix}direct`);
    const before = lanes[i - 1], begun = own.some(s => s.state !== 'blocked');
    // One row for a scene that is done, and for one that has to wait for its turn.
    const folded = lanes.length > 1 && (signed || (i > 0 && !begun)) && !model.unfolded.has(prefix);
    const first = before && !model.steps.some(s => s.at === `${before.prefix}okScene` && s.state === 'done') ? `chờ cảnh ${i}` : undefined;
    const label = name => (lanes.length > 1 && name !== 'pack' ? `${NAMES[name]} ${i + 1}` : NAMES[name]);
    for (const d of inner) {
      const name = d.name.split('.').at(-1);
      if (folded && name !== 'pack') continue;
      put(`${prefix}${name}`, name, own.filter(s => s.at === `${prefix}${name}`), { kind: d.kind, lane: prefix, nth: i + 1, label: label(name), first });
    }
    if (folded) put(`${prefix}all`, 'all', direct ? [direct] : [], { lane: prefix, nth: i + 1, label: `Cảnh ${i + 1}`, title, first });
  }
  return nodes;
}

function stateOf(name, steps, model) {
  const count = s => steps.filter(x => x.state === s).length, done = count('done'), failed = count('failed');
  const state = count('running') ? 'running' : count('waiting') ? 'waiting' : count('stopped') ? 'stopped' : failed && (!HELPERS.has(name) || !done) ? 'failed' : done ? 'done' : 'idle';
  const busy = steps.filter(s => s.state === 'running'), since = busy.length ? Math.min(...busy.map(s => s.since)) : undefined;
  return { state, done, failed, since, jobs: steps.filter(s => s.state === 'done').map(s => model.jobs.get(s.key)).filter(Boolean) };
}

function wiresOf(model, nodes) {
  const ids = new Set(nodes.map(n => n.id)), lanes = [...new Set(nodes.flatMap(n => (n.lane === undefined ? [] : [n.lane])))];
  const place = (name, lane) => { const last = name.split('.').at(-1); if (!LANE.includes(last)) return name; return ids.has(lane + last) ? lane + last : `${lane}all`; };
  const wires = new Map();
  const add = (a, b) => a !== b && ids.has(a) && ids.has(b) && wires.set(`${a}>${b}`, [a, b]);
  for (const { name, from } of model.drawn) for (const lane of name.includes('.') || LANE.includes(name) || from.some(f => f.includes('.')) ? lanes : ['']) for (const f of from) add(place(f, lane), place(name, lane));
  add('source', 'facts');
  // A wire that only skips what lies between tells nothing new here. The panel shows all that goes in.
  const next = Map.groupBy(wires.values(), w => w[0]), reaches = (a, b, seen = new Set()) => (next.get(a) ?? []).some(([, c]) => c === b || (!seen.has(c) && seen.add(c) && reaches(c, b, seen)));
  return [...wires.values()].filter(([a, b]) => !(next.get(a) ?? []).some(([, c]) => c !== b && reaches(c, b)));
}

/** Below this size the words on the nodes cannot be read, and each says one thing only. */
const FAR = 0.6;
const kept = new Map(), at = {};
let view = { x: 0, y: 0, k: 1 }, grab = null, moved = false, aim = null, size = [1, 1];
export const follow = { on: true };

function draw(node, model, on) {
  const { id, name, state, steps, jobs, lane, label = NAMES[name], since, done, failed } = node, gate = name.startsWith('ok'), dot = DOTS.has(name);
  const tries = new Set(steps.flatMap(s => s.tries.map(t => t.key))).size, takes = node.many || steps.length > 1 ? 0 : tries;
  const ms = steps.reduce((n, s) => n + (s.ms ?? 0), 0), many = node.many && steps.length > 0;
  const words = [many && `${done} trên ${steps.length}`, failed > 0 && state !== 'failed' && `${failed} hỏng`, state === 'done' && !many && long(ms), state === 'idle' && (node.first ?? 'chưa tới lượt'), state === 'failed' && 'hỏng', state === 'stopped' && 'dừng giữa chừng', name === 'all' && node.title].filter(Boolean).join(', ');
  const click = () => { if (!moved) on.click(node); };
  let inside, brief = null, bare = isBare(name);
  if (gate) inside = state === 'waiting' ? label ?? NAMES[name] : state === 'done' ? '✓' : state === 'failed' ? '!' : '';
  else if (dot) inside = state === 'failed' ? '!' : '≡';
  else if (state === 'failed' && !jobs.length) inside = h('div', { class: 'oops' }, h('p', { class: 'clip' }, tidy(steps.find(s => s.error)?.error ?? 'Có lỗi')), !model.past && h('button', { class: 'solid', disabled: model.running, onclick: e => (e.stopPropagation(), on.again()) }, 'Chạy lại'));
  else if (jobs.length) {
    const face = faceOf(name, jobs, steps.length);
    inside = face ? face.show : h('div', { class: 'empty' }, 'Kết quả của bản cũ, bấm để xem');
    brief = face?.brief && h('div', { class: 'brief' }, face.brief);
  } else if (state === 'running' && model.partial(steps).length) (inside = partOf(model.partial(steps))), (bare = true);
  if (!inside || (Array.isArray(inside) && !inside.length)) inside = h('div', { class: 'empty', style: { aspectRatio: { direct: '27 / 10', all: '10 / 1', render: '16 / 9', video: '16 / 9' }[name] ?? '5 / 2' } }, state === 'running' ? 'Đang làm' : '');
  const it = h('div', { class: ['node', state, gate && 'gate', dot && 'dot', name === 'video' && 'big', name === 'all' && 'all', model.open === id && 'open'].filter(Boolean).join(' '), style: { left: `${PLACES[name].x}px`, width: `${PLACES[name].w}px` }, tabIndex: 0, role: 'button', 'aria-label': `${label}, ${state === 'waiting' ? 'chờ bạn' : words || (state === 'running' ? 'đang chạy' : 'xong')}`, onclick: click, onkeydown: e => e.key === 'Enter' && e.target === it && click() },
    h('div', { class: ['body', !bare && !gate && !dot && jobs.length && 'text', brief && 'has'].filter(Boolean).join(' ') }, inside, brief),
    h('div', { class: 'tag' }, state === 'running' && h('i', { class: 'spin' }), h('b', {}, label), takes > 1 && h('span', { class: 'again' }, `lần ${takes}`), words && h('span', { class: 'words' }, words), since && h('span', { class: 'tick', 'data-since': String(since) }, clock(Date.now() - since)), name === 'all' && h('span', {}, '▾')));
  return it;
}

/** Brings the map up to date. */
export function drawMap(model, on) {
  const nodes = nodesOf(model), home = $('nodes');
  for (const [id, { it }] of kept) if (!nodes.some(n => n.id === id)) (it.remove(), kept.delete(id));
  for (const node of nodes) {
    const { id, state, steps, jobs, first, since, label } = node;
    const sign = JSON.stringify([state, steps.map(s => [s.at, s.state, s.key, s.error, s.tries.length, s.ms]), jobs.length, first, since, label, model.open === id, state === 'failed' && model.running, state === 'running' && model.partial(steps)]);
    const old = kept.get(id);
    if (old?.sign === sign) continue;
    const focused = old?.it === document.activeElement, it = draw(node, model, on);
    old ? old.it.replaceWith(it) : home.append(it);
    kept.set(id, { sign, it });
    if (focused) it.focus({ preventScroll: true });
  }
  arrange(nodes);
  wires(wiresOf(model, nodes), new Map(nodes.map(n => [n.id, n.state])));
  const wanted = target(nodes);
  // Until all that is there has come in, the map still grows.
  if (aim === null) (start(wanted ?? nodes.findLast(n => n.state === 'done')?.id), model.ready && (aim = wanted ?? ''));
  else if (follow.on && wanted && wanted !== aim) (aim = wanted), outOfSight(wanted) && fly(wanted);
  return nodes;
}
/** What wants looking at most. */
const target = nodes => ['failed', 'waiting', 'running', 'stopped'].map(state => nodes.find(n => n.state === state)?.id).find(Boolean);

function arrange(nodes) {
  const el = id => kept.get(id).it, tall = id => el(id).offsetHeight, top = {}, stacks = Map.groupBy(nodes.filter(n => PLACES[n.name].stack), n => PLACES[n.name].stack), GAP = 62;
  const lanes = Map.groupBy(nodes.filter(n => n.lane !== undefined), n => n.lane);
  let y = 0;
  for (const [lane, inside] of lanes) {
    const has = name => inside.some(n => n.name === name), middle = id => top[id] + tall(id) / 2;
    if (has('all')) (top[`${lane}all`] = y), (y += tall(`${lane}all`) + GAP), has('pack') && (top[`${lane}pack`] = middle(`${lane}all`) - 20);
    else {
      top[`${lane}direct`] = y;
      top[`${lane}pack`] = middle(`${lane}direct`) - 20;
      // Under the pack, both small.
      if (has('hands')) (top[`${lane}pack`] -= 30), (top[`${lane}hands`] = top[`${lane}pack`] + 60);
      y += tall(`${lane}direct`) + GAP;
      top[`${lane}render`] = top[`${lane}okScene`] = y;
      y += Math.max(tall(`${lane}render`), tall(`${lane}okScene`)) + GAP + 30;
    }
  }
  const highs = [...stacks.values()].map(s => s.reduce((n, { id }) => n + tall(id) + GAP, -GAP)), all = Math.max(...highs, 0, y - GAP);
  // With many scenes the rest stands at the top, near the first of them.
  const line = Math.min(all, Math.max(...highs, Math.min(y - GAP, 900))), shift = Math.max(0, (all - (y - GAP)) / 2);
  for (const inside of lanes.values()) for (const { id } of inside) top[id] += shift;
  for (const [i, s] of [...stacks.values()].entries()) { let at = (line - highs[i]) / 2; for (const { id } of s) (top[id] = at), (at += tall(id) + GAP); }
  if (top.video === undefined && nodes.some(n => n.id === 'video')) top.video = (line - tall('video')) / 2;
  for (const id in at) delete at[id];
  for (const { id } of nodes) {
    const it = el(id), body = it.firstChild;
    it.style.top = `${top[id]}px`;
    at[id] = { x: it.offsetLeft + body.offsetLeft, y: top[id], w: body.offsetWidth, h: body.offsetHeight };
  }
  const boxes = Object.values(at), left = Math.min(...boxes.map(b => b.x));
  size = [Math.max(...boxes.map(b => b.x + b.w)) - left, Math.max(...boxes.map(b => b.y + b.h)), left];
}

function wires(list, states) {
  const svg = $('wires'), S = 'http://www.w3.org/2000/svg';
  const make = (tag, given) => { const it = document.createElementNS(S, tag); for (const [k, v] of Object.entries(given)) it.setAttribute(k, v); return it; };
  svg.replaceChildren(...list.flatMap(([a, b]) => {
    const p = at[a], q = at[b], state = states.get(b), over = q.y >= p.y + p.h && q.x < p.x + p.w && p.x < q.x + q.w;
    if (over) { const x = (Math.max(p.x, q.x) + Math.min(p.x + p.w, q.x + q.w)) / 2; return [make('path', { class: state, d: `M${x},${p.y + p.h}L${x},${q.y}` })]; }
    const from = [p.x + p.w, p.y + p.h / 2], to = [q.x, q.y + q.h / 2], bend = Math.max(30, (to[0] - from[0]) / 2);
    return [make('path', { class: state, d: `M${from}C${from[0] + bend},${from[1]} ${to[0] - bend},${to[1]} ${to}` }), make('circle', { cx: from[0], cy: from[1], r: 6 }), make('circle', { class: state, cx: to[0], cy: to[1], r: 6 })];
  }));
}

function place(glide) {
  const world = $('world'), board = $('board').style;
  if (glide) { world.classList.add('glide'); clearTimeout(place.timer); place.timer = setTimeout(() => world.classList.remove('glide'), 600); }
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
  world.style.setProperty('--u', 1 / view.k);
  world.classList.toggle('far', view.k < FAR);
  board.setProperty('--g', `${Math.max(24, 48 * view.k)}px`);
  board.setProperty('--gx', `${view.x}px`);
  board.setProperty('--gy', `${view.y}px`);
  $('pct').textContent = `${Math.round(view.k * 100)}%`;
}
/** The part of the window that nothing lies over. */
const room = () => {
  const top = $('head').offsetHeight + 56, side = $('side'), beside = !side.hidden && innerWidth > 900, below = !side.hidden && !beside;
  return { top, w: innerWidth - (beside ? side.offsetWidth + 30 : 0), h: Math.max(120, innerHeight - top - (below ? side.offsetHeight + 24 : 80)) };
};
export function fit(glide) {
  const [w, tall, left] = size, { top, w: W, h: H } = room(), k = Math.min((W - 56) / w, H / tall, 1);
  view = { k, x: (W - w * k) / 2 - left * k, y: top + (H - tall * k) / 2 };
  place(glide);
}
function start(wanted) {
  fit();
  if (view.k < FAR) fly(wanted, false);
}
const outOfSight = id => { const b = at[id], { top, w, h: H } = room(), x = view.x + b.x * view.k, y = view.y + b.y * view.k; return x < 0 || y < top - 40 || x + b.w * view.k > w || y + b.h * view.k > top + H + 40; };
export function fly(id, glide = true) {
  const b = at[id];
  if (!b) return;
  const { top, w: W, h: H } = room(), k = Math.min(1, Math.max(view.k, 0.8), (W - 40) / b.w, H / b.h);
  view = { k, x: W / 2 - (b.x + b.w / 2) * k, y: top + H / 2 - (b.y + b.h / 2) * k };
  place(glide);
}
/** Brings a node out from under the panel. */
export const reveal = id => at[id] && outOfSight(id) && fly(id);
function zoom(by, x = innerWidth / 2, y = innerHeight / 2) {
  const k = Math.min(2, Math.max(0.12, view.k * by));
  view = { k, x: x - ((x - view.x) * k) / view.k, y: y - ((y - view.y) * k) / view.k };
  place();
}
const loose = () => { follow.on = false; $('follow').ariaPressed = 'false'; };

export function listen() {
  const board = $('board');
  board.addEventListener('pointerdown', e => { moved = false; if (!e.button && !e.target.closest('button, video[controls], select')) grab = [e.clientX, e.clientY, view.x, view.y]; });
  addEventListener('pointermove', e => {
    if (!grab) return;
    const dx = e.clientX - grab[0], dy = e.clientY - grab[1];
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) loose();
    moved = true;
    board.classList.add('drag');
    view = { ...view, x: grab[2] + dx, y: grab[3] + dy };
    place();
  });
  const drop = () => { grab = null; board.classList.remove('drag'); setTimeout(() => (moved = false)); };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  board.addEventListener('wheel', e => {
    e.preventDefault();
    loose();
    if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 40 ? 0.01 : 0.0016)), e.clientX, e.clientY);
    const across = e.shiftKey && !e.deltaX;
    view = { ...view, x: view.x - (across ? e.deltaY : e.deltaX), y: view.y - (across ? 0 : e.deltaY) };
    place();
  }, { passive: false });
  $('less').onclick = () => (loose(), zoom(0.8));
  $('more').onclick = () => (loose(), zoom(1.25));
  $('fit').onclick = () => (loose(), fit(true));
  $('follow').onclick = () => { follow.on = !follow.on; $('follow').ariaPressed = String(follow.on); if (follow.on && aim) fly(aim); };
  // A node reached by the keyboard comes into sight.
  $('nodes').addEventListener('focusin', e => { const id = [...kept].find(([, k]) => k.it === e.target)?.[0]; if (id && e.target.matches(':focus-visible')) reveal(id); });
  addEventListener('resize', () => aim && start(aim));
}
/** Another film: look at it afresh. */
export const forget = () => { aim = null; };
