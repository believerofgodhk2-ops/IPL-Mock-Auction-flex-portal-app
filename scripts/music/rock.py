"""Writes ten hard-rock tracks for the pages before the auction: pumped up, 'I am ready'. Loud guitars, big drums.
Every riff, tune and beat is written here and every sound is computed. No recording was used or copied.
Run from this folder: python3 rock.py ../../apps/web/public/music [name ...]   (needs numpy, scipy and ffmpeg)"""
import sys, json, hashlib, subprocess, pathlib
import numpy as np
from scipy.signal import butter, sosfilt
from compose import SR, env, harm, hit
from matchday import Match, DRUM, MIX, filt, drive, crowd, horns, stab, stacc, strs, saw, boom
rng = np.random.default_rng(11)
hp = lambda x, f: sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x)

def rig(f, n, notes, gain, bright, shape, top, vib=0, picks=2):
    """One guitar part: tightened, driven through two stages of amplifier, then a speaker cabinet with a microphone in front."""
    x = np.zeros(n); t = np.arange(n) / SR
    for _ in range(picks):
        for r in notes: x += harm(f * r, n, bright, .75, rng.uniform(-7, 7), vib)
    k = min(n, int(.012 * SR)); x[:k] += rng.normal(size=k) * np.linspace(3, 0, k); x = hp(x * shape(t), 110)
    y = drive(hp(drive(x, gain) + .12, 80), 2.2); y = filt(y, 75, top, 2); return y + .7 * filt(y, 1700, 3600, 1) - .1 * filt(y, 380, 620, 1)
def ring(f, s, v=1): n = int((s + .06) * SR); return v * .32 * np.stack([rig(f, n, (1, 1.4983, 2), 2.4, 1500, lambda t: np.exp(-t * .55), 5200) * env(n, .002, .1, 1, .05) for _ in (0, 1)])
def mute(f, s, v=1): n = int((min(s, .2) + .04) * SR); return v * .4 * np.stack([rig(f, n, (1, 1.4983), 1.9, 800, lambda t: np.exp(-t * 17), 3600) * env(n, .002, .1, 1, .03) for _ in (0, 1)])
def solo(f, s, v=1): n = int((s + .1) * SR); y = rig(f, n, (1,), 5, 2600, lambda t: np.exp(-t * .4), 5600, 1.1, 1) * env(n, .004, .1, 1, .09); d = int(.012 * SR); return v * .27 * np.stack([y, np.pad(y, (d, 0))[:n]])
def grit(f, s, v=1): n = int((s + .03) * SR); t = np.arange(n) / SR; x = harm(f, n, 900, .8) + np.sin(2 * np.pi * f * t); y = .75 * np.sin(2 * np.pi * f * t) + .6 * filt(drive(x, 2.4), 70, 2600); return v * .25 * np.stack([y * env(n, .003, .2, .8, .03)] * 2)
DRUM['ride'] = (hit(.5, [(3100, 3090, 1, .1, 9), (4700, 4690, 1, .08, 11)], (5000, 13500, .5, 9)), .35, .06)
DRUM['deep'] = (np.tanh(2 * hit(.5, [(225, 172, 26, .9, 13), (340, 300, 30, .3, 24)], (700, 9000, .8, 12))), 0, .4)
MIX.update(ride=1.5, deep=.9, snare=1.05, kick=.78, tom=.55, crash=1.2, taiko=.55, stomp=.8)

class Rock(Match):
    def __init__(s, bpm, key, bars, **k): super().__init__(bpm, key, list(range(12)), bars, **k)
    def riff(s, bar, text, v=1, bass=True, pan=None):
        """Sixteenths. A number is a fret above the open string; m mutes it with the palm, - lets it ring on, . is silence."""
        c = text.split()
        for i, x in enumerate(c):
            if x in '-.': continue
            m = x.endswith('m'); n = int(x.rstrip('m')); l = 1
            while i + l < len(c) and c[i + l] == '-': l += 1
            s.play(mute if m else ring, bar, i / 4, n + 1, l / 4 if not m else .25, 1.05 if m and i % 4 else 1.2 if m else 1, 0, hum=.002, send=.06 if m else .12, duck=.25, **({'pan': pan} if pan else {}))
            if bass: s.play(grit, bar, i / 4, n + 1, l / 4 if not m else .22, .95, -1, hum=.002, send=.01, duck=.5)
    def lead(s, inst, bar, notes, v=1, oc=0, **k): s.tune(inst, bar, [(b, d + 1, l) for b, d, l in notes], v, oc, **k)
    def fill(s, bar, big=False): s.drums(bar, dict(tom='........XxXxX.X.' if not big else 'XxXxXxXxXXXXXXXX', deep='............x.XX' if not big else '........x.x.xXXX'), .7)

def build(bpm, key, a, b, chords, tune, beat, chorus, brk, order, second=None, extra=None, swing=0, then=()):
    """order: (part, bars) with parts i intro, a verse riff, c chorus, b breakdown, u build-up, e ending. a and b are two-bar riffs."""
    total = sum(n for _, n in order) + sum(x['n'] for x in then); s = Rock(bpm, key, total, swing=swing); s.stand(.035); bar = 0; seen = 0
    for k, (p, n) in enumerate(order):
        nxt = order[k + 1][0] if k + 1 < len(order) else ''
        if p in 'ce': seen += p == 'c'
        for j in range(n):
            q = bar + j; end = j == n - 1; ch = chords[j % len(chords)]
            if j == 0 and p in 'ac': s.drums(q, dict(crash='X...............'), .75)
            if p == 'i':
                if j % 2 == 0: s.riff(q, a, bass=j >= n // 2, pan=-.7 if j < n // 2 else None)
                s.drums(q, dict(hat='x...x...x...x...', kick='X.......X.......' if j >= n // 2 else 'X...............', claps='....X.......X...' if j >= n // 2 else '................'), .75)
            elif p == 'a':
                if j % 2 == 0: s.riff(q, b if (j // 2) % 4 == 3 else a)
                s.drums(q, beat[j % 2], .9)
            elif p in 'ce':
                s.riff(q, chorus.replace('R', str(ch)).replace('F', str(ch + 7 if ch < 6 else ch - 5))); s.drums(q, dict(kick='X.....X.X.X.....' if j % 2 == 0 else 'X..X..X.X.....X.', deep='....X.......X...', ride='x.x.x.x.x.x.x.x.', crash='X...............' if j % 4 == 0 else '................'), .92)
            elif p == 'b':
                if j % 2 == 0: s.riff(q, brk)
                s.drums(q, dict(stomp='X.....X.X.......', kick='X.....X.X.......', claps='....X.......X...', taiko='X...............', hey='............X...' if j % 2 else '................'), .85)
            elif p == 'u':
                s.riff(q, ' '.join(['0m'] * 16)); s.drums(q, dict(kick='X...X...X...X...', deep='x...x...x...x...' if j < n / 2 else 'x.x.x.x.x.x.x.x.' if j < n - 1 else 'xxxxxxxxXXXXXXXX'), .6 + .3 * j / n)
            if end and (nxt or then) and p != 'u': s.fill(q, nxt == 'c')
        if p == 'c':
            for j in range(0, n, 4): s.lead(solo, bar + j, second if second and seen > 1 and j % 8 == 4 else tune, .52, 1, send=.35)
        if nxt == 'c' and p in 'bu': s.lift(bar + n - 1, 1, .45)
        if extra: extra(s, p, bar, n, seen)
        bar += n
    return suite(s, bar, then)
OPEN = [('i', 4), ('a', 8), ('c', 8), ('a', 4)]

# ---------- after the opening, every part brings something new ----------
SCALE, MAJ = (0, 2, 3, 5, 7, 8, 10), (7,)
def line(text):
    """'12:1.5 15:.5 r:2' is a tune: a fret above the open string and how many beats it lasts. Bars are divided by | only for reading."""
    out, at = [], 0
    for x in text.replace('|', ' ').split():
        d, l = x.split(':'); l = float(l)
        if d != 'r': out.append((at, int(d), l * .97))
        at += l
    return out, at
def triad(c, scale=SCALE, maj=MAJ): return (c, c + (4 if (c + 4) % 12 in scale and (c + 3) % 12 not in scale or c % 12 in maj else 3), c + 7)
def P(n, ch, riff=(), dr=(), ln=(), run=None, pad=(), up=0, dv=.9, rv=1, lift=False, fill=True, crash=True, scale=SCALE, maj=MAJ, bass=None): return dict(n=n, ch=ch, riff=riff, dr=dr, ln=ln, run=run, pad=pad, up=up, dv=dv, rv=rv, lift=lift, fill=fill, crash=crash, scale=scale, maj=maj, bass=bass)
def suite(s, bar, parts):
    """n bars; ch the chord of each bar; riff and dr one entry a bar, going round; ln tunes as (instrument, text, octave, loudness);
    run a pattern for racing strings above the chord; pad held chords; up moves the whole part to a higher key."""
    for p in parts:
        n, up = p['n'], p['up']; three = s.beats == 6
        for j in range(n):
            q, c = bar + j, p['ch'][j % len(p['ch'])] + up
            if p['crash'] and j == 0: s.drums(q, dict(crash='X...............'), .8)
            if p['riff']:
                t = ' '.join((lambda b, m: f'{b}{m}')((c + (7 if x[0] == 'F' and c < 6 else -5 if x[0] == 'F' else 0) + int(x[1:].rstrip('m') or 0)), 'm' if x.endswith('m') else '') if x[0] in 'RF' else x if x in '-.' else f"{int(x.rstrip('m')) + up}{'m' if x.endswith('m') else ''}" for x in p['riff'][j % len(p['riff'])].split()); s.riff(q, t)
            if p['dr']: s.drums(q, p['dr'][j % len(p['dr'])], p['dv'])
            if p['run']: k = len(p['run']); [s.play(stacc, q, i * s.beats / k, c + d + 13 - (12 if c > 6 else 0), s.beats / k, p['rv'] * (1.3 if i % (3 if three else 4) == 0 else 1), 0, pan=.35, send=.3) for i, d in enumerate(p['run'])]
            for inst, v, oc in p['pad']: [s.play(inst, q, 0, d + 1, s.beats * .98, v, oc - (c > 6), send=.45, duck=.5) for d in triad(c, tuple((x + up) % 12 for x in p['scale']), tuple((x + up) % 12 for x in p['maj']))]
            if p['bass']: [s.play(grit, q, t, c + 1, l, .9, -1 if c < 7 else -2, send=.02, duck=.5) for t, l in p['bass']]
            if j == n - 1 and p['fill']: s.drums(q, dict(tom='......X.xXXX', deep='......x.x.XX') if three else dict(tom='........XxXxX.XX', deep='............xXXX'), .7)
        for inst, text, oc, v, *at in p['ln']:
            notes, beats = line(text); b0 = bar + (at[0] if at else 0); s.lead(inst, b0, [(b, d + up, l) for b, d, l in notes], v, oc, send=.35)
        if p['lift']: s.lift(bar + n - 1, 1, .45)
        bar += n
    return s.done(1.2)
D = dict(
    half=[dict(kick='X.....X...X.....', deep='........X.......', ride='x...x...x...x...'), dict(kick='X..X......X...X.', deep='........X.......', ride='x...x...x...x.x.')], four=[dict(kick='X...X...X...X...', snare='....X.......X...', open='..x...x...x...x.')], tribal=[dict(taiko='X..x..X...X.x...', tom='..x..x..x..x..x.', claps='....X.......X...'), dict(taiko='X..x..X...X.x.X.', tom='..x..x..x.xx.xXX', claps='....X.......X...')],
    march=[dict(snare='X.xxX.x.X.xxXxxx', taiko='X.......X.......', stomp='X...X...X...X...'), dict(snare='X.xxX.x.XxxxXXXX', taiko='X.......X...X...', stomp='X...X...X...X...')], push=[dict(kick='X..X..X.X..X..X.', snare='....X.......X...', hat='x.x.x.x.x.x.x.x.'), dict(kick='X..X..X.X..X.XX.', snare='....X.......X.x.', hat='x.x.x.x.x.x.x.x.')], big=[dict(kick='X.....X.X.X.....', deep='....X.......X...', ride='x.x.x.x.x.x.x.x.'), dict(kick='X..X..X.X.....X.', deep='....X.......X...', ride='x.x.x.x.x.x.x.x.', open='..............x.')],
    dhol=[dict(dhol='X..x..X.X..x.xx.', stick='x.xXx.xXx.xXx.xx', claps='....X.......X...'), dict(dhol='X..x..X.X.X.XxXx', stick='x.xXx.xXx.xXx.xx', claps='....X.......X...', hey='............X...')], dtime=[dict(kick='X.x.X.x.X.x.X.x.', snare='..X...X...X...X.', hat='x.x.x.x.x.x.x.x.')], soft=[dict(taiko='X.........x.....', rim='....x.......x...'), dict(taiko='X.....x...x.....', rim='....x.......x..x')], stomp=[dict(stomp='X.X.....X.X.....', claps='....X.......X...'), dict(stomp='X.X.....X.X...X.', claps='....X.......X...', hey='............X...')],
    roll=[dict(kick='X...X...X...X...', deep='x...x...x...x...'), dict(kick='X...X...X...X...', deep='x...x...x...x...'), dict(kick='X...X...X...X...', deep='x.x.x.x.x.x.x.x.'), dict(kick='X...X...X...X...', deep='xxxxxxxxXXXXXXXX')], trap=[dict(kick='X.....x...X..x..', claps='........X.......', deep='........X.......', hat='x.x.xxx.x.xxx.xx'), dict(kick='X..x......X.....', claps='........X.....x.', deep='........X.......', hat='x.xxx.x.xxxxx.x.')],
    three=[dict(kick='X.....X..X..', deep='...X.....X..', ride='x.xx.xx.xx.x'), dict(kick='X..x..X.....', deep='...X.....X.x', ride='x.xx.xx.xx.x')], three_t=[dict(taiko='X..x.xX..x..', stomp='X.....X.....', claps='...X.....X..', rim='..x..x..x..x')], three_r=[dict(deep='x..x..x..x..', kick='X..X..X..X..'), dict(deep='x..x..x..x..', kick='X..X..X..X..'), dict(deep='x.xx.xx.xx.x', kick='X..X..X..X..'), dict(deep='xxxxxxXXXXXX', kick='X..X..X..X..')], hit=[dict(kick='X.......X.......', crash='X.......X.......', deep='X.......X.......'), dict(kick='X.......X.X.X.X.', crash='X.......X.......', deep='X.......X.X.X.X.'), dict(kick='X...............', crash='X...............', taiko='X...............'), {}], hit3=[dict(kick='X.....X.....', crash='X.....X.....', deep='X.....X.....'), dict(kick='X.....XX.XX.', crash='X.....X.....', deep='X.....XX.XX.'), dict(kick='X...........', crash='X...........', taiko='X...........'), {}])
CLIMB, STRAIGHT, HITS = ['Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm'], ['R - Rm Rm R - Rm Rm R - Rm Rm R - Rm Rm'], ['R - - - - - . . R - - - - - . .', 'R - - - - - . . R - R - R - R -', 'R - - - - - - - - - - - - - - -', '. . . . . . . . . . . . . . . .']
UPDOWN, ARCH, WHEEL = (0, 7, 12, 7, 15, 12, 7, 12, 0, 7, 12, 7, 19, 15, 12, 7), (0, 0, 7, 0, 12, 0, 7, 0, 0, 0, 7, 0, 12, 7, 12, 14), (12, 7, 0, 12, 7, 0, 12, 7, 12, 7, 0, 12, 7, 0, 7, 12)
END = lambda ch=0, up=0: P(4, [ch], HITS, D['hit'], up=up, fill=False, crash=False)
POWER = 'R - - - R - R - R - - - R - R -'; DRIVE = 'Rm Rm R - Rm Rm R - Rm Rm R - R - F -'; HOLD = 'R - - - - - R - - - R - - - R -'

def ready():
    """Straight for the door. A galloping riff that never lets go."""
    return build(134, 38, '0m 0m 0m 3 - 0m 0m 5 - 0m 0m 6 5 - 3 - 0m 0m 0m 3 - 0m 0m 5 - 3 - 0 - - 10 -', '0m 0m 0m 3 - 0m 0m 5 - 0m 0m 6 5 - 3 - 8 - - 8 - 7 - 5 - - 3 - 5 - 3 -', [0, 8, 3, 10],
        [(0, 12, 1.5), (1.5, 15, .5), (2, 19, 1.5), (3.5, 17, .5), (4, 15, 2), (6, 12, 1), (7, 15, 1), (8, 19, 1.5), (9.5, 22, .5), (10, 19, 1), (11, 15, 1), (12, 17, 1), (13, 14, 1), (14, 17, 2)], [dict(kick='X.xX..x.X.xX..x.', snare='....X.......X...', hat='x.x.x.x.x.x.x.x.'), dict(kick='X.xX..x.X..X..X.', snare='....X.......X..x', open='x...x...x...x...')], DRIVE, '0 - - - . . 0 - 3 - - - 5 - 3 - 0 - - - . . 0 - 6 - 5 - 3 - - -', OPEN,
        then=[
        P(8, [5, 8, 3, 10], ['R - - - - - Rm Rm R - . . R - Rm Rm'], D['half'], [(solo, '12:1 8:.5 12:.5 17:2 | 15:1 12:.5 15:.5 20:2 | 19:1.5 15:.5 22:2 | 22:.5 24:.5 22:1 17:2 | 17:.5 20:.5 24:2 20:1 | 24:.5 20:.5 27:2 24:1 | 22:.5 19:.5 27:1 26:.5 24:.5 22:1 | 26:3 r:1', 1, .52)]),
        P(8, [8, 10, 0, 0, 8, 10, 3, 7], (), D['tribal'], [(horns, '8:2 12:2 | 10:3 14:1 | 15:2 12:2 | 7:4 | 8:1 12:1 15:2 | 14:3 17:1 | 19:4 | 19:2 23:2', 0, .8)], ARCH, [(strs, .7, 1)], bass=((0, 1.9), (2, 1.9))),
        P(4, [0, 3, 5, 7], CLIMB, D['roll'], lift=True, fill=False), P(8, [0, 8, 3, 10, 0, 8, 5, 7], [DRIVE], D['big'], [(solo, '24:.5 24:.5 19:1 24:.5 26:.5 27:1 | 27:1 24:1 20:2 | 22:.5 22:.5 19:1 27:.5 26:.5 22:1 | 26:1.5 24:.5 22:2 | 24:.5 26:.5 27:1 31:2 | 32:1 31:.5 27:.5 24:2 | 29:1 27:.5 24:.5 20:1 24:1 | 26:2 23:2', 1, .52)], up=2),
        P(8, [0, 10, 8, 10], ['0m 0m 0 - 10 - 0m 0m 8 - 7 - 5 - 3 -', '0m 0m 0 - 10 - 0m 0m 5 - 3 - 0 - - -'], D['dtime'], [(crowd, '19:4 | 17:4 | 20:4 | 22:4 | 24:4 | 22:4 | 20:4 | 22:4', 0, .8)], up=2), END(0, 2)])
def tunnel():
    """Slow and huge. The whole stand stamps while the team waits in the dark."""
    def more(s, p, bar, n, seen):
        if p in 'iab': [s.drums(bar + j, dict(stomp='X.X.............X.X.............'[(j % 2) * 16:][:16], claps='....X.......X...'), .8) for j in range(n)]
        if p == 'c': [s.lead(crowd, bar + j, [(0, 12, 2), (2, 15, 2), (4, 15, 2), (6, 12, 2), (8, 19, 2), (10, 15, 2), (12, 17, 3.5)], .85, 1, send=.5) for j in range(0, n, 4)]
    return build(104, 40, '0 - . 0m 3 - 0m . 5 - . 5m 3 - 0 - 0 - . 0m 3 - 0m . 7 - 6 - 5 - 3 -', '0 - . 0m 3 - 0m . 5 - . 5m 3 - 0 - 10 - - - 8 - - - 7 - - - 5 - 3 -', [0, 3, 8, 10],
        [(0, 19, 1), (1, 19, .5), (1.5, 17, .5), (2, 15, 1), (3, 12, 1), (4, 15, 1.5), (5.5, 17, .5), (6, 19, 2), (8, 20, 1), (9, 19, .5), (9.5, 15, .5), (10, 12, 2), (12, 14, 1), (13, 17, 1), (14, 22, 2)], [dict(kick='X.....X.X.x.....', deep='....X.......X...', hat='x...x...x...x...'), dict(kick='X.....X.X.x...X.', deep='....X.......X...', open='x...x...x...x...')], HOLD, '0 - - - - - - - 3 - - - 5 - - - 0 - - - - - - - 6 - 5 - 3 - - -', OPEN[:3], extra=more, then=[
        P(8, [0, 7, 8, 3], (), D['stomp'], [(crowd, '12:2 10:1 7:1 | 14:3 10:1 | 15:2 12:2 | 10:4 | 12:2 15:2 | 19:3 17:1 | 20:2 15:2 | 19:4', 0, 1.1)], None, [(strs, .5, 1)], maj=(), bass=((0, 1.4), (1.5, .5), (2, 1.9))),
        P(8, [0, 0, 10, 10, 8, 8, 10, 10], ['Rm Rm R - Rm Rm R - Rm Rm Rm Rm R - F -'], D['four'], [(solo, '24:.25 22:.25 19:.5 22:.5 19:.5 17:1 15:1 | 12:.5 15:.5 17:.5 19:1.5 r:1 | 22:.25 24:.25 22:.5 17:1 14:1 17:1 | 22:3 r:1 | 20:.5 24:.5 27:1 24:.5 20:.5 15:1 | 20:.5 22:.5 24:3 | 26:1 22:.5 17:.5 22:1 26:1 | 29:3 r:1', 1, .5)]),
        P(2, [10, 10], CLIMB, D['roll'][2:], lift=True, fill=False), P(8, [0, 8, 10, 3, 8, 10, 0, 0], [HOLD], D['big'], [(solo, '19:1 24:1 27:2 | 27:1 24:1 20:2 | 26:1 29:1 26:2 | 27:2 22:2 | 24:1 27:1 32:2 | 29:1 26:1 22:2 | 24:4 | 24:4', 1, .5), (crowd, '12:4 | 15:4 | 14:4 | 10:4 | 15:4 | 14:4 | 12:8', 1, .8)]), END()])
def full_throttle():
    """Flat out, with dhol players running alongside the band."""
    def more(s, p, bar, n, seen):
        for j in range(n):
            if p in 'iab': s.drums(bar + j, dict(dhol='X..x..X.X..x.xx.' if j % 2 == 0 else 'X..x..X.X.X.XxXx', stick='x.xXx.xXx.xXx.xx'), .8)
            if p in 'ib' and j % 2: s.drums(bar + j, dict(hey='............X...'), .3)
    return build(164, 40, '0m 0m 0 - 0m 0m 3 - 0m 0m 5 - 3 - 0m 0m 0m 0m 0 - 0m 0m 3 - 0m 0m 7 - 5 - 3 -', '0m 0m 0 - 0m 0m 3 - 0m 0m 5 - 3 - 0m 0m 8 - 8m 8m 8 - 8m 8m 10 - 10m 10m 10 - 11 -', [0, 5, 8, 10, 0, 3, 8, 10],
        [(0, 12, .5), (.5, 14, .5), (1, 15, 1), (2, 19, 2), (4, 17, 1), (5, 15, .5), (5.5, 14, .5), (6, 12, 2), (8, 15, .5), (8.5, 17, .5), (9, 19, 1), (10, 24, 2), (12, 22, 1), (13, 19, 1), (14, 17, 2)], [dict(kick='X.x.X.x.X.x.X.x.', snare='....X.......X...', hat='x.x.x.x.x.x.x.x.'), dict(kick='X.xxX.x.X.xxX.x.', snare='....X.......X.x.', open='x...x...x...x...')], 'R - R - R - R - R - R - F - R -', '0 - - - 0m 0m 0m 0m 3 - - - 3m 3m 3m 3m 5 - - - 5m 5m 5m 5m 6 - - - 5 - 3 -', OPEN + [('b', 4)], then=[
        P(8, [0, 0, 8, 10], (), D['dhol'], [(horns, '12:.5 12:.5 15:1 r:2 | 12:.5 12:.5 19:1 r:2 | 15:.5 15:.5 20:1 r:2 | 17:.5 17:.5 22:2 r:1 | 24:.5 24:.5 19:1 r:2 | 24:.5 22:.5 19:1 r:2 | 20:.5 20:.5 15:1 r:2 | 22:3 r:1', 0, .75)], bass=((0, .5), (.75, .5), (1.5, .5), (2, .9), (3, .9))),
        P(16, [8, 10, 0, 7], ['R - - - - - - - R - - - Rm Rm R -'], D['half'], [(horns, '20:3 19:1 | 17:3 14:1 | 15:2 12:2 | 14:4 | 15:3 20:1 | 22:2 17:2 | 24:3 19:1 | 23:4', 0, .8), (solo, '20:1 24:1 27:2 | 26:1 22:1 29:2 | 27:1.5 26:.5 24:2 | 23:1 26:1 31:2 | 32:1.5 31:.5 27:2 | 34:2 29:2 | 31:1 27:1 24:2 | 26:1 23:3', 1, .5, 8)], ARCH, [(crowd, .45, 0)]),
        P(8, [0, 0, 5, 5, 8, 8, 7, 7], ['Rm Rm Rm R - Rm Rm R - Rm Rm R - F - R'], D['dtime'], [(solo, '12:.5 14:.5 15:.5 17:.5 19:1 15:1 | 19:.5 20:.5 22:.5 19:.5 15:2 | 17:.5 20:.5 24:.5 20:.5 17:1 20:1 | 24:3 r:1 | 27:.5 24:.5 20:.5 24:.5 27:1 32:1 | 31:.5 27:.5 24:3 | 26:.5 23:.5 19:.5 23:.5 26:1 31:1 | 35:3 r:1', 1, .48)]),
        P(4, [0, 0, 8, 10], CLIMB, D['roll'], lift=True, fill=False), P(16, [0, 3, 10, 5, 8, 3, 10, 10], ['R - Rm R - Rm R - R - Rm R - Rm F -'], [{**D['big'][k % 2], 'dhol': 'X..x..X.X..x.xx.'} for k in (0, 1)], [(solo, '24:1 24:.5 26:.5 27:2 | 27:1 26:.5 24:.5 22:2 | 26:1 26:.5 24:.5 22:2 | 20:1 24:1 29:2 | 32:1 31:.5 27:.5 24:2 | 31:1 27:1 22:2 | 29:1 26:1 22:1 26:1 | 34:4', 1, .5), (horns, '12:2 15:2 | 19:4 | 17:2 14:2 | 17:4 | 20:2 24:2 | 22:4 | 22:2 17:2 | 22:4', 0, .75, 8), (crowd, '24:4 | 22:4 | 22:4 | 20:4 | 20:4 | 19:4 | 22:8', 0, .8, 8)], up=2), END(0, 2)], extra=more)
def gloves_on():
    """Walking to the middle with a hood up. Bounce, deep bass and a riff that hits like a door."""
    def more(s, p, bar, n, seen):
        for j in range(n):
            if p in 'acb': [s.play(boom, bar + j, t, (0 if p != 'c' else (0, 8, 5, 7)[j % 4]) + 1, l, .7, -1 if p != 'c' or j % 4 == 0 else -2, send=.02) for t, l in ((0, 1), (1.75, .7), (2.5, 1))]
            if p == 'a': s.drums(bar + j, dict(hat='x.xxx.x.x.x.xxxx', claps='........X.......' if j % 2 == 0 else '........X.....x.'), .5)
            if p in 'ab' and j % 4 == 3: s.drums(bar + j, dict(hey='........X...X...'), .32)
    return build(94, 38, '0 - 0m . . 0m 3 - . 0m 0 - 1 - 0m . 0 - 0m . . 0m 3 - 5 - 3 - 1 - 0 -', '0 - 0m . . 0m 3 - . 0m 0 - 1 - 0m . 6 - - 5 - - 3 - 1 - - 0 - - 10 -', [0, 8, 5, 7],
        [(0, 12, .75), (.75, 12, .75), (1.5, 15, .5), (2, 14, 1), (3, 12, 1), (4, 15, .75), (4.75, 15, .75), (5.5, 20, .5), (6, 19, 2), (8, 17, .75), (8.75, 17, .75), (9.5, 20, .5), (10, 19, 1), (11, 17, 1), (12, 19, 1), (13, 14, 1), (14, 19, 2)], [dict(kick='X..x..X...X.....', deep='........X.......'), dict(kick='X..x..X..xX..x..', deep='........X.....x.')], HOLD, '0 - . . 0 - . . 3 - . 3 - . 1 - 0 - . . 0 - . . 6 - 5 - 3 - 1 -', OPEN[:3], extra=more, then=[
        P(8, [0, 1, 0, 10], (), D['trap'], [(stab, '12:.5 r:.25 12:.25 15:.5 12:.5 10:.5 7:1.5 | 13:.5 r:.25 13:.25 17:.5 13:.5 8:2 | 15:.5 r:.25 15:.25 19:.5 15:.5 12:.5 7:1.5 | 17:.5 14:.5 10:1 14:2 | 24:.5 r:.25 24:.25 19:.5 15:.5 12:2 | 25:.5 r:.25 25:.25 20:.5 17:.5 13:2 | 27:.5 24:.5 19:.5 15:.5 12:2 | 22:1 26:1 22:2', 0, .95)], WHEEL, scale=(0, 1, 3, 5, 7, 8, 10), bass=((0, 1.4), (2.5, 1.4))),
        P(8, [8, 3, 5, 0, 8, 3, 1, 7], [HOLD], D['half'], [(crowd, '15:1.5 12:.5 8:2 | 10:1.5 7:.5 15:2 | 17:1.5 15:.5 12:2 | 15:1 12:3 | 20:1.5 15:.5 12:2 | 19:1.5 15:.5 22:2 | 20:2 17:2 | 19:4', 0, 1.05), (solo, 'r:3 24:.5 27:.5 | r:3 22:.5 27:.5 | r:3 24:.5 29:.5 | r:4 | r:2 27:1 32:1 | 31:2 27:2 | 29:2 25:2 | 26:4', 1, .45)]),
        P(8, [0, 5, 8, 10, 0, 5, 1, 0], ['R - Rm . R - Rm R - Rm R - F - R -'], D['big'], [(solo, '24:.75 22:.25 19:1 24:2 | 20:.75 22:.25 24:1 29:2 | 27:.75 26:.25 24:1 20:2 | 22:.75 24:.25 26:1 29:2 | 31:.75 29:.25 27:1 24:2 | 29:.75 27:.25 24:1 20:2 | 25:1 29:1 32:2 | 31:4', 1, .5), (horns, '12:4 | 12:4 | 15:4 | 17:4 | 19:4 | 20:4 | 20:4 | 19:4', 0, .7)], scale=(0, 1, 3, 5, 7, 8, 10)), END()])
def captains_call():
    """Shoulders back. Guitars with horns and racing strings, proud and sure, like the last scene of a sports film."""
    def more(s, p, bar, n, seen):
        if p == 'c': [s.lead(horns, bar + j, [(0, 12, 1.5), (1.5, 12, .5), (2, 19, 2), (4, 17, 1.5), (5.5, 15, .5), (6, 14, 2), (8, 15, 1.5), (9.5, 15, .5), (10, 20, 2), (12, 19, 1.5), (13.5, 17, .5), (14, 14, 2)], .62, 0, send=.35) for j in range(0, n, 4)]
        if p in 'bi': [s.drums(bar + j, dict(taiko='X..x..X.X...X.X.'), .8) for j in range(n)]
        [s.play(stacc, bar + j, i / 4, ((0, 10, 8, 7)[j % 4] if p == 'c' else 0) + (12, 12, 19, 12, 24, 19, 15, 19)[i % 8] + 1, .25, 1.5 if p in 'bi' else 1, 0, pan=.35, send=.3) for j in range(n) for i in range(16)]
    return build(122, 38, '0 - 0m 0m 5 - 0m 0m 7 - 0m 0m 5 - 3 - 0 - 0m 0m 5 - 0m 0m 8 - 7 - 5 - 3 -', '0 - 0m 0m 5 - 0m 0m 7 - 0m 0m 5 - 3 - 10 - - 10 - - 8 - - 8 - - 7 - 5 -', [0, 10, 8, 7],
        [(0, 24, 1.5), (1.5, 24, .5), (2, 22, 1), (3, 19, 1), (4, 22, 1.5), (5.5, 21, .5), (6, 17, 2), (8, 20, 1.5), (9.5, 22, .5), (10, 24, 2), (12, 23, 1.5), (13.5, 26, .5), (14, 23, 2)], [dict(kick='X...x...X.x.x...', snare='....X.......X...', hat='x.x.x.x.x.x.x.x.'), dict(kick='X...x.x.X...x.x.', snare='....X.......X.xx', open='x...x...x...x...')], POWER, '0 - - - . . . . 5 - - - . . . . 7 - - - . . . . 8 - 7 - 5 - 3 -', OPEN, extra=more, then=[
        P(8, [3, 10, 5, 8, 3, 10, 8, 7], (), D['soft'], [(horns, '10:2 15:2 | 14:3 10:1 | 12:2 17:2 | 15:4 | 19:2 22:2 | 17:3 14:1 | 15:1 12:1 20:2 | 19:2 23:2', 0, .85)], UPDOWN, [(strs, .75, 1)], bass=((0, 3.8),)),
        P(8, [0, 0, 5, 5, 8, 10, 0, 7], ['R - Rm Rm R - Rm Rm R - R - R - Rm Rm'], D['march'], [(stab, '12:.75 12:.25 15:1 12:1 7:1 | 12:.75 15:.25 19:3 | 17:.75 17:.25 20:1 17:1 12:1 | 17:.75 20:.25 24:3 | 20:.75 20:.25 24:1 20:1 15:1 | 22:.75 22:.25 26:1 22:1 17:1 | 24:2 27:1 24:1 | 23:4', 0, 1), (crowd, '7:8 | 12:8 | 15:4 | 14:4 | 15:4 | 14:4', 1, .8)], ARCH),
        P(4, [8, 8, 10, 7], CLIMB, D['roll'], (), ARCH, lift=True, fill=False), P(12, [0, 3, 8, 7, 0, 3, 10, 5, 8, 10, 0, 0], [POWER], D['big'], [(horns, '12:1 19:2 17:1 | 15:1 22:3 | 20:1 24:2 20:1 | 19:4 | 24:1 19:2 24:1 | 27:1 22:3 | 26:2 22:2 | 24:4 | 27:2 24:2 | 26:2 29:2 | 24:8', 0, .85), (solo, 'r:4 | r:2 27:1 31:1 | r:4 | 31:1 26:1 23:2 | r:4 | r:2 31:1 34:1 | 34:1 29:1 26:2 | 29:2 24:2 | 32:2 27:2 | 34:2 29:2 | 31:8', 1, .5)], UPDOWN, [(strs, .4, 1)], up=2), END(0, 2)])
def last_ball():
    """Rock with the stadium lights on: guitars, a pulsing electronic edge and the crowd over the top."""
    def more(s, p, bar, n, seen):
        for j in range(n):
            if p in 'iau': [s.play(saw, bar + j, i / 4, (12, 12, 15, 12, 19, 12, 17, 15)[i % 8] + 1, .25, .6, 0, pan=.4 * (-1) ** i, send=.3, duck=.8) for i in range(16)]
            if p == 'c': [s.play(saw, bar + j, 0, (8, 3, 10, 0)[j % 4] + k + 1, 3.9, .5, 1, send=.3, duck=1) for k in ((0, 4, 7) if j % 4 != 3 else (0, 3, 7))]
        if p == 'c': [s.lead(crowd, bar + j, [(0, 15, 2), (2, 12, 2), (4, 15, 3), (7, 17, 1), (8, 17, 2), (10, 14, 2), (12, 12, 3.5)], .8, 1, send=.5) for j in range(0, n, 4)]
    return build(144, 40, '0m 0m 0m 0m 0 - 0m 0m 3 - 0m 0m 0 - 10 - 0m 0m 0m 0m 0 - 0m 0m 5 - 3 - 0 - - -', '0m 0m 0m 0m 0 - 0m 0m 3 - 0m 0m 0 - 10 - 8 - - - 8m 8m 8 - 10 - - - 10m 10m 10 -', [8, 3, 10, 0],
        [(0, 24, 1), (1, 22, .5), (1.5, 20, .5), (2, 19, 1), (3, 15, 1), (4, 19, 1.5), (5.5, 22, .5), (6, 19, 2), (8, 22, 1), (9, 20, .5), (9.5, 19, .5), (10, 17, 2), (12, 19, 1), (13, 15, 1), (14, 12, 2)], [dict(kick='X...X...X...X...', snare='....X.......X...', hat='x.xxx.xxx.xxx.xx'), dict(kick='X...X...X...X.x.', snare='....X.......X...', open='..x...x...x...x.')], DRIVE, '0 - - - 0 - - - 3 - - - 3 - 5 - 0 - - - 0 - - - 7 - 5 - 3 - - -', OPEN, extra=more, then=[
        P(8, [5, 8, 0, 7], (), D['four'], [(saw, '17:.5 r:.25 17:.25 20:.5 24:1 20:.5 17:1 | 20:.5 r:.25 20:.25 24:.5 27:1 24:.5 20:1 | 19:.5 r:.25 19:.25 24:.5 27:1 24:.5 19:1 | 23:1 26:1 19:2 | 24:.5 r:.25 24:.25 29:.5 24:1 20:.5 17:1 | 27:.5 r:.25 27:.25 32:.5 27:1 24:.5 20:1 | 31:1 27:1 24:2 | 26:2 23:2', 0, 1.1)], None, [(saw, .45, 1)], bass=[(k / 2 + .25, .24) for k in range(8)]),
        P(8, [8, 10, 3, 0], ['R - - - - - R - . . R - - - R -'], D['half'], [(solo, '15:2 20:2 | 22:3 17:1 | 19:2 22:2 | 24:2 19:2 | 27:2 24:2 | 29:3 26:1 | 27:1 31:1 27:2 | 24:4', 1, .5), (crowd, '20:4 | 17:4 | 15:4 | 19:4 | 20:4 | 22:4 | 22:4 | 24:4', 0, .8)]),
        P(8, [0, 0, 10, 10, 5, 5, 7, 7], ['Rm R - Rm R - Rm R - Rm R - Rm Rm R -'], D['push'], [(horns, '12:1.5 15:1.5 12:1 | 19:4 | 14:1.5 17:1.5 14:1 | 22:4 | 17:1.5 20:1.5 17:1 | 24:4 | 19:1.5 23:1.5 19:1 | 26:4', 0, .8)], WHEEL),
        P(4, [8, 8, 10, 10], CLIMB, D['roll'], lift=True, fill=False), P(16, [0, 3, 8, 5, 0, 3, 10, 10], [DRIVE], [{**D['four'][0], 'ride': 'x.x.x.x.x.x.x.x.'}, D['big'][1]], [(solo, '31:.5 27:.5 24:1 31:.5 32:.5 31:1 | 27:2 22:2 | 24:.5 27:.5 32:1 31:1 27:1 | 29:2 24:2 | 27:.5 31:.5 36:2 31:1 | 34:1.5 31:.5 27:2 | 29:1 26:1 29:1 34:1 | 34:4', 1, .48), (saw, '24:.5 27:.5 31:2 27:1 | 27:.5 31:.5 34:2 31:1 | 32:.5 27:.5 24:2 27:1 | 24:.5 20:.5 29:2 24:1 | 24:.5 27:.5 31:2 36:1 | 34:.5 31:.5 27:2 31:1 | 29:1.5 26:1.5 22:1 | 22:4', 0, 1.1, 8), (crowd, '19:4 | 22:4 | 20:4 | 20:4 | 24:4 | 22:4 | 22:8', 0, .8, 8)], None, [(saw, .35, 1)]), END()])

# ---------- four more with the same layers as captains_call (guitars, horns, racing strings, war drums), each with a tune, key, step and shape of its own ----------
def crest():
    """Three beats to the step, like flags coming round the boundary. In twelve-eight."""
    s = Rock(174, 43, 60, beats=6); s.stand(.035); R1, R2, R3 = ['R . Rm R . Rm R - R F - R', 'R . Rm R . Rm R3 - R R - -'], ['R - - - - Rm R - - R - -'], ['Rm R - Rm R - Rm R - R - -']; run = (0, 7, 12, 15, 12, 7, 0, 7, 12, 19, 15, 12)
    s.riff = lambda bar, text, v=1, bass=True, pan=None, old=s.riff: riff12(s, bar, text)
    return suite(s, 0, [P(4, [0, 0, 8, 10], (), D['three_t'], (), run, bass=((0, 2.8), (3, 2.8)), crash=False), P(8, [0, 0, 8, 10, 0, 0, 5, 7], R1, D['three_t'], [(horns, '12:1.5 7:1 12:.5 15:3 | 14:1.5 12:1 10:.5 7:3 | 8:1.5 12:1 15:.5 20:3 | 17:3 14:3 | 12:1.5 15:1 19:.5 24:3 | 22:1.5 19:1 15:.5 19:3 | 20:1.5 17:1 12:.5 17:3 | 14:3 11:3', 0, .8)], run),
        P(8, [3, 10, 0, 8, 3, 10, 5, 7], R2, D['three'], [(solo, '22:2.5 19:.5 15:3 | 17:2.5 22:.5 26:3 | 27:1.5 26:1 24:.5 19:3 | 20:3 24:3 | 27:2.5 22:.5 31:3 | 29:2.5 26:.5 22:3 | 24:1.5 20:1.5 17:3 | 19:3 23:3', 1, .5), (horns, '15:6 | 14:6 | 12:6 | 12:6 | 15:6 | 17:6 | 17:6 | 14:6', 0, .7)], run), P(4, [0], ['0 - 0m 0m 0m 3 - 0m 0m 5 - 6', '0 - 0m 0m 0m 7 - 5 - 3 - -'], D['three']),
        P(8, [8, 3, 10, 0, 8, 3, 5, 7], (), D['three_t'][:1], [(crowd, '20:3 15:3 | 19:4.5 15:1.5 | 17:3 22:3 | 19:6 | 24:3 20:3 | 22:4.5 19:1.5 | 20:3 24:3 | 23:6', 0, 1.1)], run, [(strs, .6, 1)], bass=((0, 5.8),), dv=.6), P(8, [0, 5, 10, 3, 8, 5, 7, 7], R3, D['three'], [(solo, '12:.5 14:.5 15:.5 19:1.5 r:3 | 17:.5 19:.5 20:.5 24:1.5 r:3 | 22:.5 24:.5 26:.5 29:1.5 r:3 | 27:3 22:3 | 24:1.5 27:1.5 32:3 | 29:1.5 24:1.5 20:3 | 23:1.5 26:1.5 31:3 | 35:6', 1, .5)]),
        P(4, [8, 8, 7, 7], ['Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm Rm'], D['three_r'], (), run, lift=True, fill=False), P(12, [0, 8, 3, 10, 0, 8, 5, 7, 8, 10, 0, 0], R2, D['three'], [(horns, '12:1 15:.5 19:4.5 | 20:1 19:.5 15:4.5 | 15:1 19:.5 22:4.5 | 22:1 21:.5 17:4.5 | 24:1 27:.5 24:4.5 | 27:1 24:.5 20:4.5 | 24:1 20:.5 29:4.5 | 26:6 | 27:3 24:3 | 29:3 26:3 | 24:12', 0, .85), (solo, 'r:3 27:1.5 31:1.5 | r:3 32:1.5 27:1.5 | r:3 31:1.5 34:1.5 | r:3 29:1.5 34:1.5 | r:3 31:1.5 36:1.5 | r:3 36:1.5 32:1.5 | 32:3 29:3 | 31:6 | 32:3 36:3 | 34:3 29:3 | 31:12', 1, .5)], run, up=2), P(4, [0], ['R - - - - . R - - - - .', 'R - - - - . R R - R R -', 'R - - - - - - - - - - -', '. . . . . . . . . . . .'], D['hit3'], up=2, fill=False, crash=False)])
def riff12(s, bar, text):
    c = text.split()
    for i, x in enumerate(c):
        if x in '-.': continue
        m = x.endswith('m'); n = int(x.rstrip('m')); l = 1
        while i + l < len(c) and c[i + l] == '-': l += 1
        s.play(mute if m else ring, bar, i / 2, n + 1, .5 if m else l / 2, 1.2 if m else 1, 0, hum=.002, send=.1, duck=.25); s.play(grit, bar, i / 2, n + 1, .45 if m else l / 2, .95, -1, hum=.002, send=.01, duck=.5)
def standard():
    """Head high. Slow, broad and in a major key: the anthem of the ten."""
    S, M = (0, 2, 4, 5, 7, 9, 10), (0, 5, 7, 10, 3, 8); s = Rock(100, 41, 50); s.stand(.04); V = ['R - - Rm R - - Rm R - Rm Rm R - F -']; k = dict(scale=S, maj=M)
    return suite(s, 0, [P(4, [0, 0, 10, 5], (), D['march'], [(horns, '7:1 12:3 | 7:1 16:3 | 14:1 17:3 | 12:4', 0, .8)], bass=((0, 1.9), (2, 1.9)), crash=False, **k), P(8, [0, 10, 5, 0, 0, 10, 5, 7], V, D['stomp'], [(horns, '12:2 16:1 19:1 | 17:2 14:2 | 12:1 17:1 21:2 | 19:4 | 24:2 19:1 16:1 | 22:2 17:2 | 21:1 17:1 12:2 | 14:4', 0, .85)], UPDOWN, **k),
        P(8, [5, 7, 0, 10, 5, 7, 8, 10], [HOLD], D['big'], [(solo, '21:1 24:2 21:1 | 23:1 26:2 23:1 | 28:1.5 26:.5 24:1 19:1 | 26:4 | 29:1 24:2 29:1 | 31:1 26:2 31:1 | 32:2 27:2 | 29:2 34:2', 1, .5), (crowd, '17:4 | 19:4 | 19:4 | 17:4 | 21:4 | 23:4 | 24:4 | 26:4', 0, .85)], ARCH, **k),
        P(6, [9, 5, 0, 7, 9, 10], (), D['soft'], [(strs, '16:3 12:1 | 21:3 17:1 | 19:2 16:2 | 14:4 | 24:2 21:2 | 22:2 26:2', 1, 1.15)], UPDOWN, [(crowd, .5, 0)], bass=((0, 3.8),), scale=S, maj=(0, 5, 7, 10)), P(8, [0, 0, 3, 5, 0, 0, 3, 10], ['0 - 0m 0 - 0m 3 - 5 - 0m 0m 0 - - -', '0 - 0m 0 - 0m 5 - 3 - 0m 0m 10 - - -'], D['push'], [(stab, 'r:.5 12:.5 12:.5 16:.5 r:2 | r:.5 16:.5 16:.5 19:.5 r:2 | r:.5 15:.5 15:.5 22:.5 r:2 | r:.5 17:.5 21:.5 24:1.5 r:1 | r:.5 24:.5 24:.5 19:.5 r:2 | r:.5 19:.5 24:.5 28:.5 r:2 | r:.5 27:.5 27:.5 22:.5 r:2 | 26:1 22:1 17:2', 0, 1)], scale=S, maj=M),
        P(2, [7, 7], CLIMB, D['roll'][2:], (), ARCH, lift=True, fill=False, **k), P(10, [0, 5, 10, 0, 9, 5, 8, 10, 0, 0], [POWER], D['big'], [(horns, '19:1.5 16:.5 12:1 16:1 | 21:3 17:1 | 22:1.5 21:.5 17:1 14:1 | 19:4 | 21:1.5 24:.5 28:2 | 29:3 24:1 | 27:2 24:2 | 26:2 22:2 | 24:8', 0, .9), (solo, '28:4 | 29:2 33:2 | 34:4 | 31:2 28:2 | 33:4 | 33:2 36:2 | 32:2 36:2 | 34:2 38:2 | 36:8', 1, .42), (crowd, '16:4 | 17:4 | 17:4 | 16:4 | 16:4 | 17:4 | 20:4 | 22:4 | 24:8', 0, .8)], UPDOWN, up=2, scale=S, maj=M), P(4, [0], HITS, D['hit'], up=2, fill=False, crash=False)])
def hunt():
    """The chase is on. Fast, dark strings with the beat split three, three and two."""
    s = Rock(152, 40, 76); s.stand(.03); run, r2 = (0, 12, 7, 0, 12, 7, 0, 12, 0, 12, 7, 0, 12, 7, 15, 14), (12, 11, 12, 7, 12, 11, 12, 15, 12, 11, 12, 7, 8, 7, 5, 3); H = (0, 2, 3, 5, 7, 8, 11); V = ['R - Rm R - Rm R - R - Rm R - Rm R -']
    return suite(s, 0, [P(4, [0], (), D['tribal'], (), run, rv=1.6, crash=False), P(12, [0, 0, 8, 8, 5, 5, 7, 7, 0, 0, 8, 7], V, D['push'], [(horns, '12:4 | 15:1.5 14:1.5 12:1 | 8:4 | 12:1.5 15:1.5 20:1 | 17:4 | 20:1.5 17:1.5 12:1 | 14:4 | 11:1.5 14:1.5 19:1 | 24:4 | 19:1.5 15:1.5 12:1 | 20:2 15:2 | 19:2 23:2', 0, .85)], run),
        P(8, [8, 10, 0, 0, 8, 10, 7, 7], [DRIVE], D['dtime'], [(solo, '27:.5 r:.5 27:.5 r:.5 24:1 20:1 | 29:.5 r:.5 29:.5 r:.5 26:1 22:1 | 31:3 27:1 | 24:4 | 32:.5 r:.5 32:.5 r:.5 27:1 24:1 | 34:.5 r:.5 34:.5 r:.5 29:1 26:1 | 35:3 31:1 | 26:4', 1, .5)], ARCH), P(8, [0, 0, 5, 7], ['0m 0m 0m 0m 0 - 0m 0m 0m 0m 6 - 5 - 3 -', '0m 0m 0m 0m 0 - 0m 0m 0m 0m 3 - 2 - 0 -', '5m 5m 5m 5m 5 - 5m 5m 5m 5m 8 - 7 - 5 -', '7m 7m 7m 7m 7 - 7m 7m 11 - 11 - 7 - 7 -'], D['four'], (), r2, rv=1.1),
        P(12, [8, 8, 3, 3, 5, 5, 0, 0, 8, 10, 7, 7], (), D['soft'], [(strs, '15:4 | 20:3 24:1 | 22:4 | 19:2 15:2 | 20:4 | 24:3 29:1 | 27:4 | 24:4 | 27:2 32:2 | 29:2 26:2 | 31:4 | 35:4', 1, 1.1), (horns, '8:8 | 7:8 | 12:8 | 7:8 | 12:4 | 14:4 | 14:8', 0, .6)], run, bass=((0, 3.8),)), P(4, [0, 0, 7, 7], CLIMB, D['roll'], (), r2, lift=True, fill=False),
        P(16, [0, 8, 5, 7, 0, 3, 8, 7, 5, 5, 0, 0, 8, 10, 7, 7], V, D['big'], [(horns, '12:1 12:.5 14:.5 15:2 | 15:1 15:.5 17:.5 20:2 | 17:1 17:.5 19:.5 20:2 | 19:1 23:3 | 24:1 24:.5 22:.5 19:2 | 22:1 22:.5 20:.5 19:2 | 20:1 20:.5 22:.5 24:2 | 23:4 | 24:3 20:1 | 17:4 | 19:3 24:1 | 27:4 | 27:2 24:2 | 26:2 29:2 | 31:4 | 26:2 23:2', 0, .85), (solo, '24:4 | 24:4 | 29:4 | 26:4 | 31:4 | 31:4 | 32:4 | 31:4 | 32:2 29:2 | 24:1 29:1 32:2 | 31:2 27:2 | 24:1 27:1 31:2 | 32:4 | 34:4 | 35:8', 1, .45, 0)], run, up=1), P(8, [0, 0, 8, 10], ['0m 0m 0 - 0m 0m 0 - 0m 0m 7 - 5 - 3 -', '0m 0m 0 - 0m 0m 0 - 3 - 5 - 7 - 8 -', '8m 8m 8 - 8m 8m 8 - 8m 8m 8 - 7 - 5 -', '10m 10m 10 - 10m 10m 10 - 10 - 8 - 7 - 5 -'], D['dtime'], [(crowd, '19:8 | 20:4 | 22:4 | 24:8 | 24:4 | 26:4', 0, .9)], run, up=1), END(0, 1)])
def lion():
    """A proud, dark walk with an Indian turn to the tune, war drums and dhol under the guitars."""
    S, M = (0, 1, 4, 5, 7, 8, 10), (0, 1, 5, 8); s = Rock(114, 38, 56); s.stand(.035); k = dict(scale=S, maj=M); V = ['0 - - 0m 1 - 0m 0m 4 - - 1 - - 0 -', '0 - - 0m 1 - 0m 0m 5 - 4 - 1 - 0 -']; run = (0, 7, 12, 13, 12, 7, 12, 7, 0, 7, 12, 16, 13, 12, 7, 12)
    war = [{**D['tribal'][i], 'dhol': 'X..x..X.X..x.xx.'} for i in (0, 1)]
    return suite(s, 0, [P(4, [0], (), war, [(horns, 'r:2 12:1 13:1 | 16:4 | r:2 16:1 13:1 | 12:4', 0, .8)], bass=((0, 1.9), (2, 1.9)), crash=False, **k), P(8, [0], V, war, [(horns, '12:1 13:.5 16:.5 17:.5 16:.5 13:1 | 12:3 r:1 | 16:1 17:.5 19:.5 20:.5 19:.5 17:1 | 16:3 r:1 | 19:1 20:.5 22:.5 24:2 | 22:.5 20:.5 19:1 17:.5 16:.5 13:1 | 16:1 13:1 12:1 10:1 | 12:4', 0, .85)], **k),
        P(8, [1, 1, 0, 0, 8, 10, 0, 0], [POWER], D['big'], [(solo, '25:1.5 24:.25 25:.25 29:2 | 25:1 20:1 17:2 | 24:1.5 25:.5 28:2 | 31:4 | 32:1.5 31:.25 29:.25 27:2 | 29:1.5 27:.25 25:.25 22:2 | 24:.5 25:.5 28:1 25:1 24:1 | 24:4', 1, .5), (horns, '13:8 | 16:8 | 15:4 | 17:4 | 16:8', 0, .7)], ARCH, **k), P(4, [0], V[::-1], D['push'], **k),
        P(8, [5, 5, 0, 0, 1, 1, 0, 0], (), D['dhol'], [(crowd, '20:2 17:2 | 12:4 | 16:2 19:2 | 24:4 | 25:2 20:2 | 17:4 | 19:1 17:1 16:1 13:1 | 12:4', 0, 1.1)], None, scale=S, maj=(0, 1, 8), bass=((0, 1.4), (1.5, .9), (3, .9))), P(8, [0, 1, 0, 10, 0, 1, 8, 1], ['R - Rm Rm R - Rm Rm R - - R - - R -'], D['half'], [(stab, '16:.5 16:.5 12:1 19:1 16:1 | 17:.5 17:.5 13:1 20:1 17:1 | 19:.5 19:.5 16:1 24:1 19:1 | 17:1 22:3 | 24:.5 24:.5 19:1 28:1 24:1 | 25:.5 25:.5 20:1 29:1 25:1 | 27:1 24:1 20:2 | 25:4', 0, 1)], run, scale=S, maj=M),
        P(4, [0, 0, 1, 1], CLIMB, D['roll'], (), run, lift=True, fill=False, **k), P(8, [0, 1, 0, 8, 5, 1, 0, 0], ['R - R - Rm Rm R - R - Rm Rm R - F -'], [{**D['big'][i], 'dhol': 'X..x..X.X..x.xx.'} for i in (0, 1)], [(horns, '12:.5 16:.5 19:2 16:1 | 20:.5 17:.5 13:2 17:1 | 19:.5 24:.5 28:2 24:1 | 27:1 24:1 20:2 | 24:.5 20:.5 17:2 20:1 | 25:1 20:1 17:2 | 19:1 20:.5 19:.5 16:2 | 12:4', 0, .9), (solo, '28:4 | 29:4 | 31:4 | 32:4 | 32:4 | 29:2 32:2 | 31:4 | 28:4', 1, .45), (crowd, '12:4 | 13:4 | 16:4 | 15:4 | 17:4 | 17:4 | 16:8', 1, .7)], run, up=2, scale=S, maj=(0, 1, 8)), P(4, [0], HITS, D['hit'], up=2, fill=False, crash=False)])

TRACKS = {'crest': crest, 'standard': standard, 'hunt': hunt, 'lion': lion, 'ready': ready, 'tunnel': tunnel, 'full-throttle': full_throttle, 'gloves-on': gloves_on, 'captains-call': captains_call, 'last-ball': last_ball}
if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); index = []
    for name in sys.argv[2:] or TRACKS:
        x = TRACKS[name](); x = x[:, :min(x.shape[1], int(np.flatnonzero(np.abs(x).max(0) > .012)[-1] + .8 * SR))]; pcm = (np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=8', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', str(out / f'{name}.mp3')], input=pcm, check=True)
        index.append([name, round(x.shape[1] / SR, 1), hashlib.sha256((out / f'{name}.mp3').read_bytes()).hexdigest()[:8]]); print(index[-1], flush=True)
    (out / 'index.json').write_text(json.dumps(index))
