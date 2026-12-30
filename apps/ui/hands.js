// The page of apps/ui/hands-room.ts: click on every pose where things are held.
const $ = id => document.getElementById(id);
const NAMES = { role: ['tay-phai', 'tay-trai'], prop: ['cam'], place: [] };
const TALL = 380, WIDE = 300, MARGIN = 0.06;
let assets = [], chosen = 0, spot = 'tay-phai';
const images = new Map();

const image = name => images.get(name) ?? images.set(name, new Promise((done, fail) => {
  const it = new Image();
  it.onload = () => done(it), it.onerror = fail, it.src = `file/${name}`;
})).get(name);

async function call(path, body) {
  const answer = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await answer.json();
  if (!answer.ok) throw Error(data.error);
  return data;
}
const tryTo = async work => {
  $('error').textContent = '';
  try { await work(); } catch (error) { $('error').textContent = error.message; }
};

const current = () => $('custom').value.trim() || spot;

function names() {
  const box = $('names'), asset = assets[chosen];
  box.replaceChildren(...NAMES[asset?.kind ?? 'role'].map(name => {
    const button = document.createElement('button');
    button.textContent = name, button.className = name === spot ? 'on' : '';
    button.onclick = () => { spot = name, $('custom').value = '', names(), poses(); };
    return button;
  }));
}

async function poses() {
  const asset = assets[chosen];
  if (!asset) return void $('poses').replaceChildren();
  const figures = await Promise.all(asset.pictures.map(async picture => {
    const [left, top, right, bottom] = picture.box, pad = MARGIN * Math.max(right - left, bottom - top);
    const view = [left - pad, top - pad, right + pad, bottom + pad], scale = Math.min(TALL / (view[3] - view[1]), WIDE / (view[2] - view[0]));
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = Math.round((view[2] - view[0]) * scale), canvas.height = Math.round((view[3] - view[1]) * scale);
    const toCanvas = (x, y) => [(x - view[0]) * scale, (y - view[1]) * scale];
    const toAsset = (px, py) => [view[0] + px / scale, view[1] + py / scale];
    for (const part of [picture, ...asset.over]) {
      const [l, t, r, b] = part.box, [x, y] = toCanvas(l, t);
      ctx.drawImage(await image(part.picture), x, y, (r - l) * scale, (b - t) * scale);
    }
    const here = asset.marks.filter(m => m.picture === picture.name);
    for (const m of here) {
      const [x, y] = toCanvas(m.x, m.y), a = (m.tilt * Math.PI) / 180, color = m.stale ? '#9ca3af' : m.by === 'user' ? '#059669' : '#d97706';
      ctx.lineWidth = 6, ctx.strokeStyle = '#fff', ctx.beginPath(), ctx.moveTo(x, y), ctx.lineTo(x + 34 * Math.sin(a), y - 34 * Math.cos(a)), ctx.stroke();
      ctx.lineWidth = 3, ctx.strokeStyle = color, ctx.stroke();
      ctx.fillStyle = color, ctx.beginPath(), ctx.arc(x, y, 6, 0, 7), ctx.fill();
      ctx.font = 'bold 13px system-ui', ctx.lineWidth = 3, ctx.strokeStyle = '#fff', ctx.strokeText(m.spot, x + 9, y + 5), ctx.fillText(m.spot, x + 9, y + 5);
    }
    let pressed = null;
    canvas.onpointerdown = event => { if (event.button === 0) pressed = [event.offsetX, event.offsetY]; };
    canvas.onpointerup = event => {
      if (!pressed || event.button !== 0) return;
      const [px, py] = pressed, dx = event.offsetX - px, dy = event.offsetY - py, name = current(), before = here.find(m => m.spot === name && !m.stale);
      pressed = null;
      const [x, y] = toAsset(px, py), tilt = Math.hypot(dx, dy) > 12 ? Math.round((Math.atan2(dx, -dy) * 180) / Math.PI) : (before?.tilt ?? 0);
      tryTo(async () => { assets = await call('put', { card: asset.card, picture: picture.name, spot: name, x, y, tilt }); poses(); });
    };
    canvas.oncontextmenu = event => {
      event.preventDefault();
      const near = here.map(m => ({ m, d: Math.hypot(...toCanvas(m.x, m.y).map((v, i) => v - [event.offsetX, event.offsetY][i])) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 16) tryTo(async () => { assets = await call('remove', { card: asset.card, picture: picture.name, spot: near.m.spot }); poses(); });
    };
    const figure = document.createElement('figure'), caption = document.createElement('figcaption');
    if (asset.kind !== 'place' && !here.some(m => m.spot === current() && m.by === 'user' && !m.stale)) figure.className = 'missing';
    caption.append(`Hình số ${asset.pictures.indexOf(picture) + 1}: ${picture.name}`, document.createElement('br'), ...here.map(m => {
      const one = document.createElement('span');
      one.className = `mark ${m.stale ? 'stale' : m.by}`;
      one.append(`${m.spot} (${m.x}, ${m.y}) ${m.tilt}°${m.stale ? ', hình đã đổi' : m.by === 'director' ? ', đạo diễn đặt' : ''}`);
      if (m.by === 'director' && !m.stale) {
        const ok = document.createElement('button');
        ok.textContent = 'Duyệt', ok.onclick = () => tryTo(async () => { assets = await call('approve', { card: asset.card, picture: picture.name, spot: m.spot }); poses(); });
        one.append(ok);
      }
      return one;
    }));
    figure.append(canvas, caption);
    return figure;
  }));
  $('poses').replaceChildren(...figures);
}

$('asset').onchange = () => { chosen = Number($('asset').value), spot = NAMES[assets[chosen].kind][0] ?? '', names(), poses(); };
$('custom').oninput = () => poses();
setInterval(() => fetch('alive').catch(() => {}), 10000);
tryTo(async () => {
  assets = await call('assets');
  $('asset').replaceChildren(...assets.map((a, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: `${a.name} (${a.kind === 'role' ? 'vai' : a.kind === 'prop' ? 'đồ vật' : 'nơi chốn'}, ${a.pictures.length} hình)` })));
  spot = NAMES[assets[0]?.kind ?? 'role'][0] ?? '';
  names();
  await poses();
});
