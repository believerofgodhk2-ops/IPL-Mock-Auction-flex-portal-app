"""Records the commentary clips with Kokoro (Apache 2.0), an open text-to-speech model that runs offline.
Usage: pip install kokoro-onnx soundfile praat-parselmouth; record.py clips.json MODEL.onnx VOICES.bin WORKDIR OUTDIR
Finished clips are kept in WORKDIR, so an interrupted run carries on where it stopped."""
import sys, os, re, json, hashlib, subprocess
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
import parselmouth
from parselmouth.praat import call
src, model, voices, work, out = sys.argv[1:6]
VOICE, LANG, RATE = 'af_heart', 'en-us', 24000
os.makedirs(work, exist_ok=True); os.makedirs(out, exist_ok=True)
data = json.load(open(src)); clips, sets = data['clips'], data['sets']
say = dict(l.split(None, 1) for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pronounce.txt'), encoding='utf8').read().strip().split('\n'))
k = Kokoro(model, voices)
# Delivery by kind of clip: speed, median pitch in Hz, pitch swing in semitones (5th to 95th percentile), loudness.
# The shape follows reference recordings of a live auctioneer: calls swing widely, coaxing is even, and level and pitch climb
# towards the hammer. The voice itself is the model's own; nothing of the reference speaker's voice is used.
STYLE = {'i': (1.12, 224, 9.5, .8), 'n': (.95, 236, 11, .85), 'c': (1.04, 230, 11.5, .82), 'h': (1.08, 262, 13.5, .92), 'k': (1.32, 244, 10, .88), 'at': (1.24, 238, 9, .86), 'to': (1.24, 236, 11, .84), 'wi': (1.22, 236, 11, .84),
  'nk': (1.18, 236, 11.5, .85), 'ty': (1.16, 240, 11.5, .84), 'bk': (1.1, 246, 11, .8), 'ah': (1.16, 246, 9.5, .8), 'st': (1.04, 236, 10, .8), 'hl': (.94, 220, 9, .76), 'hw': (1.02, 238, 10, .82), 'out': (1.1, 224, 10, .78),
  'fa': (.98, 264, 13, .95), 'fb': (1.0, 262, 13, .95), 'cg': (1.08, 252, 11.5, .88), 'ht': (1.08, 256, 12.5, .92), 'op': (1.14, 244, 11.5, .87),
  'th': (.98, 226, 9, .74), 'tk': (1.06, 236, 10, .76), 'bi': (1.18, 252, 12, .9), 'ps': (1.12, 256, 12.5, .9), 'en': (1.18, 248, 12, .88), 'ln': (1.2, 258, 12.5, .91), 'lb': (1.2, 258, 12.5, .91), 'gd': (1.08, 232, 10, .8),
  'va': (1.18, 246, 11, .87), 'vb': (1.18, 252, 12, .88), 'su': (1.3, 244, 11, .76), 'ld': (1.42, 242, 10.5, .78), 'cr': (1.06, 230, 10, .82), 'lk': (1.06, 230, 10, .82)}
KINDS = {'late': (1.14, 266, 13.5, .93), 'base': (1.08, 230, 10, .82), 'who': (1.12, 240, 10, .8), 'any': (1.1, 244, 10, .78), 'first': (1.1, 240, 10, .78), 'more': (1.12, 246, 11, .8), 'once': (.86, 236, 9, .72), 'twice': (.82, 246, 10, .78), 'last': (.86, 256, 10.5, .82),
  'sold': (.9, 270, 13.5, 1), 'unsold': (.94, 214, 9, .8), 'whop': (.94, 262, 13, .95), 'fin': (1.0, 238, 10, .84), 'just': (1.02, 230, 9, .8), 'war': (1.16, 264, 13, .93), 'many': (1.16, 258, 12.5, .91), 'now': (1.12, 252, 11.5, .8), 'none': (1.12, 236, 10, .76), 'past': (1.06, 266, 13.5, .95), 'on': (1.1, 240, 10, .8), 'accel': (1.08, 250, 12, .86), 'prep': (1.08, 226, 9, .8), 'end': (1.0, 240, 11.5, .88),
  'wa': (1.12, 252, 12, .9), 'wb': (1.1, 250, 12, .9), 'wc': (1.12, 238, 10.5, .84), 'wd': (1.1, 234, 10.5, .82), 'we': (1.12, 256, 12.5, .93),
  'sf': (1.1, 240, 10.5, .82), 'sl': (1.08, 234, 10, .8), 'so': (1.1, 236, 10, .8), 'sz': (1.06, 252, 12, .88), 'zfull': (1.02, 250, 12, .9), 'zshort': (.96, 222, 9, .78), 'zopen': (1.0, 232, 10, .82)}
TAKES = {'once1': (.95, 1.05, 1.15), 'once2': (1, .98, 1.1), 'twice1': (1.08, 1.05, 1.15), 'twice2': (1.03, .98, 1.05), 'any4': (1.05, 1.03, 1), 'sold1': (.82, 1.03, 1.05)}
# The pitches above set how each kind of line sits against the others. NATURAL brings them all down together to the voice's own
# register, so she sounds like herself and the emotion is unchanged. 1 would be about two semitones higher.
NATURAL = 0.89
# One short word spoken slowly picks up a stray sound before it, so these are spoken at full pace and lengthened afterwards.
HELD = {'sold1': (1.0, 1.42), 'unsold0': (1.0, 1.22), 'n.Satyanarayana Raju': (1.08, 1.08)}
SPECIAL = {'sold1': 'sˈoʊld!', 'unsold0': 'ˌʌnsˈoʊld!', 'sold0': 'ænd ðə plˈeɪɚ ɪz… sˈoːʊːld!', 'sold2': 'ænd… sˈoːʊːld!', 'sold3': 'ðə hˈæmɚ kˌʌmz dˈaʊn… sˈoːʊːld!'}  # held, as on the fall of the hammer
INTRO = (3.1, 4.4)  # seconds: the engine opens bidding at 4.8
words = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
def number(m):
    if m[0] == '2027': return 'twenty twenty-seven'
    n = int(m[0]); return words[n] if n < 20 else 'twenty thirty forty fifty sixty seventy eighty ninety'.split()[n // 10 - 2] + ('-' + words[n % 10] if n % 10 else '')
def phonemes(text):
    text = re.sub(r'\d+', number, text.replace('20th', 'twentieth').replace('SOLD', 'sold')); parts = []; run = ''
    for tok in re.findall(r"[\w'’-]+|[^\w\s]|\s+", text):
        if tok in say:
            if run.strip(): parts.append(k.tokenizer.phonemize(run.strip(), lang=LANG))
            parts.append(say[tok].strip()); run = ''
        elif not tok.strip(): run += tok
        elif re.match(r'[.,!?…]', tok):
            if run.strip(): parts.append(k.tokenizer.phonemize(run.strip(), lang=LANG)); run = ''
            if parts: parts[-1] = parts[-1].rstrip('.,!?… ') + tok
        else: run += tok
    if run.strip(): parts.append(k.tokenizer.phonemize(run.strip(), lang=LANG))
    return ' '.join(p.strip() for p in parts)
def style(i):
    base = STYLE[re.sub(r'\d+$', '', i.split('.')[0])] if '.' in i else KINDS[re.sub(r'\d+|u$', '', i) if i != 'lastu' else 'last']
    a, b, c = TAKES.get(i, (1, 1, 1)); return (round(base[0] * a, 3), round(base[1] * b * NATURAL), round(base[2] * c, 1), base[3])
def act(a, hz, swing):
    """Moves the melody to the wanted level and widens its rises and falls, leaving the voice's own colour alone."""
    snd = parselmouth.Sound(a.astype('f8'), RATE); m = call(snd, 'To Manipulation', .01, 100, 520); t = call(m, 'Extract pitch tier'); n = call(t, 'Get number of points')
    if n < 6: return a
    f = np.array([call(t, 'Get value at index', x + 1) for x in range(n)]); at = [call(t, 'Get time from index', x + 1) for x in range(n)]; mid = np.median(f); st = 12 * np.log2(f / mid); wide = np.percentile(st, 95) - np.percentile(st, 5)
    st = np.clip(st, -9, 9) * np.clip(swing / max(wide, 1), .85, 1.6); level = np.clip(12 * np.log2(hz / mid), -2.5, 3.5)
    call(t, 'Remove points between', 0, 1e4)
    for x, v in zip(at, st): call(t, 'Add point', x, float(np.clip(mid * 2 ** ((level + np.clip(v, -8, 9)) / 12), 112, 420)))
    call([t, m], 'Replace pitch tier'); return call(m, 'Get resynthesis (overlap-add)').values[0]
def speak(i, faster=1.0):
    speed, hz, swing, loud_ = style(i)
    if i in HELD: speed = HELD[i][0]
    said, pace = SPECIAL.get(i) or phonemes(clips[i]), round(min(1.9, speed * faster), 3); raw = os.path.join(work, 'raw-' + hashlib.sha1(f'{VOICE}{said}{pace}'.encode()).hexdigest() + '.wav')
    if os.path.exists(raw): a = sf.read(raw, dtype='float32')[0]
    else: a, r = k.create(said, voice=VOICE, speed=pace, lang=LANG, is_phonemes=True); assert r == RATE; sf.write(raw, a, RATE)
    if i in HELD: a = call(parselmouth.Sound(a.astype('f8'), RATE), 'Lengthen (overlap-add)', 100, 520, HELD[i][1]).values[0]
    a = act(a, hz, swing); a = a / np.abs(a).max()
    loud = np.where(np.abs(a) > 0.02)[0]; a = a[max(0, loud[0] - 300):loud[-1] + 1200]; a = np.tanh(a * 1.6) / np.tanh(1.6) * 0.9 * loud_; a[-500:] *= np.linspace(1, 0, min(500, len(a)))
    return a.astype('float32')
path = lambda i: os.path.join(work, hashlib.sha1(('v7' + VOICE + i + clips[i] + str(style(i)) + str(HELD.get(i, ''))).encode()).hexdigest() + '.wav')
for n, i in enumerate(clips):
    if os.path.exists(path(i)): continue
    a = speak(i)
    if i.startswith('i.'):
        for _ in range(4):
            t = len(a) / RATE
            if INTRO[0] <= t <= INTRO[1]: break
            a = speak(i, max(.85, t / 3.2) if t < INTRO[0] else t / (INTRO[1] - .1) * (1 + .05 * _))
    sf.write(path(i), a, RATE)
    if n % 100 == 0: print(n, len(clips), flush=True)
ROOM = {'ht0', 'ht1', 'ht2', 'ht3', 'ht4', 'th0', 'th1', 'th2', 'th3', 'tk0', 'tk1', 'bi', 'ps0', 'ps1', 'ps2', 'en0', 'en1', 'ln0', 'ln1', 'lb0', 'lb1', 'gd0', 'gd1', 'va', 'vb', 'su0', 'su1', 'su2', 'ld0', 'ld1'}  # remarks about the room, in a file of their own so the first sounds stay quick to load
groups = {}
def group(i):
    kind, _, v = i.partition('.')
    if kind in ('c', 'h', 'k'): return 'p1' if int(v) < 200 else 'p2' if int(v) < 500 else 'p3' if int(v) < 1000 else 'p4'
    if re.match(r'w[a-e]\d', i): return 'welcome'
    if kind == 'hl' or re.match(r'(end|zfull|zshort|zopen)\d', i): return 'end'
    if kind in ROOM or re.match(r'(war|many|now|none)\d', i): return 'talk'
    return sets.get('n.' + v if kind == 'i' else i, 'common')
for i in clips: groups.setdefault(group(i), []).append(i)
index = {}; h = hashlib.sha1()
for g, ids in groups.items():
    t, buf, gap = 0, [], np.zeros(int(RATE * 0.12), 'float32')
    for i in ids:
        a, _ = sf.read(path(i), dtype='float32'); buf += [gap, a]; t += len(gap); index[i] = [g, round(t / RATE, 3), round(len(a) / RATE, 3)]; t += len(a)
    wav = os.path.join(work, g + '-all.wav'); sf.write(wav, np.concatenate(buf + [gap]), RATE)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '32k', '-ac', '1', os.path.join(out, g + '.mp3')], check=True); h.update(open(os.path.join(out, g + '.mp3'), 'rb').read())
json.dump({'v': h.hexdigest()[:10], 'files': list(groups), 'clips': index}, open(os.path.join(out, 'index.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print('done', len(index), 'clips', len(groups), 'files')
