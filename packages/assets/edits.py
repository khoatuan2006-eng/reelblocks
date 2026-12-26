"""Changes to pictures cut out of the library, for psd_worker.py: other colours, a detail gone, a thing added, a thing broken.

Every place in a step is in pixels of the asset's canvas. A picture may be stored larger or smaller than it lies there.
"""
import os

import numpy as np
from PIL import Image

REACH = 441.7        # the distance from black to white
RIM = 2              # a line's soft edge is this wide
OFF_LINE = 25        # further from the line between two colours than this, a pixel is a colour of its own
FAINT = 3
NEAR = [(dy, dx) for dy in range(-RIM - 1, RIM + 2) for dx in range(-RIM - 1, RIM + 2) if (dy, dx) != (0, 0)]


def rgb(hex):
    return np.array([int(hex[i:i + 2], 16) for i in (1, 3, 5)], float)


class Picture:
    def __init__(self, path, box):
        self.px = np.asarray(Image.open(path).convert('RGBA')).astype(np.float32)
        h, w = self.px.shape[:2]
        self.x, self.y = float(box[0]), float(box[1])
        self.sx, self.sy = (box[2] - box[0]) / w, (box[3] - box[1]) / h
        self.box, self.changed = box, False

    def zone(self, within):
        h, w = self.px.shape[:2]
        inside = np.zeros((h, w), bool)
        l, t, r, b = within or (self.x - 1, self.y - 1, self.x + w * self.sx + 1, self.y + h * self.sy + 1)
        side = lambda v, start, step, most: min(most, max(0, round((v - start) / step)))
        inside[side(t, self.y, self.sy, h):side(b, self.y, self.sy, h), side(l, self.x, self.sx, w):side(r, self.x, self.sx, w)] = True
        return inside & (self.px[..., 3] > 0)

    def grow(self, l, t, r, b):
        """Makes room up to these edges, in its own pixels."""
        h, w = self.px.shape[:2]
        left, top, right, bottom = max(0, -l), max(0, -t), max(0, r - w), max(0, b - h)
        self.px = np.pad(self.px, ((top, bottom), (left, right), (0, 0)))
        self.x, self.y = self.x - left * self.sx, self.y - top * self.sy
        return left, top

    def image(self):
        return Image.fromarray(np.clip(np.rint(self.px), 0, 255).astype(np.uint8), 'RGBA')

    def saved(self, path):
        im = self.image()
        seen = im.getchannel('A').point(lambda a: 255 if a > FAINT else 0).getbbox()
        if not seen:
            raise ValueError('sửa xong thì không còn gì trên hình')
        im.crop(seen).save(path, compress_level=6)
        l, t, r, b = seen
        place = [round(self.x + l * self.sx), round(self.y + t * self.sy), round(self.x + r * self.sx), round(self.y + b * self.sy)]
        return {'file': path, 'box': [place[0], place[1], max(place[2], place[0] + 1), max(place[3], place[1] + 1)]}


def spread(mask):
    wide = np.pad(mask, 1)
    wide = wide[:-2] | wide[1:-1] | wide[2:]
    return wide[:, :-2] | wide[:, 1:-1] | wide[:, 2:]


def chosen(px, zone, colours, tolerance):
    """Pixels of the colours asked for, which colour each one is, and the soft edges around them.

    A pixel of an edge is so much of the chosen colour and so much of what lies beyond. Taken for one colour or the
    other it would stay behind as a light rim around a cat made black.
    """
    colour, (h, w) = px[..., :3], px.shape[:2]
    froms = np.stack([rgb(c) for c in colours])
    far = np.stack([np.sqrt(((colour - f) ** 2).sum(-1)) for f in froms])
    which = far.argmin(0)
    hit = zone & (far.min(0) <= tolerance / 100 * REACH)
    rim = hit
    for _ in range(RIM):
        rim = spread(rim)
    ys, xs = np.nonzero(rim & zone & ~hit)
    if not len(ys):
        return hit, which, None
    a, a_near = np.zeros(len(ys), int), np.full(len(ys), np.inf)
    ny, nx = np.stack([np.clip(ys + dy, 0, h - 1) for dy, _ in NEAR]), np.stack([np.clip(xs + dx, 0, w - 1) for _, dx in NEAR])
    for (dy, dx), y, x in zip(NEAR, ny, nx):
        closer = hit[y, x] & (dy * dy + dx * dx < a_near)
        a[closer], a_near[closer] = which[y, x][closer], dy * dy + dx * dx
    start = froms[a]
    # What lies beyond: the pixel close by that is least like the chosen colour, this one included.
    by, bx, most = ys.copy(), xs.copy(), ((colour[ys, xs] - start) ** 2).sum(-1)
    for y, x in zip(ny, nx):
        there = np.where(px[y, x, 3] > 120, ((colour[y, x] - start) ** 2).sum(-1), -1)
        more = there > most
        by[more], bx[more], most[more] = y[more], x[more], there[more]
    way = colour[by, bx] - start
    share = np.clip(((colour[ys, xs] - start) * way).sum(-1) / np.maximum((way ** 2).sum(-1), 1), 0, 1)
    off = np.sqrt(((start + way * share[:, None] - colour[ys, xs]) ** 2).sum(-1))
    keep = off <= OFF_LINE
    return hit, which, {'at': (ys[keep], xs[keep]), 'of': a[keep], 'beyond': (by[keep], bx[keep]), 'share': share[keep]}


def repaint(pic, zone, colours, tos, tolerance, flat):
    hit, which, rim = chosen(pic.px, zone, colours, tolerance)
    if not hit.any():
        return False
    froms, tos, before = np.stack([rgb(c) for c in colours]), np.stack([rgb(c) for c in tos]), pic.px[..., :3].copy()
    after = before.copy()
    after[hit] = np.clip(tos[which[hit]] + (0 if flat else before[hit] - froms[which[hit]]), 0, 255)
    if rim:
        share = rim['share'][:, None]
        after[rim['at']] = tos[rim['of']] * (1 - share) + after[rim['beyond']] * share
    pic.px[..., :3] = after
    return True


def recolour(pic, step):
    return repaint(pic, pic.zone(step['within']), [c['from'] for c in step['colours']], [c['to'] for c in step['colours']], step['tolerance'], False)


def erase(pic, step):
    zone, colours, fill = pic.zone(step['within']), step['colours'], step['fill']
    if not zone.any():
        return False
    if fill and colours:
        return repaint(pic, zone, colours, [fill] * len(colours), step['tolerance'], True)
    if fill:
        pic.px[zone, :3] = rgb(fill)
        return True
    if not colours:
        pic.px[zone] = 0
        return True
    hit, _, rim = chosen(pic.px, zone, colours, step['tolerance'])
    if not hit.any():
        return False
    if rim:
        pic.px[rim['at'][0], rim['at'][1], :3] = pic.px[rim['beyond'][0], rim['beyond'][1], :3]
        pic.px[rim['at'][0], rim['at'][1], 3] *= rim['share']
    pic.px[hit] = 0
    return True


def add(pic, step):
    art = Image.open(step['art']).convert('RGBA')
    wide, tall = step['width'] / pic.sx, step['width'] * step['ratio'] / pic.sy
    art = art.resize((max(1, round(wide)), max(1, round(tall))), Image.LANCZOS)
    if step['tilt']:
        art = art.rotate(-step['tilt'], Image.BICUBIC, expand=True)
    cx, cy = (step['at'][0] - pic.x) / pic.sx, (step['at'][1] - pic.y) / pic.sy
    l, t = round(cx - art.width / 2), round(cy - art.height / 2)
    left, top = pic.grow(l, t, l + art.width, t + art.height)
    layer, own = Image.new('RGBA', pic.image().size, (0, 0, 0, 0)), pic.image()
    layer.paste(art, (l + left, t + top))
    pic.px = np.asarray(Image.alpha_composite(layer, own) if step['under'] else Image.alpha_composite(own, layer)).astype(np.float32)
    return True


def shatter(pic, step):
    """Cuts the picture into shards and lays the pieces on the floor it stood on."""
    solid = pic.px[..., 3] > 120
    ys, xs = np.nonzero(solid)
    if len(ys) < step['pieces'] * 20:
        return False
    chance, pieces = np.random.default_rng(7), step['pieces']
    seeds = [int(chance.integers(len(ys)))]
    far = np.full(len(ys), np.inf)
    # Each seed is far from the others, yet not at the very tip, or the pieces would be alike.
    for _ in range(pieces - 1):
        far = np.minimum(far, (ys - ys[seeds[-1]]) ** 2 + (xs - xs[seeds[-1]]) ** 2)
        seeds.append(int(chance.choice(len(ys), p=far / far.sum())))
    h, w = solid.shape
    gy, gx = np.mgrid[0:h, 0:w]
    size, l, r, b = max(w, h), xs.min(), xs.max() + 1, ys.max() + 1
    owner = np.stack([np.hypot(gy - ys[s], gx - xs[s]) for s in seeds]).argmin(0)  # straight cuts, as china breaks
    dark = pic.px[solid][:, :3]
    ink = dark[dark.sum(1) <= np.percentile(dark.sum(1), 5)].mean(0)
    line, wide = max(1, round(size / 220)), (r - l) * 2.1
    laid = []
    for i in range(pieces):
        own = solid & (owner == i)
        if own.sum() < 20:
            continue
        rim = own & spread(solid & ~own)
        for _ in range(line - 1):
            rim = spread(rim) & own
        px = np.where((owner == i)[..., None], pic.px, 0)
        px[rim, :3] = ink
        py, qx = np.nonzero(own)
        shard = Image.fromarray(np.clip(px[py.min():py.max() + 1, qx.min():qx.max() + 1], 0, 255).astype(np.uint8), 'RGBA')
        shard = shard.rotate(float(chance.uniform(-75, 75)), Image.BICUBIC, expand=True)
        # What lies on a floor is seen from a low angle.
        laid.append(shard.resize((max(1, round(shard.width * 0.8)), max(1, round(shard.height * 0.55))), Image.LANCZOS))
    laid.sort(key=lambda s: -s.width * s.height)
    deep = max(s.height for s in laid) * 1.15
    room = Image.new('RGBA', (round(wide + 2 * size), round(2 * deep + size)), (0, 0, 0, 0))
    slots = chance.permutation(len(laid))
    spots = []
    for shard, slot in zip(laid, slots):  # one a little behind, the next in front
        x = size + wide * (slot + 0.5) / len(laid) + chance.uniform(-0.04, 0.04) * wide
        spots.append(((1.5 if slot % 2 else 0.9) * deep + float(chance.uniform(-0.08, 0.08)) * deep, x, shard))
    for y, x, shard in sorted(spots, key=lambda s: s[0]):
        layer = Image.new('RGBA', room.size, (0, 0, 0, 0))
        layer.paste(shard, (round(x - shard.width / 2), round(y + size - shard.height)))
        room = Image.alpha_composite(room, layer)
    l0, t0, r0, b0 = room.getchannel('A').point(lambda a: 255 if a > FAINT else 0).getbbox()
    middle, floor = pic.x + (l + r) / 2 * pic.sx, pic.y + b * pic.sy
    pic.px = np.asarray(room.crop((l0, t0, r0, b0))).astype(np.float32)
    pic.x, pic.y = middle - (r0 - l0) / 2 * pic.sx, floor - (b0 - t0) * pic.sy
    return True


STEPS = {'recolour': recolour, 'erase': erase, 'add': add, 'shatter': shatter}


def edit(pictures, steps, folder):
    pics = [Picture(p['path'], p['box']) for p in pictures]
    for n, step in enumerate(steps, 1):
        nth = step['picture']
        if nth and nth > len(pics):
            raise ValueError(f'bước {n}: không có hình số {nth}, chỉ có {len(pics)} hình')
        some = False
        for pic in [pics[nth - 1]] if nth else pics:
            if STEPS[step['do']](pic, step):
                pic.changed = some = True
        if not some:
            raise ValueError(f'bước {n} không đổi được gì: chỗ đó không có màu này, hãy xem lại bảng màu và khung')
    return {'cuts': [pic.saved(os.path.join(folder, f'{i}.png')) if pic.changed else None for i, pic in enumerate(pics)]}


def colours(pictures):
    """The main colours of the pictures and how much of them each one fills, the largest first."""
    seen = []
    for path in pictures:
        px = np.asarray(Image.open(path).convert('RGBA'))
        px = px[px[..., 3] > 200][:, :3]
        seen.append(px[::max(1, len(px) // 20000)])
    px = np.concatenate(seen).astype(int)
    if not len(px):
        return {'colours': []}
    bins, at, count = np.unique(px // 8 @ np.array([1024, 32, 1]), return_inverse=True, return_counts=True)
    means = np.stack([np.bincount(at, px[:, c]) / count for c in range(3)], 1)
    found = []
    for i in np.argsort(-count):
        like = next((f for f in found if np.abs(f['mean'] - means[i]).max() <= 26), None)
        if like:
            like['count'] += count[i]
        else:
            found.append({'mean': means[i], 'count': count[i]})
    found.sort(key=lambda f: -f['count'])
    return {'colours': [{'hex': '#' + ''.join(f'{round(v):02x}' for v in f['mean']), 'share': round(float(f['count'] / len(px)), 4)} for f in found[:14] if f['count'] / len(px) >= 0.002]}
