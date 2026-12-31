"""The portal's drawings in the look of the auction logo: dark brown outline, gold sheen, soft shade, white glints."""
import math, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
K = '#4a2a05'
def lin(i, stops, v=1, a=None):
    x = a or ((0, 0, 0, 1) if v else (0, 0, 1, 0)); return '<linearGradient id="%s" x1="%s" y1="%s" x2="%s" y2="%s">%s</linearGradient>' % (i, *x, ''.join('<stop offset="%s" stop-color="%s"%s/>' % (o, c[:7], ' stop-opacity="%s"' % s[0] if s else '') for o, c, *s in stops))
def rad(i, stops, cx=.34, cy=.28, r=.85): return '<radialGradient id="%s" cx="%s" cy="%s" r="%s">%s</radialGradient>' % (i, cx, cy, r, ''.join('<stop offset="%s" stop-color="%s"%s/>' % (o, c, ' stop-opacity="%s"' % s[0] if s else '') for o, c, *s in stops))
SHEEN = [(0, '#8f560d'), (.07, '#d79a35'), (.2, '#fffbe6'), (.33, '#ffd97c'), (.56, '#e09f2f'), (.8, '#8f560d'), (.91, '#c98a22'), (1, '#ffe39c')]
DEFS = ''.join([
 lin('gold', [(0, '#fff8dd'), (.3, '#ffdc84'), (.62, '#d9962a'), (.82, '#b06d14'), (1, '#ffe39c')]),
 lin('rim', [(0, '#fffbe8'), (.24, '#ffd873'), (.48, '#b87418'), (.66, '#ffe9ae'), (1, '#a4640f')], a=(0, 0, 1, 1)),
 lin('sheen', SHEEN, 0), lin('sheen2', [(0, '#7f4a0a'), (.1, '#c98a22'), (.24, '#fff3c6'), (.42, '#f3bd4f'), (.72, '#a4640f'), (.9, '#7f4a0a'), (1, '#e2ab49')], 0),
 lin('blue', [(0, '#0a1457'), (.24, '#4a6bff'), (.5, '#2440c4'), (1, '#0a1457')], 0), lin('blueV', [(0, '#0f1f7c'), (.4, '#4a6bff'), (1, '#0a1457')]),
 lin('redH', [(0, '#7d0a1d'), (.25, '#ff6472'), (.5, '#d01b34'), (1, '#6a0717')], 0), lin('red', [(0, '#f04358'), (.5, '#c4162e'), (1, '#7d0a1d')]),
 lin('wood', [(0, '#c98d4c'), (.12, '#f3cf95'), (.36, '#fff0cc'), (.62, '#f2cd90'), (.88, '#d9a562'), (1, '#b87c3c')], 0), lin('edge', [(0, '#a4662b'), (.5, '#cf9450'), (1, '#8a511c')], 0),
 lin('cane', [(0, '#6a340c'), (.32, '#e09a55'), (.6, '#a55a20'), (1, '#4c2206')], 0),
 lin('round', [(0, '#050a30', .62), (.16, '#050a30', .1), (.27, '#ffffff', .62), (.36, '#ffffff', .12), (.6, '#050a30', .05), (1, '#050a30', .72)], 0),
 rad('ball', [(0, '#ffffff'), (.62, '#ffffff'), (1, '#eef2f8')]), rad('ballshade', [(0, '#5a6b88', 0), (.60, '#5a6b88', 0), (.84, '#5a6b88', .22), (1, '#3c4a66', .5)], .38, .34, .82), rad('field', [(0, '#4f74ff'), (.42, '#2440c4'), (1, '#090f45')], .5, .36, .75),
 rad('glow', [(0, '#fffbe0', 1), (.3, '#ffe08a', .7), (1, '#ffc94a', 0)], .5, .5, .5), rad('shade', [(0, '#03150a', .65), (.6, '#03150a', .35), (1, '#03150a', 0)], .5, .5, .5),
 lin('turf', [(0, '#2f9a3c'), (.5, '#1f7f2f'), (1, '#0d4a1c')]), lin('clay', [(0, '#e9c48c'), (.5, '#d6a566'), (1, '#b27c40')]),
])
def p(d, fill='none', w=0, s=K, **k): return '<path d="%s" fill="%s"%s%s/>' % (d, fill if fill[0] in '#n' else 'url(#%s)' % fill, ' stroke="%s" stroke-width="%s" stroke-linejoin="round" stroke-linecap="round"' % (s if s[0] == '#' else 'url(#%s)' % s, w) if w else '', ''.join(' %s="%s"' % (a.replace('_', '-'), v) for a, v in k.items()))
def g(body, t='', **k): return '<g%s%s>%s</g>' % (' transform="%s"' % t if t else '', ''.join(' %s="%s"' % (a.replace('_', '-'), v) for a, v in k.items()), body)
def glint(x, y, r): return p('M%s %sQ%s %s %s %s %s %s %s %s %s %s %s %s %s %s %s %sZ' % (x, y - r, x + r * .13, y - r * .13, x + r, y, x + r * .13, y + r * .13, x, y + r, x - r * .13, y + r * .13, x - r, y, x - r * .13, y - r * .13, x, y - r), '#fffdf0')
def star(x, y, r, fill='gold', w=0): return p('M' + ' '.join('%.1f %.1f' % (x + (r if i % 2 == 0 else r * .42) * math.sin(i * math.pi / 5), y - (r if i % 2 == 0 else r * .42) * math.cos(i * math.pi / 5)) for i in range(10)) + 'Z', fill, w)
_n = [0]
def clip(d, body): _n[0] += 1; i = 'c%d' % _n[0]; return '<clipPath id="%s"><path d="%s"/></clipPath><g clip-path="url(#%s)">%s</g>' % (i, d, i, body)
F = TTFont(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Cinzel-Black.ttf'))
def glyph(c, size): 
    s = F.getGlyphSet(); n = F.getBestCmap()[ord(c)]; q = SVGPathPen(s); s[n].draw(q); return q.getCommands(), size / F['head'].unitsPerEm, s[n].width * size / F['head'].unitsPerEm

def bat(o=7):
    """A playing bat, face on and turned a little so the thick edge shows. 178 wide, 1200 tall, toe at the bottom."""
    face = 'M8 420Q10 408 24 406L58 402H112L142 406Q152 408 153 420L157 1172Q156 1186 146 1189 80 1206 18 1189 6 1186 5 1172Z'
    side = 'M150 410 168 420Q176 424 176 436L186 800Q190 900 184 1010L178 1160Q176 1180 150 1190Z'
    b = p(side, 'edge', o) + ''.join(p('M%s 440C%s 760 %s 980 %s 1165' % (x, x + 7, x + 6, x - 3), 'none', 2, '#7a4517', opacity='.55') for x in (161, 168, 175))
    grain = ''.join(p('M%.1f 400C%.1f 640 %.1f 900 %.1f 1200' % (x, x + 3 * math.sin(i), x - 3 * math.cos(i * 2), x + 2), 'none', 2.4 if i % 3 else 3.4, '#b57a3a', opacity='.55') for i, x in enumerate(range(20, 152, 13)))
    # the splice, and a sticker in the logo's own blue and gold
    v = p('M50 398 81 560 112 398Z', 'cane', 3.5) + p('M65 398 80 520M81 398V530M97 398 82 520', 'none', 2, '#6a340c', opacity='.6')
    st = 'M-10 600 80 560 180 600V850L80 900 -10 850Z'
    stick = p(st, 'rim', 5) + p('M-10 616 80 577 180 616V835L80 882 -10 835Z', 'blue', 3) + p('M-10 640 36 730 -10 820Z M180 640 126 730 180 820Z', 'red', 3.5) + p('M80 594V640M80 820V866', 'none', 4, '#ffd97c') + star(81, 730, 46, 'gold', 4)
    low = p('M-10 872 80 919 180 872V888L80 936 -10 888Z', 'red', 2.5) + ''.join(star(33 + i * 24, 972 + (abs(i - 2) * -5), 9.5, '#8a4f1a') for i in range(5))
    b += p(face, 'wood') + clip(face, grain + v + stick + low + p('M30 420V1180', 'none', 13, '#ffffff', opacity='.42') + p('M147 420 150 1180', 'none', 14, '#8a511c', opacity='.30') + p('M0 1165Q80 1190 160 1165V1210H0Z', '#8a511c', opacity='.22')) + p(face, 'none', o)
    # the grip: long and slim, opening out where it meets the shoulders
    h = 'M57 22Q57 6 83 6 109 6 109 22L111 60Q108 70 107 84L106 300Q108 350 122 384 126 402 114 406H52Q40 402 44 384 58 350 60 300L59 84Q58 70 55 60Z'
    wrap = ''.join(p('M30 %d Q56 %d 83 %d 110 %d 140 %d' % (y + 12, y + 12, y, y + 12, y + 12), 'none', 3.2, '#6a0717', opacity='.8') + p('M30 %d Q56 %d 83 %d 110 %d 140 %d' % (y + 16, y + 16, y + 4, y + 16, y + 16), 'none', 1.8, '#ffb3b3', opacity='.6') for y in range(66, 400, 15))
    b += p(h, 'redH') + clip(h, wrap + p('M71 30V330', 'none', 7, '#ffffff', opacity='.55') + p('M50 60H116', 'none', 4, '#6a0717')) + p(h, 'none', o) + p('M48 392Q83 402 118 392L121 406Q83 416 45 406Z', 'sheen', 4); return b
def bat_side(o=7):
    d = 'M40 408H76L82 430C84 560 84 700 108 850 120 960 96 1080 74 1190L40 1194C38 1100 34 960 32 850 30 700 34 560 36 430Z'
    back = 'M82 430C84 560 84 700 108 850 120 960 96 1080 74 1190L62 1191C84 1080 92 960 84 850 74 700 72 560 72 430Z'
    h = 'M36 24Q36 6 58 6 80 6 80 24L81 60 78 84 77 402Q58 410 39 402L38 84 35 60Z'
    wrap = ''.join(p('M20 %d Q58 %d 96 %d' % (y + 6, y - 6, y + 6), 'none', 3.2, '#6a0717', opacity='.8') for y in range(66, 400, 15))
    return p(d, 'wood') + clip(d, ''.join(p('M%d 400C%d 700 %d 900 %d 1200' % (x, x + 2, x + 6, x), 'none', 2.4, '#b57a3a', opacity='.5') for x in (44, 52, 60, 70)) + p('M20 600H64L84 850 78 860H20Z', 'blue', 3) + p('M20 590H72V600H20ZM20 860H94V870H20Z', 'rim', 2) + star(52, 735, 15, 'gold', 2.5)) + p(back, 'edge', 3) + p(d, 'none', o) + p(h, 'redH') + clip(h, wrap + p('M48 30V380', 'none', 6, '#ffffff', opacity='.5')) + p(h, 'none', o)
def stumps(o=6, H=900):
    """Three printed stumps with turned wooden bails. 330 wide; the ground is at y = H + 60."""
    w = 58; top, bot = 62, H + 60; b = ''
    def one(x):
        body = 'M%s %sQ%s %s %s %sV%sQ%s %s %s %sZ' % (x, top + 26, x + w / 2, top - 6, x + w, top + 26, bot, x + w / 2, bot + 13, x, bot); c = lambda y, k=14: '%s %sQ%s %s %s %s' % (x - 2, y, x + w / 2, y + k, x + w + 2, y)
        def band(a, z, fill, k=14, sl=0): return p('M%s %sQ%s %s %s %sL%s %sQ%s %s %s %sZ' % (x - 2, a, x + w / 2, a + k, x + w + 2, a - sl, x + w + 2, z - sl, x + w / 2, z + k, x - 2, z), fill)
        s = p(body, '#16257e') + band(top - 20, 210, '#cf1a32') + band(196, 208, '#fff0d6', 14, 26) + band(214, 220, '#ffd97c', 14, 26) + band(236, 262, '#cf1a32', 14, 26) + band(262, 270, '#ffd97c', 14, 26)
        s += '<circle cx="%s" cy="350" r="19" fill="url(#gold)" stroke="%s" stroke-width="2.5"/>' % (x + w / 2, K) + star(x + w / 2, 351, 12, '#cf1a32')
        s += band(440, 560, '#ffc83e', 30) + '<circle cx="%s" cy="545" r="25" fill="#fff0b8" stroke="#e08a1c" stroke-width="3"/>' % (x + w / 2) + ''.join(p('M%.0f %.0fL%.0f %.0f' % (x + w / 2 + 33 * math.sin(a), 545 - 33 * math.cos(a), x + w / 2 + 60 * math.sin(a), 545 - 60 * math.cos(a)), 'none', 5, '#e0701c') for a in (-1, -.5, 0, .5, 1)) + band(540, 556, '#fff0d6', 14, 18) + band(556, 578, '#2a53e8', 14, 18) + band(578, 588, '#fff0d6', 14, 18) + band(604, 650, '#cf1a32', 14, 30) + band(650, 657, '#ffd97c', 14, 30)
        s += band(700, 800, '#2f62f2', 14, 24) + p('M%s 712l28 22 34-40M%s 760l24-26 36 30M%s 790l30-32 32 18' % (x - 2, x - 2, x - 2), 'none', 4, '#8db4ff') + band(800, 809, '#fff0d6', 14, 24) + band(846, 890, '#9cc0ff', 14, 20) + band(914, 922, '#4a6bff', 14, 14) + band(934, 942, '#fff0d6', 14, 14)
        return clip(body, s + '<rect x="%s" y="0" width="%s" height="%s" fill="url(#round)"/>' % (x, w, bot + 30)) + p(body, 'none', o) + clip(body, p('M%s %sQ%s %s %s %sV%sQ%s %s %s %sZ' % (x, top + 26, x + w / 2, top - 6, x + w, top + 26, top + 25, x + w / 2, top + 37, x, top + 25), 'wood', 3.5))
    xs = (0, 136, 272); b += ''.join(one(x) for x in xs)
    for a, z in ((xs[0], xs[1]), (xs[1], xs[2])):
        x0, x1 = a + 8 + (22 if a else 0), z + (22 if not a else 50); m = (x0 + x1) / 2; b += p('M%s 58H%sV71H%sZ' % (x0, x1, x0), 'gold', 4) + ''.join('<rect x="%s" y="47" width="15" height="35" rx="7" fill="url(#gold)" stroke="%s" stroke-width="3.5"/>' % (m - 37 + i * 15, K) for i in range(5)) + p('M%s 55H%s' % (m - 30, m + 28), 'none', 4, '#ffffff', opacity='.8')
    return b
def ball(R=100, ring=True, o=None):
    """The white ball of limited-overs cricket: a pure white cover and six rows of stitches, green in the outer rows and white in the two beside the join."""
    o = o or R * .055; s = ''; D = R * .985
    if ring: s += '<circle r="%s" fill="url(#rim)" stroke="%s" stroke-width="%s"/>' % (R * 1.19, K, o)
    s += '<circle r="%s" fill="url(#ball)" stroke="%s" stroke-width="%s"/>' % (R, K, o * (.7 if ring else 1))
    at = lambda k, t: (((1 - t) ** 2 + t * t) * (k - .10) * R + 2 * t * (1 - t) * (k * 1.5 + .34) * R, (-1 + 2 * t) * D)
    along = lambda k: 'M%.1f %.1fQ%.1f 0 %.1f %.1f' % ((k - .10) * R, -D, (k * 1.5 + .34) * R, (k - .10) * R, D)
    q = p(along(0), 'none', R * .43, '#dfe4ec') + p(along(0), 'none', R * .39, '#fafbfd')           # the seam stands a little proud of the cover
    n = 24
    for k, l, w, c in ((-.190, .031, .036, '#0b7a45'), (.190, .031, .036, '#0b7a45'), (-.118, .031, .036, '#0b7a45'), (.118, .031, .036, '#0b7a45'), (-.046, .031, .036, '#b4bdca'), (.046, .031, .036, '#b4bdca')):
        d = 1 if k > 0 else -1
        for i in range(n):
            t = (i + .5) / n; x, y = at(k * .86, t); a, b = at(k * .86, t + .012); dx, dy = a - x, b - y; m = math.hypot(dx, dy); ux, uy = dx / m, dy / m; vx, vy = ux * .88 - d * uy * .47, uy * .88 + d * ux * .47; q += p('M%.1f %.1fL%.1f %.1f' % (x - vx * l * R, y - vy * l * R, x + vx * l * R, y + vy * l * R), 'none', R * w, c)
    q += p(along(0), 'none', R * .014, '#8b97a8')
    s += clip('M%s 0A%s %s 0 1 1 %s 0A%s %s 0 1 1 %s 0Z' % (-R * .975, R * .975, R * .975, R * .975, R * .975, R * .975, -R * .975), g(q, 'rotate(18)') + '<circle r="%s" fill="url(#ballshade)"/>' % R)
    return s + p('M%.1f %.1fA%.1f %.1f 0 0 1 %.1f %.1f' % (-.74 * R, -.30 * R, .8 * R, .8 * R, -.22 * R, -.77 * R), 'none', R * .11, '#ffffff', opacity='.95') + p('M%.1f %.1fA%.1f %.1f 0 0 1 %.1f %.1f' % (.86 * R, .22 * R, .89 * R, .89 * R, .28 * R, .84 * R), 'none', R * .035, '#ffffff', opacity='.8')
def cup(o=7, medal=None):
    """A lidded trophy of our own design: finial, dome, engraved bowl with a ball-and-laurel medal, scrolled handles, fluted stem, stepped base. Middle at x = 0, foot at y = 1200."""
    m = lambda half: half  # (kept simple: every outline below is written for both sides)
    def turned(pts, fill='sheen', w=o):
        r = ' '.join(pts); 
        import re
        cmds = re.findall(r'([MLCQ])([^MLCQ]*)', r); P = []
        for c, a in cmds: n = [float(v) for v in a.replace(',', ' ').split()]; P.append((c, [(n[i], n[i + 1]) for i in range(0, len(n), 2)]))
        d = ''.join(c + ' '.join('%g %g' % q for q in a) for c, a in P); flat = [(c, a) for c, a in P]; pts2 = [a[-1] for _, a in flat]; back = 'L%g %g' % (-pts2[-1][0], pts2[-1][1])
        for i in range(len(flat) - 1, 0, -1): c, a = flat[i]; ctl = a[:-1][::-1] + [pts2[i - 1]]; back += c + ' '.join('%g %g' % (-x, y) for x, y in ctl)
        return d + back + 'Z'
    out = ''
    H = 'M250 372C300 330 368 334 392 384 418 440 404 520 372 580 344 632 292 668 232 676L226 640C276 630 314 602 336 560 362 512 372 452 354 410 338 376 300 380 262 412Z'
    curl = 'M250 372C262 340 296 316 330 322 348 296 384 300 392 326 372 322 360 334 366 350 340 336 300 344 262 392Z'; leaf = 'M396 470C424 462 440 476 438 500 420 494 406 500 392 512ZM352 604C372 612 374 632 362 646 352 632 340 630 326 632Z'
    for s in (1, -1): out += g(p(H, 'rim', o) + p(leaf, 'gold', 4.5) + p(curl, 'gold', 5) + p('M282 372C330 344 372 366 382 420 388 470 376 520 352 566', 'none', 6, '#fffdf0', opacity='.85'), 'scale(%d 1)' % s)
    bowl = turned(['M262 330', 'L268 372', 'C274 540 262 670 188 748', 'Q126 786 92 800']); rays = ''
    eng = ''.join(p('M%.0f 372q%.0f 34 %.0f 0' % (x, 15, 30), 'none', 4, K, opacity='.75') for x in range(-270, 270, 30)) + p('M-280 446H280M-280 456H280', 'none', 3.5, K, opacity='.7') + ''.join('<circle cx="%d" cy="423" r="7" fill="url(#gold)" stroke="%s" stroke-width="2.5"/>' % (x, K) for x in range(-255, 270, 30))
    pet = ''.join(p('M%d 822C%d 790 %d 740 %d 700 %d 740 %d 790 %d 822Z' % (x * .42, x - 44, x - 44, x, x + 44, x + 44, x * .42), 'gold', 4) + p('M%d 812Q%d 770 %d 722' % (x * .45, x * .9, x), 'none', 3, K, opacity='.6') for x in (-210, 210, -140, 140, -70, 70, 0))
    out += p(bowl, 'sheen') + clip(bowl, eng + pet + p('M-206 470C-206 560 -190 630 -150 690', 'none', 16, '#ffffff', opacity='.65') + p('M222 470C220 560 206 620 178 670', 'none', 9, '#fff3c6', opacity='.5')) + p(bowl, 'none', o)
    out += g('<circle r="190" fill="url(#rim)" stroke="%s" stroke-width="7"/>' % K + ''.join('<circle cx="%.1f" cy="%.1f" r="6" fill="url(#gold)" stroke="%s" stroke-width="2.4"/>' % (177 * math.cos(a), 177 * math.sin(a), K) for a in [i * math.tau / 40 for i in range(40)]) + '<circle r="164" fill="url(#field)" stroke="%s" stroke-width="5"/><circle r="164" fill="url(#glow)" opacity=".35"/>' % K + medal, 'translate(0 580)')
    out += p('M-282 318H282Q292 318 292 332 292 346 282 346H-282Q-292 346 -292 332 -292 318 -282 318Z', 'sheen2', o)
    dome = turned(['M56 128', 'C130 130 176 158 190 214', 'Q196 244 206 262', 'L262 318']); out += p(dome, 'sheen') + clip(dome, p('M-132 170C-158 188 -168 214 -172 244', 'none', 15, '#ffffff', opacity='.8') + ''.join(p('M%d 262Q%d 190 %d 128' % (x, x * .8, x * .32), 'none', 3.5, K, opacity='.45') for x in (-120, -60, 0, 60, 120)) + p('M-300 288Q0 306 300 288', 'none', 3.5, K, opacity='.6')) + p(dome, 'none', o)
    out += ''.join('<circle cx="%d" cy="263" r="9.5" fill="url(#gold)" stroke="%s" stroke-width="3"/>' % (x, K) for x in range(-207, 215, 23))
    out += p('M-66 112H66Q74 112 74 122 74 132 66 132H-66Q-74 132 -74 122 -74 112 -66 112Z', 'sheen2', o * .8) + p('M-26 74H26L32 112H-32Z', 'sheen', o * .8) + p('M0 -20C20 -20 24 4 30 24 38 44 58 50 58 62 58 76 40 80 0 80 -40 80 -58 76 -58 62 -58 50 -38 44 -30 24 -24 4 -20 -20 0 -20Z', 'sheen', o) + p('M-14 0C-18 26 -30 44 -36 54', 'none', 8, '#ffffff', opacity='.85')
    out += p('M-108 796H108Q116 796 116 808 116 820 108 820H-108Q-116 820 -116 808 -116 796 -108 796Z', 'sheen2', o * .85)
    stem = turned(['M98 820', 'C92 870 100 910 146 944']); out += p(stem, 'sheen') + clip(stem, ''.join(p('M%.0f 818C%.0f 880 %.0f 910 %.0f 946' % (x, x * .95, x * 1.05, x * 1.5), 'none', 5, K, opacity='.55') + p('M%.0f 818C%.0f 880 %.0f 910 %.0f 946' % (x + 7, x * .95 + 7, x * 1.05 + 7, x * 1.5 + 9), 'none', 4, '#fffbe6', opacity='.6') for x in range(-84, 100, 24))) + p(stem, 'none', o)
    out += p('M-158 944H158Q168 944 168 956 168 968 158 968H-158Q-168 968 -168 956 -168 944 -158 944Z', 'sheen2', o * .85)
    foot = turned(['M150 968', 'C176 976 190 1010 206 1040', 'Q216 1056 246 1066']); out += p(foot, 'sheen') + clip(foot, p('M-146 984C-164 1000 -174 1030 -192 1050', 'none', 14, '#ffffff', opacity='.75')) + p(foot, 'none', o) + ''.join(star(x, 1024, 15 if x else 20, '#a4640f') for x in (-96, -48, 0, 48, 96))
    for y, hw, h, f in ((1066, 262, 22, 'sheen2'), (1088, 246, 74, 'blue'), (1162, 276, 34, 'sheen2')): out += p('M%d %dH%dQ%d %d %d %dV%dQ0 %d %d %dZ' % (-hw, y, hw, hw + 4, y, hw + 4, y + 5, y + h, y + h + 16, -hw - 4, y + h), f, o)
    out += ''.join(p('M%d 1100h52v46h-52z' % x, 'gold', 3.5) for x in (-206, -132, 80, 154)) + p('M-58 1098H58V1152H-58Z', 'gold', 4) + star(0, 1126, 21, 'red', 3) + p('M-228 1096V1150', 'none', 6, '#cfe0ff', opacity='.8'); return out
LEAF = 'M0 0C-7 -9 -6 -20 0 -28 6 -20 7 -9 0 0Z'
def laurel(k=1, rx=100, ry=100, n=8, a0=205, a1=318, big=1):
    s = ''
    for sd in (1, -1):
        b = ''; arc = []
        for i in range(n): a = math.radians(a0 + (a1 - a0) * i / (n - 1) + 65); arc.append((-abs(1) * rx * math.sin(a - math.pi / 2 + math.pi / 2) if 0 else rx * math.cos(a), ry * math.sin(a), a))
        pts = [(-rx * math.sin(math.radians(t)), ry * math.cos(math.radians(t))) for t in [18 + 122 * i / (n - 1) for i in range(n)]]; ang = [18 + 122 * i / (n - 1) for i in range(n)]
        d = 'M' + 'L'.join('%.1f %.1f' % (-rx * math.sin(math.radians(t)), ry * math.cos(math.radians(t))) for t in range(18, 141, 2)); b += p(d, 'none', 4.6 * k * 2.2) + p(d, 'none', 2.6 * k * 2.2, '#d9962a')
        for i, ((x, y), t) in enumerate(zip(pts, ang)):
            sc = (1.08 - .05 * i) * k * 2.2 * big
            for q, f in ((-46, 'gold'), (34, 'rim')): b += g(p(LEAF, f, 1.3), 'translate(%.1f %.1f) rotate(%.1f) scale(%.2f)' % (x, y, t - 90 + q, sc))
        x, y = pts[-1]; b += g(p(LEAF, 'gold', 1.4), 'translate(%.1f %.1f) rotate(%.1f) scale(%.2f)' % (x, y, ang[-1] - 90, .8 * k * 2.2 * big)); s += g(b, 'scale(%d 1)' % sd)
    return s
def big2(size=560, o=11):
    d, k, w = glyph('2', size); t = 'scale(%.4f %.4f)' % (k, -k); q = o / k
    return g('<path d="%s" fill="%s" stroke="%s" stroke-width="%.0f" stroke-linejoin="round"/>' % (d, '#8f560d', K, q * 2.2), 'translate(9 11) ' + t) + g('<path d="%s" fill="url(#g2)" stroke="%s" stroke-width="%.0f" stroke-linejoin="round" paint-order="stroke"/><path d="%s" fill="none" stroke="#fff8dd" stroke-width="%.0f" opacity=".8" clip-path="url(#two)"/><clipPath id="two"><path d="%s"/></clipPath>' % (d, K, q * 1.9, d, q * 1.0, d), t), w
def svg(vb, body, w): x, y, a, b = vb; return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s" width="%d" height="%d"><defs>%s%s</defs>%s</svg>' % (x, y, a, b, w, w * b / a, DEFS, lin('g2', [(0, '#ffe39c'), (.2, '#b06d14'), (.4, '#d9962a'), (.72, '#ffdc84'), (1, '#fff8dd')]), body)

def gavel(o=8, hl=640):
    """The logo's hammer, larger: a gold head with a blue band, and a turned wooden handle. Head along x with its middle at the origin, handle running down to y = hl."""
    y = hl - 40; h = 'M-34 96H34C30 150 27 190 30 230 40 330 42 430 34 %d Q30 %d 0 %d Q-30 %d -34 %d C-42 430 -40 330 -30 230 -27 190 -30 150 -34 96Z' % (y - 40, y, y, y, y - 40)
    s = p(h, 'cane', o) + p('M-16 160C-14 210 -24 300 -22 %d' % (y - 90), 'none', 8, '#ffd9a8', opacity='.7') + p('M14 150C14 230 22 330 18 %dM4 240C8 330 8 420 4 %d' % (y - 70, y - 100), 'none', 3, '#4c2206', opacity='.5')
    for a, z in ((118, 150), (y - 74, y - 48)): s += p('M-38 %dQ0 %d 38 %dV%dQ0 %d -38 %dZ' % (a, a + 9, a, z, z + 9, z), 'sheen', o * .75)
    s += '<circle cy="%d" r="38" fill="url(#rim)" stroke="%s" stroke-width="%s"/>' % (y + 6, K, o) + p('M-20 %dA26 26 0 0 1 2 %d' % (y - 2, y - 18), 'none', 7, '#ffffff', opacity='.8')
    s += p('M-150 -86H150V86H-150Z', 'cyl', o) + p('M-54 -86H54V86H-54Z', 'blueV', o * .7) + star(0, 2, 44, 'gold', o * .5)
    for sd in (1, -1):
        e = p('M52 -94h17v188h-17Z', 'cap', o * .6) + ''.join('<rect x="%d" y="-%d" width="24" height="%d" rx="11" fill="url(#cap)" stroke="%s" stroke-width="%s"/>' % (x, q, q * 2, K, o * .75) for x, q in ((104, 101), (131, 105))) + p('M150 -92Q168 -112 184 -112H212Q230 -112 230 -90V90Q230 112 212 112H184Q168 112 150 92Z', 'cap', o) + p('M196 -108V108', 'none', 4.5, K, opacity='.45')
        s += g(e, 'scale(%d 1)' % sd)
    return s + p('M-208 -82H-166M-96 -66H-74M74 -66H96M166 -82H208', 'none', 12, '#ffffff', opacity='.88')
def block(o=8):
    """The sounding block, seen from a little above. 480 wide, the top's middle at (0, 0)."""
    s = p('M-236 62V104C-236 152 -130 184 0 184S236 152 236 104V62Z', 'cane', o) + p('M-236 84C-236 132 -130 164 0 164S236 132 236 84V66C236 114 130 146 0 146S-236 114 -236 66Z', 'sheen2', o * .6) + '<ellipse cy="58" rx="240" ry="78" fill="url(#cane)" stroke="%s" stroke-width="%s"/>' % (K, o)
    s += p('M-206 -4V56C-206 92 -112 118 0 118S206 92 206 56V-4Z', 'cane', o) + '<ellipse rx="206" ry="66" fill="url(#rim)" stroke="%s" stroke-width="%s"/><ellipse cy="1" rx="182" ry="54" fill="url(#top)" stroke="%s" stroke-width="%s"/>' % (K, o, K, o * .6)
    return s + p('M-128 -20C-90 -38 -40 -44 0 -44', 'none', 9, '#fff', opacity='.6') + p('M-186 30C-186 50 -176 66 -160 76M-216 82C-214 104 -204 116 -188 126', 'none', 9, '#ffd9a8', opacity='.75')
DEFS += lin('cyl', [(0, '#d79a35'), (.14, '#fffbe6'), (.36, '#ffd97c'), (.62, '#e09f2f'), (.86, '#8f560d'), (1, '#e2ab49')]) + lin('cap', [(0, '#c98a22'), (.16, '#fff3c6'), (.42, '#f3bd4f'), (.8, '#7f4a0a'), (1, '#d39a3a')]) + rad('top', [(0, '#f0b071'), (.5, '#b86a2a'), (1, '#6a340c')])
