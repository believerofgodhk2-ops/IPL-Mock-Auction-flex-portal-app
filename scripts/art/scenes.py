"""Every picture on the portal, drawn in the look of the auction logo. Run: python3 scenes.py OUT_DIR, then node shoot.mjs OUT_DIR, then python3 place.py OUT_DIR   (needs fonttools and pillow)"""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *
def rays(cx, cy, R, n=16, o=.13): return p(''.join('M%s %sL%.0f %.0f %.0f %.0fZ' % (cx, cy, cx + R * math.cos(i * math.tau / n), cy + R * math.sin(i * math.tau / n), cx + R * math.cos((i + .5) * math.tau / n), cy + R * math.sin((i + .5) * math.tau / n)) for i in range(n)), '#cfe0ff', opacity=o)
def shadow(x, y, rx, ry): return '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="url(#shade)"/>' % (x, y, rx, ry)
def tufts(x0, x1, y, h, n, seed=1):
    r = random.Random(seed); return ''.join(p('M%.0f %.0fq%.0f %.0f %.0f %.0f q%.0f %.0f %.0f %.0fZ' % (x, y + r.uniform(-3, 5), a * .3, -h * .6, a, -k, -a * .1, k * .5, w - a, k), c, 2.4, '#0b3d18') for x, a, k, w, c in ((r.uniform(x0, x1), r.uniform(-12, 12), h * r.uniform(.6, 1.2), r.uniform(9, 14), r.choice(['#3fb14b', '#2f9a3c', '#58c85c'])) for _ in range(n)))
def emblem(k=1):
    """k thickens the outlines for small sizes."""
    s = laurel(1.55, 540, 500, 11, big=1.28) + g(stumps(8 * k, 900), 'translate(-126 -590) scale(.80)')
    two, w = big2(640, 13 * (1 + (k - 1) * .5)); s += g(two, 'translate(-452 150)') + g(ball(184, True, 9 * k), 'translate(232 -62)') + g(bat(9 * k), 'translate(-452 376) rotate(76) scale(.84) translate(-81 -1200)'); return s
def medal(): return g(emblem(1.6), 'translate(2 8) scale(.272)')
def lampmast(x, y, k):
    f = p('M-13 60 -19 300H19L13 60Z', '#33408f', 5) + p(''.join('M%.0f %dL%.0f %dM%.0f %dL%.0f %d' % (-13 - i * 1.6, 90 + i * 60, 15 + i * 1.6, 150 + i * 60, 13 + i * 1.6, 90 + i * 60, -15 - i * 1.6, 150 + i * 60) for i in range(3)), 'none', 4, '#8fa2ff')
    f += '<circle cy="0" r="230" fill="url(#glow)" opacity=".85"/>' + '<rect x="-104" y="-66" width="208" height="132" rx="12" fill="url(#rim)" stroke="%s" stroke-width="6"/>' % K + ''.join('<circle cx="%d" cy="%d" r="16" fill="#fffdf0" stroke="%s" stroke-width="3.5"/>' % (-76 + c * 38, -40 + r_ * 40, K) for c in range(5) for r_ in range(3)); return g(f, 'translate(%s %s) scale(%s)' % (x, y, k))
def sky(W, H=1000):
    hz = 500; b = '<rect width="%d" height="%d" fill="url(#field)"/>' % (W, H) + rays(W / 2, hz, 1700, 22, .12)
    b += ''.join(p('M%d 130L%d %d H%dZ' % (x, a, hz + 60, c), '#fffbe0', opacity='.10') for x, a, c in ((190, 420, 1000), (W - 190, W - 1000, W - 420), (560, 700, 1150), (W - 560, W - 1150, W - 700)))
    b += lampmast(190, 130, .92) + lampmast(W - 190, 130, .92) + (lampmast(560, 190, .62) + lampmast(W - 560, 190, .62) if W > 1500 else '')
    return b
def stands(W, r):
    # the stands: a gold-edged roof and two tiers of crowd
    tier = lambda y0, y1, d: 'M-10 %dQ%d %d %d %dV%dQ%d %d -10 %dZ' % (y0, W / 2, y0 + d, W + 10, y0, y1, W / 2, y1 + d * .8, y1)
    b = p(tier(268, 520, 110), '#101a5e', 6); cols = ['#ffd24a', '#e8384f', '#5f86ff', '#ffffff', '#ff8a3a', '#a65cff', '#36c08a']
    for y0, y1, d, z in ((318, 396, 104, 11.5), (424, 500, 92, 13.5)):
        crowd = ''; y = y0
        while y < y1 + 8:
            for i in range(int(W / z / 1.25) + 2):
                x = i * z * 1.25 + r.uniform(-2, 2); t = x / W; yy = y + d * 2 * t * (1 - t) + r.uniform(-2, 2); crowd += '<circle cx="%.0f" cy="%.0f" r="%.1f" fill="%s"/>' % (x, yy, z * .46, r.choice(cols))
            y += z * 1.15
        b += p(tier(y0 - 10, y1, d), '#0a1145', 4) + clip(tier(y0 - 10, y1, d), g(crowd, opacity='.92'))
    for y0, h, d, f in ((262, 26, 110, 'gold'), (400, 18, 98, 'gold'), (500, 62, 88, 'blueV')): b += p(tier(y0, y0 + h, d), f, 5)
    return b
def field_(W, H, X, r):
    # mown grass: bands running away to the horizon, crossed by lighter ones
    field = 'M-10 570Q%d 534 %d 570V%dH-10Z' % (W / 2, W + 10, H + 10); b = p('M-10 566Q%d 530 %d 566V%dH-10Z' % (W / 2, W + 10, H + 10), 'turf', 6)
    v = ''.join(p('M%.0f 540L%.0f %d H%.0fL%.0f 540Z' % (X + a * 110, X + a * 430, H + 10, X + (a + 1) * 430, X + (a + 1) * 110), '#8bea74', opacity='.17') for a in range(-23, 23, 2))
    ys = [548, 566, 590, 622, 664, 718, 786, 872, 980, 1100]; v += ''.join(p('M-10 %dH%dV%dH-10Z' % (ys[i], W + 10, ys[i + 1]), '#0b3d18', opacity='.13') for i in range(0, 9, 2))
    b += clip(field, v)
    return b
def pitch(H, X, r):
    # the pitch
    L = lambda y: X - 190 - (y - 580) * .60; R_ = lambda y: X + 190 + (y - 580) * .60
    pit = 'M%.0f 580H%.0fL%.0f %dH%.0fZ' % (L(580), R_(580), R_(H + 10), H + 10, L(H + 10)); b = p(pit, 'clay', 5) + clip(pit, ''.join(p('M%.0f %.0fq%.0f -3 %.0f 1' % (x, y, 14 + t * 30, 28 + t * 60), 'none', '%.1f' % (1.4 + t * 1.8), c, opacity='.42') for x, y, t, c in ((r.uniform(X - 600, X + 600), 584 + t * 420, t, r.choice(['#a4703a', '#f3d6a4', '#8f5c2a'])) for t in (r.random() for _ in range(150)))) + p('M%.0f 580L%.0f %dH%.0fL%.0f 580Z' % (X - 60, X - 190, H + 10, X + 190, X + 60), '#fff0cc', opacity='.18'))
    # creases, chalked on the ground
    by, py = 806, 930; b += p('M%.0f %dH%.0f' % (L(by) + 26, by, R_(by) - 26), 'none', 9, '#fffdf0', opacity='.95') + p('M%.0f %dH%.0f' % (L(py) + 14, py, R_(py) - 14), 'none', 11, '#fffdf0', opacity='.95') + p('M%.0f %dL%.0f %dM%.0f %dL%.0f %d' % (L(by) + 60, by - 30, L(py) + 20, py + 42, R_(by) - 60, by - 30, R_(py) - 20, py + 30), 'none', 8, '#fffdf0', opacity='.95')
    return b
def still(X, cx, r):
    # stumps, with the bat leaning on them and the ball beside its toe, all on the pitch
    sx = X - 196; k = .62; b = shadow(sx + 150, 806, 190, 13) + shadow(sx + 400, 838, 150, 15) + p('M%d 812 %d 836H%d L%d 812Z' % (sx + 10, sx + 250, sx + 330, sx + 190), '#5c3512', opacity='.28')
    b += ''.join('<ellipse cx="%.0f" cy="806" rx="25" ry="7" fill="#7a4a1c"/>' % (sx + (x + 29) * k) for x in (0, 136, 272)) + g(stumps(8, 900), 'translate(%d %.0f) scale(%s)' % (sx, 806 - 966 * k, k))
    b += g(bat(9), 'translate(%d 840) rotate(-19.5) scale(.565) translate(-81 -1200)' % (sx + 385))
    b += shadow(sx + 474, 906, 78, 13) + '<ellipse cx="%d" cy="904" rx="26" ry="5" fill="#5c3512" opacity=".7"/>' % (sx + 464) + g(ball(47, False, 5), 'translate(%d 858)' % (sx + 464))
    # the trophy, with its shadow on the grass
    cy = 950; b += shadow(cx + 40, cy + 4, 310, 30) + '<ellipse cx="%d" cy="%d" rx="215" ry="17" fill="#04200c" opacity=".55"/>' % (cx, cy) + g(cup(8, medal()), 'translate(%d %.0f) scale(.70)' % (cx, cy - 1212 * .70))
    b += glint(cx - 202, 330, 36) + glint(cx + 198, 560, 22) + glint(sx + 30, 250, 22) + glint(sx + 440, 836, 15); return b

def ground(W, X, cx, H=1000): r = random.Random(4); return sky(W, H) + stands(W, r) + field_(W, H, X, r) + pitch(H, X, r) + still(X, cx, r)
def stadium():
    """The empty stadium with a clear sky, 1600 by 900: the opening, the home banner and the mode cards stand in front of it."""
    r = random.Random(4); return g(stands(2000, r) + field_(2000, 1300, 1000, r), 'translate(0 26) scale(.8 .92)')
def lamps(lit=True):
    f = p('M-13 60 -22 430H22L13 60Z', '#33408f', 6) + p(''.join('M%.1f %dL%.1f %dM%.1f %dL%.1f %d' % (-13 - i * 1.2, 80 + i * 56, 14 + i * 1.2, 136 + i * 56, 13 + i * 1.2, 80 + i * 56, -14 - i * 1.2, 136 + i * 56) for i in range(6)), 'none', 4.5, '#8fa2ff') + '<rect x="-108" y="-70" width="216" height="140" rx="13" fill="url(#rim)" stroke="%s" stroke-width="7"/>' % K
    return f + ''.join('<circle cx="%d" cy="%d" r="17" fill="%s" stroke="%s" stroke-width="4"/>' % (-80 + c * 40, -42 + q * 42, '#fffdf0' if lit else '#4a5590', K) for c in range(5) for q in range(3))
def hammer(): return g(gavel(9, 660), 'translate(170 266) rotate(-90) scale(1.04)')
def single(): return shadow(312, 238, 60, 7) + shadow(204, 246, 40, 6) + shadow(446, 246, 84, 9) + g(stumps(13, 900), 'translate(272 18) scale(.228)') + g(ball(27, False, 3), 'translate(204 218)') + g(block(10), 'translate(440 206) scale(.29)') + g(gavel(11, 600), 'translate(424 132) rotate(-64) scale(.27)')
def multi(): return shadow(360, 250, 120, 9) + g(g(bat(11), 'rotate(47) translate(-81 -1200)'), 'translate(268 236) scale(.232)') + g(g(bat(11), 'rotate(47) translate(-81 -1200)'), 'translate(452 236) scale(-.232 .232)') + g(ball(31, False, 3.4), 'translate(360 224)')
A = dict(
    em20=((-625, -606, 1250, 1208), emblem(1.15), 960), cup=((-448, -34, 896, 1262), cup(8, medal()), 780), ball=((-196, -196, 392, 392), ball(186, False, 11), 400), bat=((-40, -12, 280, 1220), bat(8), 300), wicket=((-28, 34, 442, 938), stumps(8), 480),
    lamps=((-127, -87, 254, 524), lamps(), 320), lamps_off=((-127, -87, 254, 524), lamps(False), 320), gavel=((-300, -300, 600, 600), g(gavel(9, 560), 'translate(-86 -86) rotate(-42) scale(.72)'), 600), hammer=((0, 0, 900, 520), hammer(), 900), block=((0, 0, 520, 300), g(block(), 'translate(260 86)'), 520),
    stadium=((0, 0, 1600, 900), stadium(), 1920), mode_single=((0, 0, 720, 260), single(), 1000), mode_multi=((0, 0, 720, 260), multi(), 1000),
    ground=((0, 0, 2600, 1000), ground(2600, 1540, 782), 2200), ground_m=((0, 0, 1300, 1000), ground(1300, 936, 336), 1080))
if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    for n, (vb, b, w) in A.items(): (out / (n + '.svg')).write_text(svg(vb, b, w))
