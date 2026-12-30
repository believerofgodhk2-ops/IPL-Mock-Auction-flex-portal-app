"""Writes the five background tracks. Every note is written here and every sound is computed, so nothing is borrowed.
Run: python3 compose.py OUT_DIR   (needs numpy, scipy and ffmpeg)"""
import sys, json, hashlib, subprocess, pathlib
import numpy as np
from scipy.signal import lfilter, fftconvolve, butter, sosfilt
SR = 44100
rng = np.random.default_rng(20)

# ---------- sounds ----------
def env(n, a, d, s, r):
    """Attack, decay to a sustain level, release. Seconds, and n samples in all."""
    a, d, r = (max(1, int(x * SR)) for x in (a, d, r)); e = np.full(n, float(s)); k = min(a, n); e[:k] = np.linspace(0, 1, k)
    if n > a: m = min(d, n - a); e[a:a + m] = s + (1 - s) * np.exp(-4 * np.arange(m) / d)
    r = min(r, n); e[-r:] *= np.linspace(1, 0, r) ** 1.5
    return e
def harm(f, n, cut, slope=1.0, det=0.0, vib=0.0, odd=False):
    """A band-limited wave: harmonics fade out above `cut`, so it never sounds harsh or folds back."""
    t = np.arange(n) / SR; ph = 2 * np.pi * f * 2 ** (det / 1200) * t + rng.random() * 6.28
    if vib: ph = ph + vib * f / 5.2 * 0.0062 * 2 * np.pi * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.45)
    out = np.zeros(n); k = 1
    while k * f < min(9000, cut * 4) and k < 40:
        out += np.sin(k * ph) * k ** -slope / (1 + (k * f / cut) ** 4); k += 2 if odd else 1
    return out
def pad(f, s, v=1): n = int((s + .5) * SR); return v * .16 * np.stack([sum(harm(f, n, 1100, 1.1, d) for d in ds) * env(n, .5, .3, .85, .5) for ds in ((-9, 5), (-4, 10))])
def strings(f, s, v=1): n = int((s + .3) * SR); return v * .17 * np.stack([sum(harm(f, n, 2300, 1.05, d, .8) for d in ds) * env(n, .13, .3, .8, .3) for ds in ((-7, 4), (-3, 8))])
def brass(f, s, v=1):
    n = int((s + .12) * SR); e = env(n, .035, .22, .62, .12); lo, hi = harm(f, n, 700, 1, -4, .3) + harm(f, n, 700, 1, 5, .3), harm(f, n, 3000, .85, -4, .3) + harm(f, n, 3000, .85, 5, .3)
    x = v * .15 * (lo * e + hi * e ** 3 * .8); return np.stack([x, x])
def bass(f, s, v=1): n = int((s + .05) * SR); x = v * .42 * (np.sin(2 * np.pi * f * np.arange(n) / SR) + .5 * harm(f, n, 420, 1)) * env(n, .006, .16, .55, .05); return np.stack([x, x])
def string(f, s, v=1, bright=.5, hold=.9965):
    """A plucked string: a burst of noise going round and round, a little duller each time."""
    n = int((s + .9) * SR); N = max(2, int(SR / f - .5)); x = np.zeros(n); x[:N] = lfilter([bright], [1, bright - 1], rng.uniform(-1, 1, N)); a = np.zeros(N + 2); a[0] = 1; a[N] = a[N + 1] = -.5 * hold
    y = lfilter([1], a, x); y = np.interp(np.arange(n) * f * (N + .5) / SR, np.arange(n), y) * env(n, .001, .1, 1, .3); y /= np.abs(y).max() + 1e-9; return v * .3 * np.stack([y, np.roll(y, 160)])
def santoor(f, s, v=1): a = string(f, s, v, .9); b = string(f * 1.003, s, v, .9); n = min(a.shape[1], b.shape[1]); return (a[:, :n] + b[::-1, :n]) * .6
def bell(f, s, v=1):
    n = int(2.2 * SR); t = np.arange(n) / SR; x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in ((1, 1, 2.2), (2.01, .5, 3.2), (3.9, .28, 5), (5.43, .14, 9))); x *= np.minimum(1, t / .002); return v * .16 * np.stack([x, np.roll(x, 300)])
def keys(f, s, v=1):
    n = int((s + .5) * SR); t = np.arange(n) / SR; m = np.sin(2 * np.pi * f * t) * 1.1 * np.exp(-t * 3) + .35 * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 22); x = np.sin(2 * np.pi * f * t + m) * np.exp(-t * 1.5) * env(n, .003, .1, 1, .3); w = .22 * np.sin(2 * np.pi * 4.1 * t); return v * .24 * np.stack([x * (1 + w), x * (1 - w)])
def flute(f, s, v=1):
    n = int((s + .14) * SR); t = np.arange(n) / SR; bend = -45 * np.exp(-t * 26); vib = 14 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - .22) / .35, 0, 1); ph = 2 * np.pi * np.cumsum(f * 2 ** ((bend + vib) / 1200)) / SR
    x = np.sin(ph) + .34 * np.sin(2 * ph) + .13 * np.sin(3 * ph) + .04 * np.sin(4 * ph); br = sosfilt(butter(2, [min(f * 1.6, 9000), min(f * 4, 14000)], 'band', fs=SR, output='sos'), rng.normal(size=n)) * .1; return v * .2 * np.stack([(x + br) * env(n, .055, .2, .85, .13)] * 2)
def noise(n, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), rng.normal(size=n))
def hit(sec, parts, nz=None):
    """A drum: tones that fall in pitch, with a burst of filtered noise."""
    n = int(sec * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for f0, f1, k, a, d in parts: x += a * np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * k)) / SR) * np.exp(-t * d)
    if nz: lo, hi, a, d = nz; z = noise(n, lo, hi); x += a * z / np.abs(z).max() * np.exp(-t * d)
    x *= np.minimum(1, (n - np.arange(n)) / 200); return x
KIT = {
    'kick': (hit(.45, [(150, 48, 32, 1, 8)], (800, 5000, .18, 120)), 0), 'dha': (hit(.6, [(118, 72, 16, 1, 6.5), (236, 190, 20, .25, 14)], (300, 2500, .3, 60)), -.15), 'na': (hit(.25, [(430, 392, 30, .7, 24), (980, 940, 10, .3, 34)], (1500, 7000, .35, 70)), .25),
    'tin': (hit(.5, [(520, 512, 10, .7, 9), (1040, 1030, 10, .25, 14)], (2000, 8000, .15, 120)), .3), 'ge': (hit(.55, [(92, 128, 9, 1, 7)], (200, 900, .1, 60)), -.2), 'clap': (hit(.35, [], (900, 5200, .9, 20)) + np.pad(hit(.1, [], (900, 5200, .6, 60)), (int(.012 * SR), int(.35 * SR) - int(.1 * SR) - int(.012 * SR))), .05),
    'snare': (hit(.3, [(230, 185, 30, .6, 22)], (900, 8000, .7, 20)), .05), 'hat': (hit(.09, [], (7000, 15000, .6, 70)), .35), 'open': (hit(.35, [], (6500, 14000, .5, 12)), .35), 'shake': (hit(.12, [], (4500, 11000, .45, 38)), -.4),
    'block': (hit(.2, [(910, 870, 20, .8, 38), (1720, 1700, 10, .35, 55)], (1200, 6000, .2, 160)), -.3), 'gavel': (hit(.5, [(420, 175, 40, 1, 18), (90, 62, 20, .8, 9)], (700, 6000, .6, 80)), 0), 'cymbal': (hit(2.6, [], (3500, 15000, .7, 1.9)), .1), 'tom': (hit(.6, [(170, 88, 12, 1, 6)], (300, 1800, .2, 50)), -.1),
}
# ---------- the desk ----------
class Song:
    def __init__(s, bpm, key, scale, bars, swing=0, beats=4): s.b = 60 / bpm; s.key, s.scale, s.swing, s.beats = key, scale, swing, beats; s.n = int((bars * beats * s.b + 4) * SR); s.end = int(bars * beats * s.b * SR); s.dry, s.wet, s.duck = np.zeros((2, s.n)), np.zeros((2, s.n)), np.ones(s.n); s.memo = {}
    def f(s, deg, oc=0): d = deg - 1; k = len(s.scale); return 440 * 2 ** ((s.key + s.scale[d % k] + 12 * (d // k + oc) - 69) / 12)
    def at(s, bar, beat): e = beat * 2; w = s.swing * s.b if abs(e % 1) < 1e-6 and int(e) % 2 else 0; return int(((bar * s.beats + beat) * s.b + w) * SR)
    def put(s, x, i, pan=0, send=.2, duck=0):
        x = x[:, :max(0, s.n - i)] if x.ndim > 1 else np.stack([x, x])[:, :max(0, s.n - i)]
        g = np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * 1.414; x = x * g; j = i + x.shape[1]; k = s.duck[i:j] ** duck; s.dry[:, i:j] += x * k; s.wet[:, i:j] += x * send * k
    def play(s, inst, bar, beat, deg, beats, v=1, oc=0, pan=0, send=.25, duck=0, hum=.006):
        k = (inst, deg, oc, round(beats, 3)); 
        if k not in s.memo: s.memo[k] = inst(s.f(deg, oc), beats * s.b * .95)
        s.put(s.memo[k] * v * rng.uniform(.93, 1.05), max(0, s.at(bar, beat) + int(rng.normal(0, hum) * SR * .5)), pan, send, duck)
    def chord(s, inst, bar, degs, beats, v=1, oc=0, beat=0, **k): [s.play(inst, bar, beat, d, beats, v, oc, **k) for d in degs]
    def tune(s, inst, bar, notes, v=1, oc=0, **k):
        """notes: (beat, degree, length) from the start of `bar`."""
        for b, d, l in notes: s.play(inst, bar, b, d, l, v, oc, **k)
    def drums(s, bar, pats, v=1):
        """One string per drum, sixteen steps to a bar. A capital is an accent."""
        for name, p in pats.items():
            x, pan = KIT[name]; step = s.beats / len(p)
            for i, c in enumerate(p):
                if c == '.': continue
                g = v * (1 if c.isupper() else .62) * rng.uniform(.9, 1.06); at = s.at(bar, i * step) + int(abs(rng.normal(0, .0025)) * SR); s.put(x * g, at, pan, .1)
                if name in ('kick', 'dha') and c.isupper(): m = int(.24 * SR); s.duck[at:at + m] = np.minimum(s.duck[at:at + m], np.linspace(.42, 1, m)[:len(s.duck[at:at + m])])
    def done(s, room=2.0, level=-19.0):
        n = int(room * SR); t = np.arange(n) / SR; ir = rng.normal(size=(2, n)) * np.exp(-t * 6.2 / room); ir = sosfilt(butter(1, [220, 5200], 'band', fs=SR, output='sos'), ir); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
        x = s.dry + np.stack([fftconvolve(s.wet[c], ir[c])[:s.n] for c in (0, 1)]) * .9
        # Tilt the tone up, so the tune is clear on a phone's small speaker and the low end does not boom on a big one.
        fr = np.fft.rfftfreq(x.shape[1], 1 / SR); lift = 10 ** (np.interp(np.log2(np.maximum(fr, 20)), np.log2([20, 120, 260, 700, 1600, 3200, 7000, 20000]), [-2, -1.5, -3.5, .5, 4.5, 8, 9.5, 9]) / 20); x = np.fft.irfft(np.fft.rfft(x) * lift, x.shape[1])
        x = sosfilt(butter(2, 32, 'high', fs=SR, output='sos'), x); x *= .16 / np.sqrt((x ** 2).mean()); x = np.tanh(x * 1.15) / 1.15
        e = s.end + int(1.6 * SR); x = x[:, :e]; f = int(3.2 * SR); x[:, -f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 1.4; x[:, :400] *= np.linspace(0, 1, 400); return x

MINOR, MAJOR, KAFI, BHUPALI, YAMAN = [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 2, 4, 7, 9], [0, 2, 4, 6, 7, 9, 11]
tri = lambda r: (r, r + 2, r + 4)

def floodlights():
    """The stadium anthem: walking out under the lights."""
    s = Song(126, 50, MINOR, 64); prog = [1, 6, 3, 7, 1, 6, 4, 5]
    hook = [(0, 5, .75), (.75, 5, .25), (1, 8, 1.5), (2.5, 7, .5), (3, 6, .5), (3.5, 5, .5), (4, 6, 1.5), (5.5, 5, .5), (6, 3, 2), (8, 5, .75), (8.75, 5, .25), (9, 10, 1.5), (10.5, 9, .5), (11, 8, .5), (11.5, 7, .5), (12, 7, 1.5), (13.5, 9, .5), (14, 7, 2)]
    rise = [(0, 8, 1.5), (1.5, 7, .5), (2, 8, 1), (3, 10, 1), (4, 6, 1.5), (5.5, 7, .5), (6, 8, 2), (8, 11, 1.5), (9.5, 10, .5), (10, 8, 1), (11, 6, 1), (12, 7, 1), (13, 9, 1), (14, 12, 2)]
    for b in range(64):
        sec, r = b // 8, prog[b % 8]; full = sec in (2, 3, 5, 6)
        s.chord(pad, b, tri(r), 4, .9 if sec in (0, 4, 7) else .6, 0, duck=1)
        if sec not in (0,): [s.play(bass, b, i / 2, r, .5, .95 if i % 2 else .7, -1 if r < 5 else -2, duck=.8, send=.02) for i in range(8)]
        if sec in (1, 2, 3, 5, 6): [s.play(string, b, i / 4, (r, r + 2, r + 4, r + 7, r + 4, r + 2, r + 4, r + 2)[i % 8], .25, .34 + .1 * (i % 4 == 0), 1, pan=.5 * (-1) ** i, send=.3) for i in range(16)]
        if full: s.chord(strings, b, tri(r), 4, .55, 1, duck=.6)
        if full or sec == 1: s.drums(b, dict(kick='X...X...X...X...', clap='....X.......X...', hat='..x...x...x...x.', shake='x.xxx.xxx.xxx.xx') if full else dict(kick='X.......X.......', shake='x.xxx.xxx.xxx.xx'), .8)
        if sec in (3, 6): s.drums(b, dict(dha='X..x..X...X.x...', na='..x..x..x..x.xx.'), .5)
        if sec == 4: s.drums(b, dict(tom='X.....x.X.......' if b % 2 == 0 else 'X.....x.X.x.x.xx'), .55)
        if b % 8 == 7 and sec < 7: s.drums(b, dict(snare='........x.x.xxXX', tom='X...X...X.X.X.X.'), .5)
        if b % 8 == 0 and sec in (2, 3, 5, 6): s.drums(b, dict(cymbal='X...'), .32)
    for b in (16, 20, 24, 28, 40, 44): s.tune(brass, b, hook, .62, 0, send=.4)
    for b in (24, 28, 48, 52): s.tune(strings, b, rise, .7, 1, send=.4)
    for b in (32, 36): s.tune(flute, b, hook, .9, 1, send=.6)
    for b in (48, 52): s.tune(brass, b, hook, .5, 0, send=.4)
    for b in (0, 4, 56, 60): s.tune(bell, b, [(0, 8, 1), (3, 7, 1), (6, 10, 1), (8, 8, 1), (11, 5, 1), (14, 9, 1)], .7, 1, send=.7)
    return s.done(2.4)

def paddles_up():
    """The auction floor before the first lot: ticking, watching, nobody showing their hand."""
    s = Song(104, 52, KAFI, 52, swing=.03); prog = [1, 1, 4, 1, 1, 7, 4, 5]
    riff = [(0, 1, .5), (.75, 3, .25), (1, 4, .5), (1.75, 5, .25), (2.5, 4, .5), (3, 3, .5), (3.5, 1, .5)]; alt = [(0, 5, .5), (.75, 7, .25), (1, 8, .75), (2, 7, .5), (2.5, 5, .5), (3, 4, .5), (3.5, 3, .5)]
    line = [(0, 8, 1.5), (1.5, 7, .5), (2, 5, 2), (4.5, 5, .5), (5, 7, .5), (5.5, 8, .5), (6, 9, 2), (8, 11, 1), (9, 10, .5), (9.5, 9, .5), (10, 8, 2), (12.5, 7, .5), (13, 5, .5), (13.5, 4, .5), (14, 5, 2)]
    for b in range(52):
        sec, r = b // 4, prog[b % 8]; s.drums(b, dict(block='X...x...x...x...', shake='..x...x...x...x.'), .4)
        s.chord(pad, b, tri(r), 4, .55, 0, duck=.5)
        if sec >= 1: s.tune(bass, b, [(0, r, .75), (1.5, r, .5), (2.5, r + 2, .5), (3, r + 4, .5), (3.5, r + 2, .5)], .9, -1, send=.02, duck=.5)
        if sec >= 1 and sec != 7: s.tune(santoor, b, riff if b % 4 != 3 else alt, .75, 1, pan=-.25, send=.35)
        if sec >= 2 and sec != 7: s.drums(b, dict(ge='X.....x...X.....', tin='..x.x..xx..x.xx.', na='....X.......X...'), .55)
        if sec in (3, 4, 5, 6, 9, 10, 11): s.drums(b, dict(kick='X.....x.X.......', snare='....X.......X..x', hat='x.x.x.x.x.x.x.xx'), .62)
        if sec in (4, 5, 8, 9, 10, 11): s.chord(keys, b, (r, r + 2, r + 6), .5, .5, 1, beat=1.5, send=.3); s.chord(keys, b, (r, r + 2, r + 6), .5, .42, 1, beat=3.5, send=.3)
        if b % 8 == 7: s.drums(b, dict(gavel='............X...'), .55)
    for b in (16, 20, 36, 40): s.tune(flute, b, line, .95, 0, send=.55)
    for b in (28, 44): s.tune(strings, b, line, .6, 0, send=.4)
    s.drums(51, dict(gavel='........X...X...'), .7); return s.done(1.8)

def night_match():
    """Late evening, home page open, no hurry."""
    s = Song(84, 55, BHUPALI, 42, swing=.07); prog = [(1, 3, 4), (5, 7, 8), (4, 6, 8), (3, 5, 7)]; roots = [1, 5, 4, 2]
    a = [(0, 5, 1), (1.5, 6, .5), (2, 8, 1.5), (4, 7, 1), (5, 6, .5), (5.5, 5, 1.5), (8, 4, 1), (9, 5, .5), (9.5, 6, 1.5), (12, 5, 1), (13, 3, .5), (13.5, 2, 2)]; c = [(0, 8, 1.5), (1.5, 9, .5), (2, 10, 2), (5, 9, .5), (5.5, 8, .5), (6, 6, 2), (8, 7, 1), (9, 8, 1), (10, 6, 2), (12.5, 5, .5), (13, 6, .5), (13.5, 5, 2)]
    for b in range(42):
        sec, i = b // 4, b % 4
        s.chord(keys, b, prog[i], 2.5, .62, 0, send=.4); s.chord(keys, b, prog[i], 1, .36, 0, beat=2.75, send=.4); s.chord(pad, b, prog[i], 4, .4, 0, duck=.4)
        if sec >= 1: s.tune(bass, b, [(0, roots[i], 1.5), (2.5, roots[i], .75), (3.5, roots[i] + 1, .5)], .85, -1, send=.02)
        if 1 <= sec < 10: s.drums(b, dict(kick='X......x..X.....', snare='....x.......x...', hat='x.x.x.x.x.x.x.x.', shake='..x...x...x...x.'), .5)
        if sec in (3, 4, 6, 7, 8): s.drums(b, dict(tin='x..x..x...x.x...', ge='X.......x.......'), .4)
        s.tune(santoor, b, [(.5, prog[i][2] + 5, .5), (1.75, prog[i][1] + 5, .5), (3, prog[i][0] + 5, .5)], .4, 0, pan=.45, send=.6)
    for b in (4, 12, 24, 32): s.tune(flute, b, a, 1, 0, send=.6)
    for b in (8, 16, 28): s.tune(flute, b, c, .95, 0, send=.6)
    for b in (20, 36): s.tune(santoor, b, a, .85, 1, send=.5)
    return s.done(2.2)

def twenty_seasons():
    """The anniversary: bright, proud, a little bit of a parade."""
    s = Song(120, 55, MAJOR, 60); prog = [1, 5, 6, 4, 1, 3, 4, 5]
    top = [(0, 3, 1), (1, 5, 1), (2, 8, 1.5), (3.5, 7, .5), (4, 7, 1), (5, 5, 1), (6, 9, 2), (8, 8, 1), (9, 10, 1), (10, 8, 1.5), (11.5, 6, .5), (12, 6, 1), (13, 8, 1), (14, 7, 2)]; end = [(0, 5, 1), (1, 8, 1), (2, 10, 1.5), (3.5, 9, .5), (4, 7, 1), (5, 9, 1), (6, 10, 2), (8, 11, 1), (9, 10, .5), (9.5, 9, .5), (10, 8, 2), (12, 9, 1), (13, 8, .5), (13.5, 7, .5), (14, 8, 2)]
    for b in range(60):
        sec, r = b // 4, prog[b % 8]; big = sec in (4, 5, 6, 7, 10, 11, 12, 13)
        s.chord(pad, b, tri(r), 4, .6, 0, duck=.8)
        if sec >= 1: [s.play(bell, b, i / 2, (r, r + 4, r + 7, r + 4, r + 9, r + 7, r + 4, r + 2)[i], .5, .42, 1, pan=.4 * (-1) ** i, send=.5) for i in range(8)]
        if sec >= 2: s.tune(bass, b, [(0, r, 1), (1, r, .5), (1.5, r + 4, .5), (2, r, 1), (3, r + 4, .5), (3.5, r + 2, .5)], .9, -1, send=.02, duck=.7)
        if sec in (2, 3, 8, 9): s.drums(b, dict(dha='X..x..x.X..x..x.', na='..x..x....x..xx.', shake='x.x.x.x.x.x.x.x.'), .52)
        if big: s.drums(b, dict(kick='X...X...X...X...', clap='....X.......X...', open='..x...x...x...x.', dha='X..x..x.X..x..x.', na='..x..x....x..xx.'), .62); s.chord(strings, b, tri(r), 4, .5, 1, duck=.6)
        if b % 8 == 0 and big: s.drums(b, dict(cymbal='X...'), .34)
        if b % 8 == 7: s.drums(b, dict(snare='x...x...x.x.xxXX'), .45)
    for b in (8, 32): s.tune(keys, b, top, .8, 1, send=.4); s.tune(keys, b + 4, end, .8, 1, send=.4)
    for b in (16, 24, 40, 48): s.tune(brass, b, top, .58, 0, send=.4); s.tune(brass, b + 4, end, .58, 0, send=.4)
    for b in (24, 48): s.tune(strings, b, top, .55, 1, send=.4); s.tune(strings, b + 4, end, .55, 1, send=.4)
    for b in (0, 56): s.tune(bell, b, top, .8, 1, send=.7)
    return s.done(2.4)

def dugout():
    """Drums from the stands, in a rolling six."""
    s = Song(150, 57, KAFI, 100, beats=3); prog = [1, 1, 7, 1, 4, 4, 5, 1]
    a = [(0, 5, 1.5), (1.5, 4, .5), (2, 5, 1), (3, 7, 2), (5, 5, 1), (6, 4, 1.5), (7.5, 3, .5), (8, 4, 1), (9, 5, 3), (12, 8, 1.5), (13.5, 7, .5), (14, 5, 1), (15, 4, 2), (17, 3, 1), (18, 2, 1.5), (19.5, 3, .5), (20, 2, 1), (21, 1, 3)]; c = [(0, 8, 2), (2, 9, 1), (3, 10, 2), (5, 9, 1), (6, 9, 1.5), (7.5, 8, .5), (8, 7, 1), (9, 8, 3), (12, 11, 2), (14, 10, 1), (15, 9, 2), (17, 8, 1), (18, 7, 1), (19, 5, 1), (20, 7, 1), (21, 8, 3)]
    for b in range(100):
        sec, r = b // 8, prog[b % 8]
        if sec >= 1: s.chord(pad, b, (r, r + 4, r + 7), 3, .5, 0, duck=.5)
        s.drums(b, dict(dha='X..x..' if b % 2 == 0 else 'X..xx.', na='..x.xx' if b % 2 == 0 else '.xx.X.'), .62)
        if sec >= 2 and sec != 7: s.drums(b, dict(shake='x.xx.x', kick='X.....' if b % 2 == 0 else '...x..'), .5); s.tune(bass, b, [(0, r, 1), (1.5, r + 4, .5), (2, r + 2, 1)], .9, -1, send=.02, duck=.5)
        if sec in (4, 5, 9, 10, 11): s.drums(b, dict(clap='......' if b % 2 == 0 else 'X.....', hat='x.x.x.', tin='x..x.x'), .55); s.chord(keys, b, (r, r + 2, r + 4), .75, .42, 0, beat=1.5, send=.3)
        if sec in (1, 3, 6, 8, 12): [s.play(string, b, i / 2, (r, r + 4, r + 7, r + 4, r + 2, r + 4)[i], .5, .5, 0, pan=.35 * (-1) ** i, send=.35) for i in range(6)]
        if b % 16 == 15: s.drums(b, dict(tom='XxXxXX', snare='..x.xx'), .55)
    for b in (16, 32, 64, 80): s.tune(santoor, b, a, .95, 1, send=.45)
    for b in (24, 40, 72, 88): s.tune(flute, b, c, 1, 0, send=.55)
    for b in (40, 88): s.tune(strings, b, c, .5, 0, send=.4)
    s.tune(flute, 56, a, 1, 0, send=.6); return s.done(1.9)

if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); index = []
    for name, make in (('floodlights', floodlights), ('paddles-up', paddles_up), ('night-match', night_match), ('twenty-seasons', twenty_seasons), ('dugout', dugout)):
        x = make(); pcm = (np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-18:TP=-2:LRA=9', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '80k', '-map_metadata', '-1', str(out / f'{name}.mp3')], input=pcm, check=True)
        index.append([name, round(x.shape[1] / SR, 1), hashlib.sha256((out / f'{name}.mp3').read_bytes()).hexdigest()[:8]]); print(index[-1], round((out / f'{name}.mp3').stat().st_size / 1e6, 2), 'MB', flush=True)
    (out / 'index.json').write_text(json.dumps(index))
