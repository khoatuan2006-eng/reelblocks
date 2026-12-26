// Small helpers of the page. Everything shown comes from the server, and is put in as text, never as markup.

/** @param {string} tag */
export function h(tag, given = {}, ...inside) {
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
export const $ = id => document.getElementById(id);
export const file = name => `/file/${name}`;
export const GONE = 'Lệnh đã dừng. Muốn làm tiếp thì chạy lại lệnh, trang mới sẽ tự mở.';
export async function ask(path, body) {
  const answer = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {
    throw Error(GONE);
  });
  const data = await answer.json();
  if (!answer.ok) throw Error(data.error);
  return data;
}

/** Says that something the user asked for did not happen. It stays until it is closed. */
export function notice(text) {
  document.querySelector('.notice')?.remove();
  const it = h('div', { class: 'notice', role: 'alert' }, h('p', {}, tidy(text)), h('button', { class: 'soft', onclick: () => it.remove() }, 'Đóng'));
  // An open gate lies over everything else, so it has to be said in there.
  (document.querySelector('dialog[open]') ?? document.body).append(it);
}

/** The marks blocks use among themselves, in words: S02 is scene 2, b3 is part 3 of the text, b3.1 the first cut of it, b3.m2 the second thing to see in it. */
export const tidy = text => String(text)
  .replace(/(cảnh\s+)?\bS0*(\d+)\b/gi, 'cảnh $2')
  .replace(/\bb(\d+)\.m(\d+)\b/g, 'điều $2 của đoạn $1')
  .replace(/(cut\s+)?\bb(\d+\.\d+)\b/gi, 'cut $2')
  .replace(/((?:beat|đoạn)\s+)?\bb(\d+)\b/gi, 'đoạn $2');
export const first = text => text.charAt(0).toUpperCase() + text.slice(1);
/** Who does the work: "ide/<model>", or "<model>/<effort>" for a model that is called directly. */
export const whoOf = id => (id.startsWith('ide/') ? `IDE (${id.slice(4)})` : `${id.split('/')[0]} qua API`);

export const NAMES = { source: 'Truyện', facts: 'Đọc truyện', okStory: 'Duyệt truyện', scout: 'Dò kho', index: 'Đọc file', sheet: 'Vẽ xem thử', describe: 'Lập thẻ', asks: 'Gom yêu cầu', cast: 'Chọn tài nguyên', edit: 'Sửa hình', join: 'Gom tài nguyên', okCasting: 'Duyệt tài nguyên', faceList: 'Tìm mặt chưa tả', faceSheet: 'Vẽ bộ mặt', faceWords: 'Tả nét mặt', faces: 'Ghi lời tả mặt', timing: 'Đọc lời', scene: 'Cảnh', pack: 'Gom gói', direct: 'Dựng cảnh', review: 'Soát', okScene: 'Duyệt cảnh', render: 'Xuất cảnh', video: 'Phim' };
export const WAYS = { author: 'Viết lại phần truyện', asset: 'Chọn lại tài nguyên', scene: 'Dựng lại cảnh' };
export const KINDS = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' };

/** 0:42 from a number of ms. */
export const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const long = ms => (ms < 1000 ? '' : ms < 60_000 ? `${Math.round(ms / 1000)} giây` : clock(ms));

export const lost = () => h('div', { class: 'lost' }, 'Không còn file');
export function picture(name, about = '', onclick) {
  const it = h('img', { src: file(name), alt: about, loading: 'lazy', draggable: false, onerror: () => it.replaceWith(lost()), onclick });
  return it;
}
const SVG = 'http://www.w3.org/2000/svg';
/** One cell of a picture that holds many. The page does not know how large that picture is, and an SVG need not. */
export function cell({ picture: name, at: [x0, y0, x1, y1] }) {
  const it = document.createElementNS(SVG, 'svg'), whole = document.createElementNS(SVG, 'image');
  it.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  whole.setAttribute('href', file(name));
  it.append(whole);
  return it;
}
export const enlarge = name => {
  const box = h('dialog', { class: 'large', onclick: () => box.close(), onclose: () => box.remove() }, h('img', { src: file(name), alt: '' }));
  document.body.append(box);
  box.showModal();
};
export const opens = (name, about) => picture(name, about, event => (event.stopPropagation(), enlarge(name)));

function sign(d) {
  const at = 'http://www.w3.org/2000/svg', svg = document.createElementNS(at, 'svg'), path = document.createElementNS(at, 'path');
  svg.setAttribute('viewBox', '0 0 12 14');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}
const play = () => sign('M1 1.2v11.6a.8.8 0 0 0 1.2.7l9.2-5.8a.8.8 0 0 0 0-1.4L2.2.5A.8.8 0 0 0 1 1.2z');

/** A film on a node: one big button until it plays, then the browser's own controls. */
export function film(name) {
  const video = h('video', { src: `${file(name)}#t=0.8`, preload: 'metadata', onerror: () => box.replaceWith(lost()), onclick: event => video.controls && event.stopPropagation() });
  const button = h('button', { class: 'play', 'aria-label': 'Phát', onclick: event => { event.stopPropagation(); button.remove(); video.controls = true; video.currentTime = 0; video.play(); } }, play());
  const box = h('div', { class: 'film' }, video, button);
  return box;
}

let heard = null;
export const hush = () => { heard?.sound.pause(); heard?.button.classList.remove('on'); heard = null; };
/** A line of the story with a button to hear it. */
export function line(text, name) {
  const button = h('button', { 'aria-label': 'Nghe', onclick: event => {
    event.stopPropagation();
    const mine = heard?.button === button;
    hush();
    if (mine) return;
    const sound = new Audio(file(name));
    heard = { sound, button };
    button.classList.add('on');
    sound.onended = hush;
    sound.play().catch(hush);
  } }, play());
  return h('div', { class: 'say' }, button, h('p', {}, text));
}

/** What was changed: the asset as it was, small, and an arrow to the one it became. */
export const changed = ({ before, asset }) => h('div', { class: 'changed' }, h('div', {}, figure(before), h('small', {}, 'Trước')), h('span', { 'aria-hidden': 'true' }, '→'), h('div', {}, figure(asset), h('small', {}, 'Sau')));
/** An asset the way it usually looks: its first picture, its first face over it, and what it wears. */
export function figure({ pictures, faces, worn }) {
  const [calm] = faces, [body] = pictures, [x0, y0, x1, y1] = body.box, wide = (x1 - x0) / (y1 - y0);
  const part = (v, from, to) => `${((v - from) / (to - from)) * 100}%`;
  const inner = h('div', { class: 'inner', style: { aspectRatio: String(wide) } });
  for (const { picture: name, box } of [body, ...(calm ? [calm] : []), ...worn])
    inner.append(h('img', { src: file(name), alt: '', draggable: false, style: { left: part(box[0], x0, x1), top: part(box[1], y0, y1), width: part(box[2] - box[0], 0, x1 - x0), height: part(box[3] - box[1], 0, y1 - y0) } }));
  return h('div', { class: `figure ${wide > 1.4 ? 'wide' : ''}` }, inner);
}
