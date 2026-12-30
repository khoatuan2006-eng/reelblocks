// What the library has nothing for, and where the user gives a picture of it. The film never waits for that.
import { $, file, h, hush, KINDS } from './dom.js';

let open = null;

/** The words on the button that leads here, or nothing when nothing is missing. */
export function lack(missing = []) {
  const left = missing.filter(m => !m.picture && m.kind !== 'role').length, given = missing.filter(m => m.picture).length;
  return left ? `Thiếu ${left} món: thêm ảnh` : given ? `Bạn đã thêm ${given} ảnh` : missing.length ? `Thiếu ${missing.length} nhân vật` : '';
}

async function hand(need, picture) {
  const answer = await fetch(`/picture?need=${encodeURIComponent(need)}`, { method: 'POST', headers: { 'content-type': picture?.type.startsWith('image/') === false ? 'image/x' : picture?.type || 'image/png' }, body: picture ?? '' });
  if (!answer.ok) throw Error((await answer.json()).error);
}

export function enterOwn(model, look) {
  hush();
  const box = $('gate'), list = h('div', { class: 'cards' });
  const card = ({ need, name, kind, looks, picture }) => {
    const told = h('p', { role: 'status', class: 'dim' }), pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, 'aria-label': `Ảnh cho ${name}` });
    const send = async given => {
      told.className = 'dim';
      told.textContent = given ? 'Đang nhận ảnh…' : 'Đang bỏ ảnh…';
      try {
        await hand(need, given);
        await look();
      } catch (error) {
        told.className = 'bad';
        told.textContent = error.message;
      }
    };
    pick.onchange = () => { if (pick.files[0]) send(pick.files[0]); pick.value = ''; };
    const how = kind === 'role' ? 'Chưa nhận ảnh nhân vật. Phim dựng cảnh mà không có họ.' : kind === 'prop' ? 'Ảnh nền trong suốt, hoặc nền một màu để tự tách.' : 'Ảnh ngang, không có người trong hình.';
    return h('div', { class: 'pick' }, picture ? h('div', { class: 'figure own' }, h('img', { src: file(picture), alt: name })) : h('div', { class: 'figure none' }, 'Kho không có'),
      h('div', {}, h('b', {}, name), h('p', { class: 'dim' }, `${KINDS[kind]}. ${looks}`), h('p', {}, picture ? 'Đã nhận. Cảnh nào cần món này sẽ được sửa lại.' : how),
        kind !== 'role' && h('button', { class: picture ? 'soft' : 'solid', onclick: () => pick.click() }, picture ? 'Thay ảnh' : 'Thêm ảnh'), picture && h('button', { class: 'soft', onclick: () => send(null) }, 'Bỏ ảnh'), pick, told));
  };
  let sign = '';
  open = () => {
    const now = JSON.stringify(model.missing);
    if (now === sign) return;
    sign = now;
    list.replaceChildren(...(model.missing ?? []).map(card));
  };
  open();
  box.onclose = () => { open = null; box.replaceChildren(); };
  box.replaceChildren(h('div', { class: 'cap' }, h('div', {}, h('h2', { id: 'gate-title' }, 'Món kho không có'), h('p', { class: 'dim' }, 'Phim vẫn chạy khi thiếu các món này. Thêm ảnh lúc nào cũng được: phim đang chạy thì nhận ảnh sau cảnh đang dựng.')), h('button', { class: 'soft', onclick: () => box.close() }, 'Đóng')), h('div', { class: 'in', tabIndex: 0 }, list));
  if (!box.open) box.showModal();
}

export const refreshOwn = () => open?.();
