// Where the user says something: nearly the whole window for a scene, or for a cast. The film only waits for it when a scene has no place.
import { $, ask, changed, enlarge, figure, file, first, h, hush, KINDS, picture, tidy, WAYS } from './dom.js';
import { sightsOf, turnedDown } from './shows.js';

let open = null;
/** Tells an open gate whether a click would be heard now. */
export function refreshGate({ running, gone }) {
  if (!open) return;
  open.busy = running || gone;
  open.tell();
}

export async function enterGate(key, title, model) {
  hush();
  const box = $('gate'), { given, directions, type, state } = await ask(`/gate?key=${encodeURIComponent(key)}`);
  const passed = state === 'done';
  const problem = h('p', { role: 'status' }), foot = h('div', { class: 'foot' });
  let sending = false;
  const decide = async said => {
    if (sending) return;
    sending = true;
    try {
      await ask('/decide', { key, ...said });
      box.close();
    } catch (error) {
      sending = false;
      problem.textContent = error.message;
      problem.className = 'bad';
    }
  };
  const view = VIEWS[type](given, { decide, directions, story: model.story(), redraw: () => open?.tell() });
  const remarks = h('form', { class: 'ask', hidden: true, onsubmit: e => {
    e.preventDefault();
    const text = words.value.trim();
    if (text) decide({ sendBack: way.value, notes: [{ about: part.value || null, text }] });
    else words.focus();
  } });
  const way = h('select', { 'aria-label': 'Trả lại để', onchange: () => parts() }, directions.map(d => h('option', { value: d }, WAYS[d] ?? d))), part = h('select', { 'aria-label': 'Góp ý cho' }), words = h('textarea', { rows: 3, 'aria-label': 'Góp ý', placeholder: 'Bạn muốn sửa gì? Lời này được đưa nguyên văn tới người làm.' });
  const parts = () => part.replaceChildren(...view.parts(way.value).map(([id, name]) => h('option', { value: id ?? '' }, name)));
  parts();
  remarks.append(h('div', { class: 'ways' }, directions.length > 1 ? way : null, part), words, h('button', { class: 'solid' }, 'Trả lại'), h('button', { type: 'button', class: 'soft', onclick: () => (remarks.hidden = true) }, 'Thôi'));
  const go = h('button', { class: 'solid', onclick: () => {
    const said = view.said?.();
    if (passed && !said) return box.close();
    decide(said ?? { approve: null });
  } });
  const back = !view.own && directions.length > 0 && h('button', { class: 'soft', onclick: () => { remarks.hidden = false; words.focus(); } }, 'Trả lại…');
  foot.append(go, ...(back ? [back] : []), problem, remarks);
  open = {
    busy: model.running || model.gone,
    tell() {
      const stop = view.stop?.(), closes = passed && !view.said?.();
      go.textContent = closes ? 'Đóng' : (view.word?.() ?? 'Duyệt');
      go.disabled = !closes && (open.busy || Boolean(stop));
      for (const button of remarks.querySelectorAll('.solid')) button.disabled = open.busy;
      problem.className = 'dim';
      problem.textContent = closes ? (view.own ? 'Phim đã đi tiếp. Muốn đổi món nào thì trả món đó.' : 'Phim đã đi tiếp. Muốn sửa cảnh này thì chọn “Trả lại…”.') : open.busy ? 'Đang có việc chạy dở. Chạy xong thì bấm được.' : (stop ?? view.hint?.() ?? 'Duyệt rồi vẫn đổi ý được.');
    },
  };
  box.onclose = () => { open = null; box.replaceChildren(); };
  box.replaceChildren(h('div', { class: 'cap' }, h('div', {}, h('h2', { id: 'gate-title' }, title), h('p', { class: 'dim' }, view.about)), h('button', { class: 'soft', onclick: () => box.close() }, passed ? 'Đóng' : 'Để sau')), h('div', { class: 'in', tabIndex: 0 }, view.show), foot);
  open.tell();
  if (!box.open) box.showModal();
}

const VIEWS = {
  casting({ item }, { story, redraw }) {
    const casting = item, back = new Map(), name = id => casting.choices.find(c => c.need.id === id)?.need.name ?? id;
    const titleOf = id => story?.scenes.find(s => s.id === id)?.title ?? '';
    const pick = ({ need, asset, before, why, passed }) => {
      const label = asset ? 'Trả món này' : 'Tìm lại món này';
      const text = h('textarea', { hidden: true, placeholder: 'Vì sao chưa ưng? Ví dụ: tóc phải ngắn hơn', 'aria-label': `Góp ý cho ${need.name}`, oninput: () => { back.set(need.id, text.value); redraw(); } });
      const button = h('button', { class: 'soft', onclick: () => mark(!back.has(need.id)) }, label);
      const mark = on => {
        on ? back.set(need.id, text.value) : back.delete(need.id);
        text.hidden = !on;
        card.classList.toggle('no', on);
        button.textContent = on ? 'Giữ như cũ' : label;
        if (on) text.focus();
        redraw();
      };
      const take = (p, more = '') => { text.value = `Lấy "${p.name}" (${p.card ?? p.id}).${more}`; mark(true); };
      const card = h('div', { class: 'pick' }, before ? changed({ before, asset }) : asset ? figure(asset) : h('div', { class: 'figure none' }, 'Kho không có'), h('div', {}, h('b', {}, need.name), h('p', { class: 'dim' }, `${KINDS[need.kind]}. ${need.looks}`), h('p', {}, asset ? `${before ? 'Đã sửa thành' : 'Chọn'} "${asset.card.name}". ${why}` : why),
        turnedDown({ asset, passed }, take), before && h('button', { class: 'soft', onclick: () => take(before.card, ' Giữ nguyên hình trong kho, đừng sửa.') }, 'Lấy hình chưa sửa'), text, button));
      return card;
    };
    const usedIn = ({ need }) => (story?.scenes ?? []).filter(s => s.present.includes(need.id) || s.beats.some(b => b.speaker === need.id || b.mustSee.some(m => m.uses.includes(need.id)))).map(s => s.id);
    const groups = Map.groupBy(casting.choices, c => { const used = usedIn(c); return used.length === 1 ? used[0] : used.length ? 'nhiều' : 'khác'; });
    const group = (id, title, note) => groups.has(id) && [h('h3', {}, title, h('small', {}, note)), h('div', { class: 'cards' }, groups.get(id).map(pick))];
    const got = casting.choices.filter(c => c.asset).length;
    return {
      own: true,
      about: `${got} món chọn được${got < casting.choices.length ? `, ${casting.choices.length - got} món kho không có` : ''}.${casting.nowhere.length ? ' Phải hỏi bạn vì có cảnh chưa có nơi chốn.' : ''}`,
      show: [
        casting.nowhere.length > 0 && h('div', { class: 'back' }, h('b', { class: 'bad' }, `Chưa duyệt được: ${casting.nowhere.map(tidy).join(', ')} chưa có nơi chốn nào có hình`), h('p', {}, 'Ở nơi đó, hãy bấm "Lấy món này" nếu một nơi gần giống dùng được, hoặc "Tìm lại món này" rồi ghi nơi nào thay được, hoặc thêm file vào kho.')),
        casting.remarks.length > 0 && [h('h3', {}, 'Để bạn cân nhắc'), h('ul', {}, casting.remarks.map(r => h('li', {}, tidy(r))))],
        group('nhiều', 'Dùng chung nhiều cảnh', 'nên xem kỹ nhất'), (story?.scenes ?? []).map((s, i) => group(s.id, `Chỉ dùng ở cảnh ${i + 1}`, titleOf(s.id))), group('khác', story ? 'Khác' : 'Tài nguyên', ''),
      ],
      word: () => (back.size ? `Trả ${back.size} món, giữ ${casting.choices.length - back.size} món` : undefined),
      hint: () => 'Chỉ những món bị trả được chọn lại.',
      stop: () => (back.size ? ([...back.values()].some(t => !t.trim()) ? 'Hãy ghi vì sao chưa ưng cho từng món bị trả.' : undefined) : casting.nowhere.length ? 'Có cảnh chưa có nơi chốn nào, nên chưa duyệt được.' : undefined),
      said: () => (back.size ? { sendBack: 'asset', notes: [...back].map(([about, text]) => ({ about, text: text.trim() })) } : undefined),
      parts: () => [],
    };
  },

  scene({ item, plan, frames, brief }) {
    const quote = new Map(brief.scene.beats.map(b => [b.id, b.quote.trim()]));
    const film = h('video', { src: file(item.file), controls: true, preload: 'metadata' });
    let last = null, at = 0;
    const starts = new Map();
    const jump = cut => {
      film.currentTime = starts.get(cut);
      film.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      film.play();
    };
    const cuts = frames.cuts.map(c => {
      const fresh = c.beat !== last;
      last = c.beat;
      starts.set(c.cut, at);
      at += c.seconds;
      return h('div', { class: 'cut' }, fresh && h('p', { class: 'quote' }, quote.get(c.beat)), h('p', {}, h('button', { class: 'soft', onclick: () => jump(c.cut) }, `Xem từ ${tidy(c.cut)}`), ` ${c.seconds.toFixed(1)} giây`),
        h('div', { class: 'row' }, c.shots.map(s => picture(s.picture, `${tidy(c.cut)}, giây ${(s.moment * c.seconds).toFixed(1)}`, () => enlarge(s.picture)))));
    });
    const sights = must => sightsOf(brief, frames).filter(one => one.must === must).map(one => h('li', {}, one.cut && h('button', { class: 'jump', title: 'Xem chỗ này trong video', onclick: () => jump(one.cut) }, `▸ ${first(tidy(one.cut))}`), h('span', {}, one.what)));
    const must = sights(true), nice = sights(false);
    return {
      about: `${brief.scene.title}. ${plan.cuts.length} cut, ${frames.cuts.reduce((sum, c) => sum + c.seconds, 0).toFixed(1)} giây.`,
      show: h('div', { class: 'watch' }, h('div', {}, film, cuts), h('div', {},
        must.length > 0 && [h('h3', {}, 'Cảnh này phải cho thấy'), h('ul', { class: 'saw' }, must)],
        brief.absent?.length > 0 && [h('h3', {}, 'Kho không có'), h('ul', { class: 'saw' }, brief.absent.map(a => h('li', {}, a.name)))],
        nice.length > 0 && [h('h3', {}, 'Có thì tốt'), h('ul', { class: 'saw' }, nice)])),
      parts: to => (to === 'asset' ? brief.who.names.map(n => [n.need, n.name]) : [[null, 'cả cảnh'], ...frames.cuts.map(c => [c.cut, tidy(c.cut)])]),
    };
  },

  other: given => ({ about: '', show: h('pre', {}, JSON.stringify(given, null, 2)), parts: () => [[null, 'tất cả']] }),
};
