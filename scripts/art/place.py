"""Turns the renders into web pictures and puts them where the drawings used to be. Run after scenes.py: python3 place.py RENDER_DIR"""
import re, sys, pathlib
from PIL import Image
src, web = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parents[2] / 'apps/web'
art = web / 'public/art'; art.mkdir(exist_ok=True); Q = dict(stadium=76, ground=76, ground_m=78)
for f in sorted(src.glob('*.png')):
    im = Image.open(f).convert('RGBA'); im.save(art / f'{f.stem}.webp', quality=Q.get(f.stem, 84), alpha_quality=88, method=6); print(f.stem, im.size, round((art / f'{f.stem}.webp').stat().st_size / 1024), 'KB')
# Each picture is named once, as a symbol, so the single-file version carries it once.
BOX = dict(em20=(0, -6, 240, 232), cup=(0, 0, 390, 550), ball=(0, 0, 100, 100), bat=(0, 0, 60, 260), wicket=(0, 0, 120, 250), lamps=(0, 0, 160, 330), gavel=(-60, -60, 120, 120), hammer=(0, 0, 900, 520), block=(0, 0, 520, 300), stadium=(0, 0, 1600, 900), lamps_off=(0, 0, 160, 330), mode_single=(0, 0, 360, 130), mode_multi=(0, 0, 360, 130))
sym = lambda n: '<symbol id="%s" viewBox="%d %d %d %d"><image href="/art/%s.webp" x="%d" y="%d" width="%d" height="%d"/></symbol>' % (n, *BOX[n], n, *BOX[n])
p = web / 'index.html'; h = p.read_text()
for n in BOX:
    h, k = re.subn(r'<symbol id="%s"[\s\S]*?</symbol>' % n, lambda m: sym(n), h)
    if not k: h = h.replace('<symbol id="mark"', sym(n) + '<symbol id="mark"', 1)
h = re.sub(r'<symbol id="stands"[\s\S]*?</symbol>', '', h)
# The stadium at night. Unlit masts stand behind it; each beam group holds the lit lamps, so the opening can switch them on one by one.
TOWERS = [(150, 106, 1.0, .12, 'M100 106L300 900H820L200 106Z'), (1450, 106, 1.0, .36, 'M1400 106L780 900H1300L1500 106Z'), (480, 174, .66, .6, 'M447 174L640 900H1160L513 174Z'), (1120, 174, .66, .84, 'M1087 174L440 900H960L1153 174Z')]
def lamp(n, x, y, k):
    w = 156 * k
    if n == 'lamps': return '<svg x="%.1f" y="%.1f" width="%.1f" height="%.1f" viewBox="0 0 160 105"><use href="#lamps" width="160" height="330"/></svg>' % (x - w / 2, y - w * .345, w, w * 105 / 160)  # only the lit bank, so its mast stays behind the stand
    return '<use href="#%s" x="%.1f" y="%.1f" width="%.1f" height="%.1f"/>' % (n, x - w / 2, y - w * .345, w, w * 330 / 160)
stars = ''.join('<circle cx="%d" cy="%d" r="%.1f"/>' % ((i * 397) % 1600, (i * 211) % 250, .7 + i % 3 * .5) for i in range(46))
scene = '<svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="1600" height="900" fill="url(#night)"/><g fill="#dfe6ff" opacity=".55">' + stars + '</g>' + ''.join(lamp('lamps_off', x, y, k) for x, y, k, *_ in TOWERS) + '<use href="#stadium" width="1600" height="900"/>' + ''.join('<g class="beam" style="--d:%ss"><path d="%s" fill="url(#ray)" opacity=".62"/>%s<circle cx="%d" cy="%d" r="%d" fill="url(#halo)"/></g>' % (d, ray, lamp('lamps', x, y, k), x, y, 170 * k) for x, y, k, d, ray in TOWERS) + '</svg><!--/scene-->'
if 'id="night"' not in h: h = h.replace('<svg class="defs" aria-hidden="true"><defs>', '<svg class="defs" aria-hidden="true"><defs><linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040823"/><stop offset=".3" stop-color="#132a86"/><stop offset=".5" stop-color="#3a57c9"/><stop offset="1" stop-color="#0b2a1a"/></linearGradient>', 1)
h = re.sub(r'<svg class="scene"[\s\S]*?</svg><!--/scene-->', lambda m: scene, h, count=1); p.write_text(h)
q = web / 'src/anniversary/hero.html'; q.write_text(re.sub(r'<svg class="scene"[\s\S]*?</svg><!--/scene-->', lambda m: scene, q.read_text(), count=1))
print('index.html', round(len(h) / 1024), 'KB')
