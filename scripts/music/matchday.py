"""Match-day sounds on top of compose.py: horns, the stands, war drums, dhol, and a desk that keeps it all loud and clear. Used by rock.py."""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
from compose import SR, KIT, MINOR, MAJOR, Song, env, harm, noise, hit, tri, bell
rng = np.random.default_rng(2027)
def filt(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def drive(x, g): return resample_poly(np.tanh(resample_poly(x, 2, 1) * g), 1, 2)

# ---------- instruments ----------
def cab(x, top): y = filt(x, 85, top); return y + .55 * filt(x, 1500, min(top, 3400), 1)
def amp(f, s, v, notes, cut, decay, top, gain, tail, vib=0):
    """An electric guitar through a loud amplifier, played twice, once for each side."""
    n = int((s + tail) * SR); t = np.arange(n) / SR; out = []
    for d in (-6, 7): x = sum(harm(f * r, n, cut, .8, d + rng.uniform(-3, 3), vib) for r in notes); out.append(cab(drive(x * np.exp(-t * decay), gain), top) * env(n, .003, .1, 1, tail))
    return v * .2 * np.stack(out)
def power(f, s, v=1): return amp(f, s, v, (1, 1.4983, 2), 1300, .7, 5200, 2.6, .12)
def chug(f, s, v=1): return 1.1 * amp(f, min(s, .16), v, (1, 1.4983), 620, 13, 3000, 2.2, .05)
def lead(f, s, v=1): return .85 * amp(f, s, v, (1,), 2200, .5, 5600, 4, .14, 1)
def section(f, s, v, cut, attack, decay, sus, tail, dets, slope=.95, vib=.4):
    n = int((s + tail) * SR); e = env(n, attack, decay, sus, tail); t = np.arange(n) / SR; out = []
    for ds in dets: lo = sum(harm(f, n, cut * .35, slope, d, vib) for d in ds); hi = sum(harm(f, n, cut, slope, d, vib) for d in ds); out.append(lo * e + hi * e ** 2.5)
    return v * np.stack(out)
def horns(f, s, v=1): return .115 * section(f, s, v, 3400, .03, .3, .72, .16, ((-8, 3, 9), (-4, 5, 12))) + .05 * section(f / 2, s, v, 2200, .03, .3, .72, .16, ((-6, 5), (-3, 8)))
def stab(f, s, v=1): return .15 * section(f, min(s, .3), v, 4200, .012, .16, .35, .1, ((-9, 2, 8), (-5, 4, 11)), .85, 0)
def stacc(f, s, v=1): return .14 * section(f, min(s, .13), v, 3600, .008, .1, .25, .09, ((-10, -2, 6), (-6, 3, 11)), .85, 0)
def strs(f, s, v=1): return .1 * section(f, s, v, 3300, .09, .3, .85, .25, ((-11, -3, 6), (-6, 4, 12)), 1, .8)
def saw(f, s, v=1): return .085 * section(f, s, v, 5200, .006, .3, .75, .1, ((-19, -8, 1, 12), (-12, -2, 9, 20)), .85, 0)
def low(f, s, v=1): n = int((s + .04) * SR); x = (np.sin(2 * np.pi * f * np.arange(n) / SR) + .7 * harm(f, n, 520, .9)) * env(n, .005, .2, .7, .04); x = drive(x, 1.3); return v * .3 * np.stack([x, x])
def boom(f, s, v=1): n = int((s + .1) * SR); t = np.arange(n) / SR; x = drive(np.sin(2 * np.pi * np.cumsum(f * (1 + 1.6 * np.exp(-t * 45))) / SR) * np.exp(-t * 1.3), 2.4) * env(n, .003, .1, 1, .1); return v * .36 * np.stack([x, x])
def crowd(f, s, v=1):
    """A stand full of people singing 'oh'."""
    n = int((s + .35) * SR); t = np.arange(n) / SR; out = []
    for _ in (0, 1):
        x = np.zeros(n)
        for j in range(9):
            g = f * 2 ** (rng.normal(0, 11) / 1200) * (1 if j % 3 else .5); ph = 2 * np.pi * np.cumsum(g * (1 - .05 * np.exp(-t * 14)) * (1 + .006 * np.sin(2 * np.pi * rng.uniform(4.4, 6) * t + rng.random() * 6) * np.minimum(1, t / .4))) / SR + rng.random() * 6; k = np.arange(1, int(min(34, 3600 / g)) + 1); h = k * g
            a = k ** -.7 * (np.exp(-((h - 470) / 150) ** 2) + .75 * np.exp(-((h - 850) / 170) ** 2) + .16 * np.exp(-((h - 2650) / 350) ** 2) + .03)
            x += sum(a[i] * np.sin(k[i] * ph) for i in range(len(k)))
        out.append((x + .25 * filt(rng.normal(size=n), 400, 1100)) * env(n, .07, .3, .85, .35))
    return v * .055 * np.stack(out)
def shout():
    """'Hey!' from the stands."""
    n = int(.5 * SR); t = np.arange(n) / SR; out = np.zeros((2, n))
    for j in range(26):
        g = rng.uniform(125, 300); ph = 2 * np.pi * np.cumsum(g * (1 + .25 * np.exp(-t * 9) - .5 * t)) / SR; k = np.arange(1, int(3600 / g) + 1); h = k * g; a = k ** -.45 * (np.exp(-((h - 560) / 150) ** 2) + .6 * np.exp(-((h - 1850) / 260) ** 2) + .3 * np.exp(-((h - 2600) / 300) ** 2) + .02)
        x = (sum(a[i] * np.sin(k[i] * ph) for i in range(len(k))) + .5 * filt(rng.normal(size=n), 700, 3000)) * np.minimum(1, t / .025) * np.exp(-np.maximum(0, t - .13) * 13); i = int(rng.uniform(0, .035) * SR); p = rng.uniform(.15, .85); out[0, i:] += x[:n - i] * p; out[1, i:] += x[:n - i] * (1 - p)
    return out / np.abs(out).max()
def many(x, k, spread): n = len(x) + int(spread * SR); y = np.zeros(n); [y.__setitem__(slice(i, i + len(x)), y[i:i + len(x)] + x * rng.uniform(.5, 1)) for i in (int(rng.uniform(0, spread) * SR) for _ in range(k))]; return y / np.abs(y).max()
#            sound, pan, echo
DRUM = {
    'stomp': (many(hit(.5, [(105, 46, 26, 1, 8), (180, 90, 30, .4, 20)], (150, 1400, .5, 28)), 7, .03), 0, .45), 'claps': (many(hit(.25, [], (900, 6500, .9, 30)), 12, .032), 0, .5), 'kick': (np.tanh(1.8 * hit(.42, [(190, 50, 38, 1, 8.5)], (1500, 7000, .3, 150))), 0, .03),
    'snare': (np.tanh(1.7 * hit(.42, [(255, 190, 30, .75, 17)], (1100, 9500, .85, 13))), .03, .38), 'crack': (np.tanh(1.6 * hit(.3, [(330, 240, 40, .5, 26)], (1800, 11000, .9, 19))), 0, .3), 'hat': (hit(.07, [], (7500, 15000, .6, 85)), .3, .04), 'open': (hit(.32, [], (6500, 14500, .5, 13)), .3, .08),
    'taiko': (np.tanh(1.5 * hit(1.1, [(98, 54, 14, 1, 4.2), (160, 118, 18, .4, 9)], (180, 1600, .4, 34))), -.15, .55), 'rim': (hit(.16, [(720, 640, 30, .6, 40)], (1800, 7000, .5, 90)), .3, .4), 'tom': (np.tanh(1.4 * hit(.6, [(210, 92, 13, 1, 6)], (300, 2600, .3, 45))), -.2, .35),
    'dhol': (np.tanh(1.8 * hit(.5, [(150, 78, 20, 1, 8), (300, 170, 30, .3, 20)], (250, 2200, .4, 45))), -.12, .22), 'stick': (hit(.16, [(560, 500, 30, .55, 34), (1220, 1150, 20, .3, 48)], (1800, 9000, .6, 70)), .22, .22), 'crash': (hit(2.8, [], (3000, 14500, .7, 1.7)), .12, .2), 'shake': (KIT['shake'][0], -.4, .05), 'hey': (shout(), 0, .4), 'gavel': (KIT['gavel'][0], 0, .5),
}
# How loud each drum sits against the tune.
MIX = dict(taiko=.62, dhol=.74, stomp=.85, kick=.85, tom=.66, gavel=.8, hat=2.3, open=2.1, shake=2, stick=1.2, crack=1.2, claps=1.15, rim=1.5)
class Match(Song):
    def tune(s, inst, bar, notes, v=1, oc=0, **k): super().tune(inst, bar, notes, v * 1.5, oc, **k)
    def drums(s, bar, pats, v=1):
        for name, p in pats.items():
            x, pan, send = DRUM[name]; step = s.beats / len(p)
            for i, c in enumerate(p):
                if c == '.': continue
                g = v * MIX.get(name, 1) * (1 if c.isupper() else .55) * rng.uniform(.92, 1.05); at = s.at(bar, i * step) + int(abs(rng.normal(0, .002)) * SR); s.put(x * g, at, pan, send)
                if name in ('kick', 'stomp', 'taiko', 'dhol') and c.isupper(): m = int(.2 * SR); s.duck[at:at + m] = np.minimum(s.duck[at:at + m], np.linspace(.4, 1, m)[:len(s.duck[at:at + m])])
    def lift(s, bar, bars=1, v=.5):
        """Air rushing up into the bar after, which then lands."""
        i, j = s.at(bar, 0), s.at(bar + bars, 0); n = j - i; u = np.arange(n) / n; x = sum(filt(rng.normal(size=n), lo, lo * 2.2) * np.exp(-((u - c) / .3) ** 2) for lo, c in ((500, .1), (1100, .4), (2300, .7), (4600, 1))); x = x / np.abs(x).max() + .22 * np.sin(2 * np.pi * np.cumsum(180 * 5 ** u) / SR)
        s.put(x * u ** 2.2 * v, i, 0, .3); s.drums(bar + bars, dict(crash='X...', taiko='X...'), .6)
    def stand(s, v=.05):
        """The ground, always a little alive behind the music."""
        n = s.n; t = np.arange(n) / SR; m = .7 + .3 * np.sin(2 * np.pi * t / 11) * np.sin(2 * np.pi * t / 4.3 + 1); [s.dry[c].__iadd__(filt(rng.normal(size=n), 350, 2300, 1) * m * v * .5) for c in (0, 1)]
    def done(s, room=1.7):
        n = int(room * SR); t = np.arange(n) / SR; ir = filt(rng.normal(size=(2, n)) * np.exp(-t * 6.2 / room), 200, 6500, 1); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True)); x = s.dry + np.stack([fftconvolve(s.wet[c], ir[c])[:s.n] for c in (0, 1)]) * .8
        fr = np.fft.rfftfreq(x.shape[1], 1 / SR); eq = 10 ** (np.interp(np.log2(np.maximum(fr, 20)), np.log2([20, 60, 130, 300, 800, 2200, 5000, 9000, 20000]), [-7, -2, -1.5, -2, 1, 4.5, 5.5, 5, 1]) / 20); x = np.fft.irfft(np.fft.rfft(x) * eq, x.shape[1]); x = sosfilt(butter(2, 34, 'high', fs=SR, output='sos'), x)
        # Evens out loud and soft parts, so it holds its energy at a low volume.
        p = np.sqrt(np.maximum(1e-9, fftconvolve((x ** 2).mean(0), np.ones(4410) / 4410, 'same'))); r = np.sqrt((x ** 2).mean()); x *= np.minimum(1.5, (r / np.maximum(p, r * .3)) ** .4); x *= .2 / np.sqrt((x ** 2).mean()); x = np.tanh(x * 1.25) / 1.25
        e = s.end + int(1.5 * SR); x = x[:, :e]; f = int(2.8 * SR); x[:, -f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 1.4; x[:, :200] *= np.linspace(0, 1, 200); return x
