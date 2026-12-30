from pathlib import Path
import sys
import tempfile
import unittest
from zipfile import ZipFile, ZIP_DEFLATED
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'packages/assets'))
from fla_style import measure


def symbol(name, color):
    return f"""<DOMSymbolItem name="{name}"><timeline><DOMTimeline><layers>
    <DOMLayer name="front"><frames><DOMFrame><elements><DOMGroup/></elements></DOMFrame></frames></DOMLayer>
    <DOMLayer name="back"><frames><DOMFrame><elements><DOMShape>
    <fills><FillStyle index="1"><SolidColor color="{color}"/></FillStyle>
    <FillStyle index="2"><SolidColor color="#003344"/></FillStyle></fills>
    <strokes><StrokeStyle index="1"><SolidStroke weight="2"><fill><SolidColor/></fill></SolidStroke></StrokeStyle></strokes>
    <edges><Edge fillStyle0="1" strokeStyle="1" edges="!0 0S7|4000 0!4000 0[4000 1500 0 2000"/></edges>
    </DOMShape></elements></DOMFrame></frames></DOMLayer>
    </layers></DOMTimeline></timeline></DOMSymbolItem>"""


class FlaStyle(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.psd = Path(folder.name) / '鱼_1761234567890.psd'
        self.image = Image.new('RGBA', (400, 200), '#ffaa33')
        self.fla = self.psd.with_name('鱼_1761234567891.fla')

    def archive(self, other):
        with ZipFile(self.fla, 'w', ZIP_DEFLATED) as z:
            z.writestr('DOMDocument.xml', '<DOMDocument><DOMSymbolInstance libraryItemName="a"/><DOMSymbolInstance libraryItemName="b"/></DOMDocument>')
            for name in ('a', 'b', 'unused'):
                z.writestr(f'LIBRARY/{name}.xml', symbol(name, other if name == 'a' else '#FFAA33'))

    def test_match_active_symbol_by_pixels(self):
        self.archive('#776655')
        s = measure(self.psd, self.image)['style']
        self.assertEqual(s['symbol'], 'b')
        self.assertEqual(s['strokes'][0]['per1000'], 10)
        self.assertEqual(s['fills'], ['#ffaa33'])
        self.assertEqual([l['name'] for l in s['layers']], ['back', 'front'])

    def test_missing_ambiguous_symbol_and_duplicate_file(self):
        self.assertIn('reason', measure(self.psd, self.image))
        self.archive('#ffaa33')
        self.assertIn('reason', measure(self.psd, self.image))
        self.fla.with_name('鱼.fla').touch()
        self.assertIn('reason', measure(self.psd, self.image))


if __name__ == '__main__':
    unittest.main()
