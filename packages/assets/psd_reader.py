"""Reads the layer tree of PSD files. Long-lived worker: one JSON job per stdin line, one JSON answer per stdout line.

job:    {"id": "...", "path": "..."}
answer: {"id", "canvas": [w, h], "truncated": bool, "layers": [{"path", "name", "kind", "box", "visible", ...}]}
     or {"id", "error": "..."}

It only reports what is in the file. Deciding what a layer means belongs to the asset.index block.
Pixels are decoded for two kinds of top-level layer only:
  - one that fills the canvas:   "opaque" (share of solid pixels) and "flat" (one single colour, i.e. an empty stage)
  - a single layer named 表情…:   "ink", the box of the sample face without the guide frame drawn around it
"""
import json
import os
import struct
import sys

from psd_tools import PSDImage

FULL = 0.97          # a layer covering this share of the canvas fills it
MAX_FULL_DECODES = 3
MAX_LAYERS = 5000
FAINT_ALPHA = 3      # alpha this low cannot be seen
INK_ALPHA = 120      # the solid strokes of a face, without its soft shadows
GUIDE_MAX_PX = 6     # a guide frame is a thin line (3 px on small faces, 4 on large ones) ...
GUIDE_COVER = 0.9    # ... running along at least 90% of each side


def coverage(box, w, h):
    x0, y0, x1, y1 = max(0, box[0]), max(0, box[1]), min(w, box[2]), min(h, box[3])
    return max(0, x1 - x0) * max(0, y1 - y0) / float(w * h or 1)


def full_frame_facts(layer):
    im = layer.topil()
    if im is None:
        return {}
    im = im.convert('RGBA').resize((96, 54))
    alpha = im.getchannel('A').histogram()
    flat = all(hi - lo <= 2 for lo, hi in im.convert('RGB').getextrema())
    return {'opaque': round(sum(alpha[250:]) / float(sum(alpha) or 1), 3), 'flat': flat}


def alpha_box(im, above):
    return im.getchannel('A').point(lambda a: 255 if a > above else 0).getbbox()


def guide_colour(px):
    r, g, b, a = px
    return (r // 24, g // 24, b // 24) if a > 0 and max(r, g, b) - min(r, g, b) >= 150 else None


def clear_guide_frame(im):
    """Erase a closed thin rectangle of one saturated colour along the four edges. Anything thicker is art."""
    w, h = im.size
    if w < 32 or h < 32:
        return
    px = im.load()

    def line(side, k):
        points = {
            'top': lambda: [(x, k) for x in range(w)],
            'bottom': lambda: [(x, h - 1 - k) for x in range(w)],
            'left': lambda: [(k, y) for y in range(h)],
            'right': lambda: [(w - 1 - k, y) for y in range(h)],
        }[side]()
        colours = [guide_colour(px[p]) for p in points]
        best = max(set(colours) - {None}, key=colours.count, default=None)
        return points, best if best is not None and colours.count(best) >= GUIDE_COVER * len(points) else None

    sides = ('top', 'bottom', 'left', 'right')
    colours = {line(side, 0)[1] for side in sides}
    if len(colours) != 1 or None in colours:
        return
    colour, lines = colours.pop(), []
    for side in sides:
        k = 0
        while k <= GUIDE_MAX_PX and line(side, k)[1] == colour:
            lines.append(line(side, k)[0])
            k += 1
        if k > GUIDE_MAX_PX:
            return
    for points in lines:
        for p in points:
            if guide_colour(px[p]) == colour:
                px[p] = (0, 0, 0, 0)


def face_ink(layer):
    im = layer.topil()
    if im is None:
        return {}
    im = im.convert('RGBA')
    seen = alpha_box(im, FAINT_ALPHA)
    if not seen:
        return {}
    im = im.crop(seen)
    clear_guide_frame(im)
    ink = alpha_box(im, INK_ALPHA)
    if not ink:
        return {}
    dx, dy = layer.left + seen[0], layer.top + seen[1]
    return {'ink': [ink[0] + dx, ink[1] + dy, ink[2] + dx, ink[3] + dy]}


def why_unreadable(path, error):
    """Most damaged files are downloads that stopped early. A PSD states its own length, so say that plainly."""
    size = os.path.getsize(path)
    if size == 0:
        return 'file rỗng, 0 byte'
    with open(path, 'rb') as f:
        if f.read(4) != b'8BPS':
            return 'không phải file PSD'
        need = 26  # the header; then three sections, each starting with its length
        for _ in ('colours', 'resources', 'layers'):
            f.seek(need)
            length = f.read(4)
            if len(length) < 4:
                return f'file tải dở, chỉ có {size} byte'
            need += 4 + struct.unpack('>I', length)[0]
    if need > size:
        return f'file tải dở, có {size / 2**20:.1f} MB nhưng cần ít nhất {need / 2**20:.1f} MB'
    return f'{type(error).__name__}: {error}'[:200]


def read(path):
    psd = PSDImage.open(path)
    w, h = psd.width, psd.height
    layers, decodes, truncated = [], 0, False

    def walk(parent, prefix):
        nonlocal decodes, truncated
        for i, layer in enumerate(parent):
            if len(layers) >= MAX_LAYERS:
                truncated = True
                return
            entry = {'path': prefix + str(i), 'name': layer.name, 'kind': layer.kind, 'box': list(layer.bbox), 'visible': layer.visible}
            layers.append(entry)
            if layer.is_group():
                walk(layer, entry['path'] + '/')
            elif not prefix:
                try:
                    if '表情' in layer.name:
                        entry.update(face_ink(layer))
                    elif decodes < MAX_FULL_DECODES and coverage(entry['box'], w, h) >= FULL:
                        decodes += 1
                        entry.update(full_frame_facts(layer))
                except Exception as e:  # one undecodable layer must not hide the rest of the file
                    entry['unreadable'] = str(e)[:120]

    walk(psd, '')
    return {'canvas': [w, h], 'truncated': truncated, 'layers': layers}


if __name__ == '__main__':
    sys.stdin.reconfigure(encoding='utf-8')
    sys.stdout.reconfigure(encoding='utf-8')
    for line in sys.stdin:
        if not line.strip():
            continue
        job = json.loads(line)
        try:
            answer = {'id': job['id'], **read(job['path'])}
        except Exception as e:  # a corrupt file is an answer, not a crash
            answer = {'id': job['id'], 'error': why_unreadable(job['path'], e)}
        print(json.dumps(answer, ensure_ascii=False), flush=True)
