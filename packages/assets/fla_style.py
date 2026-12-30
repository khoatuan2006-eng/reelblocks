"""Read-only measurements from the vector symbols beside a PSD. No archive extraction."""
from collections import Counter
from pathlib import Path
import math
import re
import struct
import xml.etree.ElementTree as ET
import zlib


def documents(path):
    # Animate sometimes writes a bad central directory. Read bounded local entries.
    budget = 32 << 20
    with path.open('rb') as stream:
        for _ in range(4096):
            if stream.read(4) != b'PK\x03\x04':
                return
            _, flags, method, _, _, crc, size, raw, n, extra = struct.unpack('<5H3I2H', stream.read(26))
            name = stream.read(n).decode('utf8', 'replace')
            stream.seek(extra, 1)
            if flags & 9:
                raise ValueError('Unsupported ZIP flags')
            if name != 'DOMDocument.xml' and not (name.startswith('LIBRARY/') and name.endswith('.xml')):
                stream.seek(size, 1)
                continue
            if max(size, raw) > budget or method not in (0, 8):
                raise ValueError('FLA too large or unsupported')
            data = stream.read(size)
            if method == 8:
                data = zlib.decompressobj(-15).decompress(data, raw + 1)
            if len(data) != raw or zlib.crc32(data) != crc or b'<!DOCTYPE' in data.upper():
                raise ValueError('Invalid XFL')
            budget -= raw
            root = ET.fromstring(data)
            for item in root.iter():
                item.tag = item.tag.rsplit('}', 1)[-1]
            yield root


def coordinate(value):
    if not value.startswith('#'):
        return float(value)
    a, _, b = value[1:].partition('.')
    n = int(a, 16)
    return n - (1 << 24 if n >= 1 << 23 else 0) + int(b or '0', 16) / 256


def profile(symbol, pixels):
    fills, lines = Counter(), Counter()
    layers, xs, ys = [], [], []
    # XFL stores the top layer first. Drawing uses painter's order.
    timeline = 'timelines' if symbol.tag == 'DOMDocument' else 'timeline'
    for layer in reversed(symbol.findall(f'./{timeline}/DOMTimeline/layers/DOMLayer')):
        if layer.get('layerType') in ('folder', 'guide'):
            continue
        frame = layer.find('frames/DOMFrame')
        if frame is None:
            continue
        local = Counter()
        for shape in frame.iter('DOMShape'):
            colors = {f.get('index'): c.get('color', '#000000').lower()
                      for f in shape.findall('fills/FillStyle') if (c := f.find('SolidColor')) is not None}
            strokes = {}
            for style in shape.findall('strokes/StrokeStyle'):
                line = style.find('SolidStroke')
                if line is not None and (ink := line.find('fill/SolidColor')) is not None:
                    strokes[style.get('index')] = (ink.get('color', '#000000').lower(), float(line.get('weight', 1)))
            matrix = shape.find('matrix/Matrix')
            attrs = matrix.attrib if matrix is not None else {}
            a, b, c, d, tx, ty = (float(attrs.get(k, default)) for k, default in
                                   zip(('a', 'b', 'c', 'd', 'tx', 'ty'), (1, 0, 0, 1, 0, 0)))
            scale = math.sqrt(abs(a*d - b*c))
            for edge in shape.findall('edges/Edge'):
                for side in ('fillStyle0', 'fillStyle1'):
                    if edge.get(side) in colors:
                        local[colors[edge.get(side)]] += 1
                if edge.get('strokeStyle') in strokes:
                    color, width = strokes[edge.get('strokeStyle')]
                    lines[color, round(width * scale, 3)] += 1
                for point in re.findall(r'[!|/\[]([^!|/\[S]+)', edge.get('edges', '')):
                    pair = point.split()
                    if len(pair) >= 2:
                        x, y = (coordinate(v) / 20 for v in pair[-2:])
                        xs.append(a*x + c*y + tx)
                        ys.append(b*x + d*y + ty)
        fills.update(local)
        layers.append(dict(name=layer.get('name', '')[:40], groups=len(list(frame.iter('DOMGroup'))),
                           shapes=len(list(frame.iter('DOMShape'))), bitmaps=len(list(frame.iter('DOMBitmapInstance'))),
                           fills=list(dict(local.most_common(4)))))
    if not xs or not (fills or lines):
        return None
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    if min(w, h) < .01 or not math.isfinite(w+h):
        return None
    span = max(w, h)
    # Count only style references in actual edges, never unused document swatches.
    strokes = [dict(color=c, width=d, per1000=round(1000*d/span, 2), edges=count)
               for (c, d), count in lines.most_common(5)]
    palette = sorted(fills, key=lambda c: (pixels[c], fills[c]), reverse=True)
    return dict(symbol=symbol.get('name', '[stage]'), size=[round(w, 2), round(h, 2)], strokes=strokes,
                fills=palette[:12], layerCount=len(layers), layers=layers[:10])


def measure(psd, image):
    def stem(path):
        return re.sub(r'_\d{10,}$', '', path.stem).strip().casefold()
    path = Path(psd)
    pairs = [f for f in path.parent.iterdir() if f.suffix.lower() == '.fla' and stem(f) == stem(path)
             and not f.is_symlink() and f.is_file()]
    if len(pairs) != 1:
        return {'reason': 'Không có đúng một FLA cùng tên.'}
    docs = list(documents(pairs[0]))
    scene = next((x for x in docs if x.tag == 'DOMDocument'), None)
    if scene is None:
        return {'reason': 'Không đọc được timeline XFL.'}
    symbols = {x.get('name'): x for x in docs if x.tag == 'DOMSymbolItem'}
    active = set()
    if scene.find('.//DOMShape') is not None:
        symbols['[stage]'] = scene
        active.add('[stage]')
    def visit(node, depth):
        if depth > 20:
            return
        for obj in node.iter('DOMSymbolInstance'):
            name = obj.get('libraryItemName')
            if name in symbols and name not in active:
                active.add(name)
                visit(symbols[name], depth + 1)
    visit(scene, 0)
    crop = image.crop(image.getbbox()).convert('RGBA')
    ratio = crop.width / crop.height
    crop.thumbnail((180, 180), resample=0)
    pixels = Counter()
    for count, (r, g, b, alpha) in crop.getcolors(180 * 180):
        if alpha > 240:
            pixels['#%02x%02x%02x' % (r, g, b)] += count
    candidates = []
    for name in sorted(active):
        item = profile(symbols[name], pixels)
        if not item:
            continue
        w, h = item['size']
        diff = abs(math.log(w/h/ratio))
        coverage = sum(pixels[c] for c in item['fills']) / max(1, sum(pixels.values()))
        candidates.append((diff + 0.55*(1-coverage), diff, item))
    candidates.sort(key=lambda t: t[0])
    if not candidates:
        return {'reason': 'Không thấy nét vector hỗ trợ trong symbol.'}
    score, diff, best = candidates[0]
    if diff > .23 or score > .61 or (len(candidates) > 1 and candidates[1][0] - score < .055):
        return {'reason': 'Không phân biệt chắc chắn symbol của lớp PSD.'}
    return {'style': best}

