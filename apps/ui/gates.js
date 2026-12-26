// Where the user decides: nearly the whole window for the story, the cast or a scene.
import { $, ask, changed, enlarge, figure, file, first, h, hush, KINDS, picture, tidy, WAYS } from './dom.js';
import { turnedDown, verdict } from './shows.js';

const field = (label, value, set, tall) => h('label', {}, label, h(tall ? 'textarea' : 'input', { value, oninput: e => set(e.target.value) }));
/** Answers to what is missing, by what they are about. They outlive a cast that is sent back. */
const answers = new Map();

let open = null;
/** Tells an open gate whether a click would be heard now. */
export function refreshGate({ running, gone }) {
  if (!open) return;
  open.busy = running || gone;
  open.tell();
}

export async function enterGate(key, title, model) {
  hush();
  const box = $('gate'), { given, directions, type } = await ask(`/gate?key=${encodeURIComponent(key)}`);
  const problem = h('p', { role: 'status' }), foot = h('div', { class: 'foot' });
  const decide = async said => {
    try {
      await ask('/decide', { key, ...said });
      box.close();
    } catch (error) {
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
    const doubt = view.doubt?.();
    if (doubt && go.dataset.doubt !== doubt) return (go.dataset.doubt = doubt), open.tell(), view.look?.();
    decide(view.said?.() ?? { approve: view.edited?.() ?? null });
  } });
  const back = !view.own && directions.length > 0 && h('button', { class: 'soft', onclick: () => { remarks.hidden = false; words.focus(); } }, 'Trả lại…');
  foot.append(go, ...(back ? [back] : []), problem, remarks);
  open = {
    busy: model.running || model.gone,
    tell() {
      const doubt = view.doubt?.(), stop = view.stop?.();
      if (go.dataset.doubt !== doubt) delete go.dataset.doubt;
      go.textContent = view.word?.() ?? (go.dataset.doubt ? 'Vẫn duyệt' : 'Duyệt');
      go.disabled = open.busy || Boolean(stop);
      for (const button of remarks.querySelectorAll('.solid')) button.disabled = open.busy;
      problem.className = 'dim';
      problem.textContent = open.busy ? 'Đang có việc chạy dở. Chạy xong thì bấm được.' : (stop ?? go.dataset.doubt ?? view.hint?.() ?? 'Duyệt rồi vẫn đổi ý được.');
    },
  };
  box.onclose = () => { open = null; box.replaceChildren(); };
  box.replaceChildren(h('div', { class: 'cap' }, h('div', {}, h('h2', { id: 'gate-title' }, title), h('p', { class: 'dim' }, view.about)), h('button', { class: 'soft', onclick: () => box.close() }, 'Để sau')), h('div', { class: 'in', tabIndex: 0 }, view.show), foot);
  open.tell();
  if (!box.open) box.showModal();
}

const VIEWS = {
  story({ item }, { redraw }) {
    const story = structuredClone(item), roles = story.needs.filter(n => n.kind === 'role');
    const sights = beat => {
      const box = h('div');
      const draw = () => box.replaceChildren(...beat.mustSee.map(m => h('div', { class: 'see' },
        h('textarea', { value: m.what, 'aria-label': 'Điều phải thấy', oninput: e => (m.what = e.target.value) }),
        h('select', { 'aria-label': 'Mức', onchange: e => (m.level = e.target.value) }, [['must', 'phải thấy'], ['nice', 'nên thấy']].map(([v, t]) => h('option', { value: v, selected: v === m.level }, t))),
        beat.mustSee.length > 1 && h('button', { class: 'soft', 'aria-label': 'Bỏ điều này', onclick: () => (beat.mustSee.splice(beat.mustSee.indexOf(m), 1), draw(), redraw()) }, '✕'))));
      draw();
      return box;
    };
    const here = scene => h('div', { class: 'card' }, h('span', {}, 'Ai có mặt trong cảnh: '), roles.map(r => h('label', { class: 'tick-one' },
      h('input', { type: 'checkbox', checked: scene.present.includes(r.id), onchange: e => (scene.present = roles.filter(o => (o === r ? e.target.checked : scene.present.includes(o.id))).map(o => o.id)) }), r.name)));
    const around = ({ context }) => h('div', { class: 'card' }, field('Chuyện tới lúc này', context.story, v => (context.story = v), true), field('Không khí', context.mood, v => (context.mood = v)),
      context.people.map(p => field(`${roles.find(r => r.id === p.who)?.name ?? p.who}: là ai với người kia, muốn gì, cảm thấy gì`, p.inside, v => (p.inside = v), true)));
    return {
      about: 'Sửa được mọi thứ, trừ lời truyện. Đạo diễn chỉ biết về truyện qua phần bối cảnh của từng cảnh.',
      show: [
        h('h3', {}, 'Cần có hình của'),
        h('div', { class: 'cards' }, story.needs.map(n => h('div', { class: 'card' }, h('p', { class: 'dim' }, KINDS[n.kind]), field('Tên', n.name, v => (n.name = v)), field('Trông thế nào', n.looks, v => (n.looks = v), true)))),
        story.scenes.map(s => [h('h3', {}, `${first(tidy(s.id))}. ${s.title}`), around(s), here(s), s.beats.map(b => h('div', { class: 'card' }, h('p', { class: 'quote' }, b.quote.trim()),
          h('label', {}, 'Người nói', h('select', { onchange: e => (b.speaker = e.target.value || null) }, [[null, 'người dẫn đọc'], ...roles.map(r => [r.id, r.name])].map(([id, name]) => h('option', { value: id ?? '', selected: id === b.speaker }, name)))),
          h('p', { class: 'dim' }, 'Người xem phải thấy'), sights(b)))]),
      ],
      // Each need is searched for and paid for, so one that nothing asks for any more goes too.
      edited: () => {
        const used = new Set(story.scenes.flatMap(s => [...s.present, ...s.beats.flatMap(b => [b.speaker, ...b.mustSee.flatMap(m => m.uses)])]));
        return { item: { ...story, needs: story.needs.filter(n => used.has(n.id)) } };
      },
      parts: () => [[null, 'cả truyện'], ...story.scenes.flatMap(s => [[s.id, `${first(tidy(s.id))}. ${s.title}`], ...s.beats.map(b => [b.id, `${first(tidy(b.id))}: ${b.quote.trim().slice(0, 60)}`])])],
    };
  },

  casting({ item }, { story, redraw }) {
    const casting = structuredClone(item), back = new Map(), name = id => casting.choices.find(c => c.need.id === id)?.need.name ?? id;
    const losses = casting.gaps.flatMap(g => g.lost.map(lost => ({ need: g.need, lost, key: JSON.stringify([g.need, lost.scene, lost.what]) })));
    for (const { lost, key } of losses) lost.answer ??= answers.get(key) ?? null;
    const missing = () => losses.filter(({ lost }) => lost.answer === null || lost.answer.instead === '').length;
    const titleOf = id => story?.scenes.find(s => s.id === id)?.title ?? '';
    const answer = ({ need, lost, key }) => {
      const set = value => { lost.answer = value; answers.set(key, value); redraw(); };
      const other = h('input', { value: lost.answer?.instead ?? '', placeholder: 'Ví dụ: Lan khoanh tay che ngực áo', 'aria-label': 'Thấy thứ khác', oninput: () => { radio.checked = true; set({ instead: other.value.trim() }); } });
      const radio = h('input', { type: 'radio', name: key, checked: Boolean(lost.answer?.instead), onchange: () => { set({ instead: other.value.trim() }); other.focus(); } });
      return h('div', { class: 'lack' }, h('b', {}, `Kho không có: ${name(need)}`), h('p', { class: 'dim' }, casting.choices.find(c => c.need.id === need)?.why), h('p', {}, h('b', {}, `${first(tidy(lost.scene))} cần: `), lost.what),
        h('label', { class: 'tick-one' }, h('input', { type: 'radio', name: key, checked: lost.answer?.level === 'nice', onchange: () => set({ level: 'nice' }) }), 'Không có cũng được'), h('label', { class: 'tick-one' }, radio, 'Cho thấy thứ khác'), other);
    };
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
    const gaps = h('div', { class: 'gaps' }, losses.map(answer)), got = casting.choices.filter(c => c.asset).length;
    return {
      own: true,
      about: `${got} món chọn được${got < casting.choices.length ? `, ${casting.choices.length - got} món kho không có` : ''}. Duyệt một lần cho cả phim.`,
      show: [
        casting.nowhere.length > 0 && h('div', { class: 'back' }, h('b', { class: 'bad' }, `Chưa duyệt được: ${casting.nowhere.map(tidy).join(', ')} chưa có nơi chốn nào có hình`), h('p', {}, 'Ở nơi đó, hãy bấm "Lấy món này" nếu một nơi gần giống dùng được, hoặc "Tìm lại món này" rồi ghi nơi nào thay được, hoặc thêm file vào kho.')),
        losses.length > 0 && [h('h3', {}, 'Cần bạn quyết trước'), gaps],
        casting.remarks.length > 0 && [h('h3', {}, 'Để bạn cân nhắc'), h('ul', {}, casting.remarks.map(r => h('li', {}, tidy(r))))],
        group('nhiều', 'Dùng chung nhiều cảnh', 'nên xem kỹ nhất'), (story?.scenes ?? []).map((s, i) => group(s.id, `Chỉ dùng ở cảnh ${i + 1}`, titleOf(s.id))), group('khác', story ? 'Khác' : 'Tài nguyên', ''),
      ],
      word: () => (back.size ? `Trả ${back.size} món, giữ ${casting.choices.length - back.size} món` : undefined),
      hint: () => (back.size ? 'Chỉ những món bị trả được chọn lại. Câu trả lời cho chỗ thiếu được giữ lại.' : 'Duyệt rồi vẫn đổi ý được. Đổi một món thì chỉ cảnh dùng món đó phải làm lại.'),
      stop: () => (back.size ? ([...back.values()].some(t => !t.trim()) ? 'Hãy ghi vì sao chưa ưng cho từng món bị trả.' : undefined) : casting.nowhere.length ? 'Có cảnh chưa có nơi chốn nào, nên chưa duyệt được.' : undefined),
      doubt: () => (!back.size && missing() ? `Còn ${missing()} chỗ thiếu chưa trả lời. Cảnh cần tới nó sẽ dừng lại.` : undefined),
      look: () => gaps.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      said: () => (back.size ? { sendBack: 'asset', notes: [...back].map(([about, text]) => ({ about, text: text.trim() })) } : undefined),
      edited: () => ({ item: { ...casting, gaps: casting.gaps.map(g => ({ ...g, lost: g.lost.map(l => ({ ...l, answer: l.answer?.instead === '' ? null : l.answer })) })) } }),
      parts: () => [],
    };
  },

  scene({ item, plan, frames, brief, report }) {
    const asked = new Map(brief.scene.beats.flatMap(b => b.mustSee.map(m => [m.id, m]))), quote = new Map(brief.scene.beats.map(b => [b.id, b.quote.trim()]));
    const film = h('video', { src: file(item.file), controls: true, preload: 'metadata' });
    let last = null, at = 0;
    const starts = new Map();
    /** Plays from a cut, a little before the moment a remark names if it names one. */
    const jump = (cut, words = '') => {
      const { start, seconds } = starts.get(cut), named = Number(/(?:giây\s+(\d+[.,]?\d*)|(\d+[.,]?\d*)\s*s\b)/.exec(words)?.slice(1).find(Boolean)?.replace(',', '.') ?? 0);
      film.currentTime = start + (named <= seconds ? Math.max(0, named - 0.4) : 0);
      film.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      film.play();
    };
    const cutButton = (cut, words, look = '') => (starts.has(cut) ? h('button', { class: `jump ${look}`, title: 'Xem chỗ này trong video', onclick: () => jump(cut, words) }, `▸ ${first(tidy(cut))}`) : h('b', { class: look }, first(tidy(cut ?? 'cả cảnh'))));
    const cuts = frames.cuts.map(c => {
      const start = at, fresh = c.beat !== last;
      last = c.beat;
      starts.set(c.cut, { start, seconds: c.seconds });
      at += c.seconds;
      return h('div', { class: 'cut' }, fresh && h('p', { class: 'quote' }, quote.get(c.beat)), h('p', {}, h('button', { class: 'soft', onclick: () => jump(c.cut) }, `Xem từ ${tidy(c.cut)}`), ` ${c.seconds.toFixed(1)} giây`),
        h('div', { class: 'row' }, c.shots.map(s => picture(s.picture, `${tidy(c.cut)}, giây ${(s.moment * c.seconds).toFixed(1)}`, () => enlarge(s.picture)))));
    });
    return {
      about: `${brief.scene.title}. ${plan.cuts.length} cut, ${frames.cuts.reduce((sum, c) => sum + c.seconds, 0).toFixed(1)} giây.`,
      show: h('div', { class: 'watch' }, h('div', {}, film, cuts), h('div', {},
        h('h3', {}, 'Người soát: ', h('span', { class: report.passed ? 'good' : 'bad' }, report.passed ? 'đạt' : 'chưa đạt')),
        report.faults.length > 0 && h('ul', { class: 'saw' }, report.faults.map(f => h('li', {}, cutButton(f.cut, f.what, f.weight === 'wrong' ? 'bad' : 'so'), h('span', {}, tidy(f.what))))),
        h('h3', {}, 'Điều người xem phải thấy'), h('ul', { class: 'saw' }, report.answers.map(a => h('li', {}, verdict(a.verdict), h('div', { class: 'told-so' }, h('p', {}, asked.get(a.mustSee)?.what ?? tidy(a.mustSee)), h('p', { class: 'dim' }, tidy(a.sees)), a.cut && cutButton(a.cut, a.sees))))))),
      parts: to => (to === 'asset' ? brief.who.names.map(n => [n.need, n.name]) : [[null, 'cả cảnh'], ...frames.cuts.map(c => [c.cut, tidy(c.cut)])]),
    };
  },

  other: given => ({ about: '', show: h('pre', {}, JSON.stringify(given, null, 2)), parts: () => [[null, 'tất cả']] }),
};
