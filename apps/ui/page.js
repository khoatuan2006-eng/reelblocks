// The user's side of a gate. Everything shown comes from the server, and is put in as text, never as markup.

/** @param {string} tag */
function h(tag, given = {}, ...inside) {
  const it = document.createElement(tag);
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) it.addEventListener(name.slice(2), value);
    else if (name === 'class') it.className = value;
    else if (name === 'style') Object.assign(it.style, value);
    else if (name in it && name !== 'list') it[name] = value;
    else it.setAttribute(name, value);
  }
  it.append(...inside.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return it;
}
const $ = id => document.getElementById(id);
const file = name => `/file/${name}`;
const GONE = 'Lệnh đã dừng. Muốn làm tiếp thì chạy lại lệnh, trang mới sẽ tự mở.';
async function ask(path, body) {
  const answer = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {
    throw Error(GONE);
  });
  const data = await answer.json();
  if (!answer.ok) throw Error(data.error);
  return data;
}

const STATES = { done: ['✓', 'xong'], waiting: ['●', 'chờ bạn'], failed: ['✕', 'hỏng'], blocked: ['·', 'chưa tới lượt'] };
const NAMES = { facts: 'Đọc truyện', okStory: 'Duyệt truyện', scout: 'Dò kho', index: 'Đọc file', sheet: 'Vẽ xem thử', describe: 'Lập thẻ', cast: 'Chọn tài nguyên', join: 'Gom tài nguyên', okCasting: 'Duyệt tài nguyên', timing: 'Đọc lời', scene: 'Cảnh', pack: 'Gom gói', direct: 'Dựng', review: 'Soát', okScene: 'Duyệt cảnh', render: 'Xuất cảnh', video: 'Ghép phim' };
const WAYS = { author: 'Viết lại phần truyện', asset: 'Chọn lại tài nguyên', scene: 'Dựng lại cảnh' };
const nameOf = at => at.split('/').map(p => NAMES[p] ?? p).join(' · ');

let open = null, seen = '';

async function look() {
  let gone = false;
  try {
    const { steps, running } = await ask('/state'), now = JSON.stringify([steps, running]);
    const waiting = steps.filter(s => s.state === 'waiting');
    $('now').textContent = running ? 'Đang chạy…' : waiting.length ? `${waiting.length} việc chờ bạn` : steps.some(s => s.state === 'failed') ? 'Có việc hỏng' : 'Đã xong';
    document.title = waiting.length && !running ? `(${waiting.length}) reelblocks` : 'reelblocks';
    if (now !== seen) {
      seen = now;
      $('steps').replaceChildren(...steps.map(s => {
        const [sign, words] = STATES[s.state], inside = [h('i', { title: words }, sign), h('div', {}, nameOf(s.at), s.error && h('div', { class: 'bad' }, s.error))];
        return h('li', { class: s.state }, s.gate ? h('button', { onclick: () => enter(s.gate), 'aria-current': s.gate === open && 'true' }, inside) : h('span', {}, inside));
      }));
      if (!steps.some(s => s.gate === open)) {
        open = null;
        if (waiting[0] && !running) await enter(waiting[0].gate);
        else rest(steps, running);
      }
    }
  } catch (error) {
    $('now').textContent = error.message;
    gone = error.message === GONE;
  }
  // Nobody hears a click any more. What was typed stays, in case the command comes back.
  for (const button of document.querySelectorAll('button.big:not([value=no])')) button.disabled = gone;
  setTimeout(look, 1500);
}

function rest(steps, running) {
  const failed = steps.filter(s => s.state === 'failed'), video = steps.findLast(s => s.video), busy = running || !steps.length;
  $('main').replaceChildren(
    h('h2', {}, busy ? 'Đang làm việc' : failed.length ? 'Có việc hỏng' : 'Đã xong'),
    h('p', { class: 'sub' }, busy ? 'Có việc cần bạn duyệt thì sẽ hiện ở đây.' : 'Muốn đổi ý thì bấm vào mục đã duyệt ở bên trái.'),
    h('div', {}, !busy && failed.map(s => h('div', { class: 'card' }, h('h3', {}, nameOf(s.at)), h('p', { class: 'bad', style: { margin: 0 } }, s.error))),
      !busy && failed.length > 0 && h('button', { class: 'big', onclick: () => ask('/again', {}).catch(error => alert(error.message)) }, 'Chạy lại'),
      !busy && video && h('video', { src: file(video.video), controls: true })),
  );
}

async function enter(key) {
  let gate;
  try {
    gate = await ask(`/gate?key=${encodeURIComponent(key)}`);
  } catch (error) {
    return $('main').replaceChildren(h('p', { class: 'bad' }, error.message));
  }
  open = key;
  seen = '';
  const { given, directions, type } = gate, view = VIEWS[type](given), problem = h('p', { role: 'alert' });
  const tell = async said => {
    try {
      await ask('/decide', { key, ...said });
      open = null;
      problem.textContent = 'Đã ghi. Đang chạy tiếp…';
    } catch (error) {
      problem.textContent = error.message;
    }
  };
  const approve = () => {
    const doubt = view.doubt?.();
    if (!doubt || confirm(`${doubt}\n\nVẫn duyệt?`)) tell({ approve: view.edited?.() ?? null });
  };
  $('main').replaceChildren(
    h('h2', {}, nameOf(gate.at)),
    h('p', { class: 'sub' }, gate.state === 'done' ? 'Bạn đã duyệt mục này. Bấm nút bên dưới nếu muốn đổi ý.' : view.about),
    h('div', {}, view.show),
    h('div', { class: 'bar' }, h('button', { class: 'big go', onclick: approve }, 'Duyệt'), directions.map(to => h('button', { class: 'big', onclick: () => remarks(to, view.parts(to), notes => tell({ sendBack: to, notes })) }, `${WAYS[to] ?? to}…`)), problem),
  );
  $('main').focus({ preventScroll: true });
  scrollTo(0, 0);
}

/** Asks what is wrong, and with what. */
function remarks(to, parts, done) {
  const about = h('select', {}, parts.map(([id, name]) => h('option', { value: id ?? '' }, name))), text = h('textarea', { rows: 5, required: true });
  const box = h('dialog', { onclose: () => box.remove() }, h('form', {
    method: 'dialog',
    onsubmit: event => {
      if (event.submitter?.value !== 'go') return;
      done([{ about: about.value || null, text: text.value.trim() }]);
    },
  }, h('h3', {}, WAYS[to] ?? to), h('label', {}, 'Góp ý cho', about), h('label', {}, 'Bạn muốn sửa gì? Lời này được đưa nguyên văn tới người làm.', text),
    h('p', {}, h('button', { class: 'big go', value: 'go' }, 'Trả lại'), ' ', h('button', { class: 'big', value: 'no', formNoValidate: true }, 'Thôi'))));
  document.body.append(box);
  box.showModal();
  text.focus();
}

function zoom(name) {
  const box = h('dialog', { onclick: () => box.close(), onclose: () => box.remove() }, h('img', { src: file(name), alt: '' }));
  document.body.append(box);
  box.showModal();
}

const field = (label, value, set, long) => h('label', {}, label, h(long ? 'textarea' : 'input', { value, oninput: e => set(e.target.value) }));
const KINDS = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' };

const VIEWS = {
  story({ item }) {
    const story = structuredClone(item), roles = story.needs.filter(n => n.kind === 'role');
    const sights = beat => {
      const box = h('div');
      const draw = () => box.replaceChildren(...beat.mustSee.map(m => h('div', { class: 'see' },
        h('textarea', { value: m.what, 'aria-label': 'Điều phải thấy', oninput: e => (m.what = e.target.value) }),
        h('select', { 'aria-label': 'Mức', onchange: e => (m.level = e.target.value) }, [['must', 'phải thấy'], ['nice', 'nên thấy']].map(([v, t]) => h('option', { value: v, selected: v === m.level }, t))),
        beat.mustSee.length > 1 && h('button', { class: 'small', title: 'Bỏ điều này', 'aria-label': 'Bỏ điều này', onclick: () => (beat.mustSee.splice(beat.mustSee.indexOf(m), 1), draw()) }, '✕'))));
      draw();
      return box;
    };
    const here = scene => h('div', { class: 'card' }, h('span', {}, 'Ai có mặt trong cảnh: '), roles.map(r => h('label', { class: 'pick' },
      h('input', { type: 'checkbox', checked: scene.present.includes(r.id), onchange: e => (scene.present = roles.filter(o => (o === r ? e.target.checked : scene.present.includes(o.id))).map(o => o.id)) }), r.name)));
    const around = ({ context }) => h('div', { class: 'card' }, field('Chuyện tới lúc này', context.story, v => (context.story = v), true), field('Không khí', context.mood, v => (context.mood = v)),
      context.people.map(p => field(`${roles.find(r => r.id === p.who)?.name ?? p.who}: là ai với người kia, muốn gì, cảm thấy gì`, p.inside, v => (p.inside = v), true)));
    return {
      about: 'Sửa được mọi thứ, trừ lời truyện. Đạo diễn chỉ biết về truyện qua phần bối cảnh của từng cảnh.',
      show: [
        h('h3', {}, 'Cần có hình của'),
        h('div', { class: 'grid' }, story.needs.map(n => h('div', { class: 'card' }, h('span', { class: 'tag' }, KINDS[n.kind]), field('Tên', n.name, v => (n.name = v)), field('Trông thế nào', n.looks, v => (n.looks = v), true)))),
        story.scenes.map(s => [h('h2', { style: { marginTop: '28px' } }, `${s.id}. ${s.title}`), around(s), here(s), s.beats.map(b => h('div', { class: 'card' }, h('p', { class: 'quote' }, b.quote.trim()),
          h('label', {}, 'Người nói', h('select', { onchange: e => (b.speaker = e.target.value || null) }, [[null, 'người dẫn đọc'], ...roles.map(r => [r.id, r.name])].map(([id, name]) => h('option', { value: id ?? '', selected: id === b.speaker }, name)))),
          h('label', {}, 'Người xem phải thấy'), sights(b)))]),
      ],
      // Each need is searched for and paid for, so one that nothing asks for any more goes too.
      edited: () => {
        const used = new Set(story.scenes.flatMap(s => [...s.present, ...s.beats.flatMap(b => [b.speaker, ...b.mustSee.flatMap(m => m.uses)])]));
        return { item: { ...story, needs: story.needs.filter(n => used.has(n.id)) } };
      },
      parts: () => [[null, 'cả truyện'], ...story.scenes.flatMap(s => [[s.id, `${s.id}. ${s.title}`], ...s.beats.map(b => [b.id, `${b.id}: ${b.quote.trim().slice(0, 60)}`])])],
    };
  },

  casting({ item }) {
    const casting = structuredClone(item), name = id => casting.choices.find(c => c.need.id === id)?.need.name ?? id;
    const open = () => casting.gaps.flatMap(g => g.lost).filter(l => l.answer === null || l.answer.instead === '').length;
    const answer = lost => {
      const group = `${lost.mustSee}-${lost.scene}`, other = h('input', { value: lost.answer?.instead ?? '', placeholder: 'Ví dụ: Lan khoanh tay che ngực áo', 'aria-label': 'Thấy thứ khác', oninput: () => ((lost.answer = { instead: other.value.trim() }), (radio.checked = true)) });
      const radio = h('input', { type: 'radio', name: group, checked: Boolean(lost.answer?.instead), onchange: () => ((lost.answer = { instead: other.value.trim() }), other.focus()) });
      return h('div', { class: 'card' }, h('p', {}, h('strong', {}, `${lost.scene}: `), lost.what), h('label', {}, h('input', { type: 'radio', name: group, checked: lost.answer?.level === 'nice', onchange: () => (lost.answer = { level: 'nice' }) }), 'Không có cũng được'), h('label', {}, radio, 'Cho thấy thứ khác'), other);
    };
    return {
      about: casting.gaps.length ? 'Kho còn thiếu vài thứ. Hãy trả lời từng chỗ.' : 'Đủ tài nguyên cho mọi cảnh.',
      show: [
        casting.nowhere.length > 0 && h('div', { class: 'card' }, h('h3', { class: 'bad' }, `Chưa duyệt được: ${casting.nowhere.join(', ')} chưa có nơi chốn nào có hình`), h('p', { style: { margin: 0 } }, 'Hãy trả lại phần chọn tài nguyên cho nơi đó và ghi nơi nào thay được, hoặc thêm file vào kho.')),
        casting.gaps.map(g => [h('h3', { class: 'so' }, `Không có hình của: ${name(g.need)}`), g.lost.map(answer)]),
        casting.remarks.length > 0 && h('div', { class: 'card' }, h('h3', {}, 'Để bạn cân nhắc'), h('ul', {}, casting.remarks.map(r => h('li', {}, r)))),
        h('div', { class: 'grid' }, casting.choices.map(({ need, asset, why, passed }) => h('div', { class: 'card' }, asset ? figure(asset) : h('div', { class: 'figure' }), h('span', { class: 'tag' }, KINDS[need.kind]), h('h3', { style: { marginTop: '6px' } }, need.name), h('p', { class: 'sub', style: { margin: '0 0 8px' } }, need.looks), h('p', { style: { margin: 0 } }, asset ? `Chọn "${asset.card.name}". ${why}` : `Không chọn. ${why}`),
          passed.length > 0 && h('details', {}, h('summary', {}, `Đã loại ${passed.length}`), h('ul', {}, passed.map(p => h('li', {}, `${p.name}: ${p.why}`))))))),
      ],
      doubt: () => (open() ? `Còn ${open()} chỗ thiếu chưa trả lời. Cảnh cần tới nó sẽ dừng lại.` : null),
      edited: () => ({ item: { ...casting, gaps: casting.gaps.map(g => ({ ...g, lost: g.lost.map(l => ({ ...l, answer: l.answer?.instead === '' ? null : l.answer })) })) } }),
      parts: () => casting.choices.map(c => [c.need.id, c.need.name]),
    };
  },

  scene({ item, plan, frames, brief, report }) {
    const asked = new Map(brief.scene.beats.flatMap(b => b.mustSee.map(m => [m.id, m]))), quote = new Map(brief.scene.beats.map(b => [b.id, b.quote.trim()]));
    const says = { seen: ['good', 'thấy'], 'not seen': ['bad', 'không thấy'], unsure: ['so', 'không chắc'] };
    const film = h('video', { src: file(item.file), controls: true, preload: 'metadata' });
    const playFrom = at => () => ((film.currentTime = at), film.play(), film.scrollIntoView({ block: 'center' }));
    let last = null, at = 0;
    return {
      about: `${brief.scene.title}. ${plan.cuts.length} cut, ${frames.cuts.reduce((sum, c) => sum + c.seconds, 0).toFixed(1)} giây.`,
      show: [
        film,
        h('div', { class: 'card' }, h('h3', {}, 'Người soát: ', h('span', { class: `tag ${report.passed ? 'good' : 'bad'}` }, report.passed ? 'đạt' : 'chưa đạt')),
          h('ul', {}, report.answers.map(a => h('li', {}, h('span', { class: says[a.verdict][0] }, says[a.verdict][1]), `: ${asked.get(a.mustSee)?.what ?? a.mustSee}. ${a.cut ? `[${a.cut}] ` : ''}${a.sees}`))),
          report.faults.length > 0 && [h('h3', { style: { marginTop: '14px' } }, 'Lỗi khác'), h('ul', {}, report.faults.map(f => h('li', { class: f.weight === 'wrong' ? 'bad' : '' }, `${f.cut ? `[${f.cut}] ` : ''}${f.what}`)))]),
        frames.cuts.map(c => {
          const head = c.beat !== last && h('p', { class: 'quote' }, quote.get(c.beat)), start = at;
          last = c.beat;
          at += c.seconds;
          return h('div', { class: 'card' }, head, h('p', { class: 'sub', style: { margin: '0 0 8px' } }, `${c.cut} · ${c.seconds.toFixed(1)} giây `, h('button', { class: 'small', style: { padding: '2px 10px', marginLeft: '6px' }, onclick: playFrom(start) }, 'Xem từ đây')), h('div', { class: 'frames' }, c.shots.map(({ moment, picture }) => [`giây ${(moment * c.seconds).toFixed(1)}`, picture]).map(([when, picture]) => h('img', { src: file(picture), alt: `${c.cut}, ${when}`, loading: 'lazy', onclick: () => zoom(picture) }))));
        }),
      ],
      parts: to => (to === 'asset' ? brief.who.names.map(n => [n.need, n.name]) : [[null, 'cả cảnh'], ...frames.cuts.map(c => [c.cut, `cut ${c.cut}`])]),
    };
  },

  other: given => ({ about: '', show: [h('div', { class: 'card' }, h('pre', {}, JSON.stringify(given, null, 2)))], parts: () => [[null, 'tất cả']] }),
};

/** An asset the way it usually looks: its first picture, its first face over it, and what it wears. */
function figure({ pictures, faces, worn }) {
  const [calm] = faces, [body] = pictures, [x0, y0, x1, y1] = body.box;
  const inner = h('div', { style: { position: 'absolute', inset: 0, margin: 'auto', aspectRatio: `${x1 - x0} / ${y1 - y0}`, maxWidth: '100%', maxHeight: '100%', ...((x1 - x0) / (y1 - y0) > 1.4 ? { width: '100%' } : { height: '100%' }) } });
  for (const { picture, box } of [body, ...(calm ? [calm] : []), ...worn]) {
    const part = (v, from, to) => `${((v - from) / (to - from)) * 100}%`;
    inner.append(h('img', { src: file(picture), alt: '', style: { left: part(box[0], x0, x1), top: part(box[1], y0, y1), width: part(box[2] - box[0], 0, x1 - x0), height: part(box[3] - box[1], 0, y1 - y0) } }));
  }
  return h('div', { class: 'figure' }, inner);
}

look();
