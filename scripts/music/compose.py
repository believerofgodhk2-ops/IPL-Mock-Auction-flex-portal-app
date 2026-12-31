"""The instruments, drums and mixing desk that the music is made with. Every sound is computed. rock.py writes the tracks."""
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
