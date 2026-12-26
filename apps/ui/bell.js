// Tells the user outside the page that the film needs them. Only when they asked for that, and only while they look elsewhere.
import { $, notice } from './dom.js';

const can = 'Notification' in globalThis, wanted = () => can && localStorage.getItem('bell') === 'on' && Notification.permission === 'granted';
let known = null;

/** Shows the switch as it stands. */
export function bell(there) {
  const button = $('bell');
  button.hidden = !there || !can;
  button.ariaPressed = String(wanted());
}
$('bell').onclick = async () => {
  if (wanted()) localStorage.setItem('bell', 'off');
  else if ((await Notification.requestPermission()) === 'granted') localStorage.setItem('bell', 'on');
  else notice('Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng cạnh ô địa chỉ để cho phép, rồi bấm lại.');
  bell(true);
};

/** `wants` are the things that wait for the user. Each is told once. */
export function ring({ title, wants, done, gone }) {
  const now = new Map([...wants.map(w => [w.id, w]), ...(done ? [['done', { text: 'Phim đã xong' }]] : []), ...(gone ? [['gone', { text: 'Lệnh làm phim đã dừng' }]] : [])]);
  const fresh = known ? [...now].filter(([id]) => !known.has(id)).map(([, w]) => w) : [];
  known = new Set(now.keys());
  if (!fresh.length || !wanted() || (!document.hidden && document.hasFocus())) return;
  const told = new Notification(title, { body: fresh.map(w => w.text).join('\n'), tag: 'reelblocks', renotify: true });
  told.onclick = () => { window.focus(); told.close(); if (!document.querySelector('dialog[open]')) fresh[0].go?.(); };
}
