"""Takes the player pictures out of the organiser's auction-list PDF and puts them in the portal, one sheet of square pictures for each set.
Run: python3 scripts/photos/from_pdf.py LIST.pdf   (needs pdfplumber, pikepdf, pillow and numpy)

Each picture belongs to the row it stands in. The row's name AND its list number must both match the portal's player, or the script stops.
A picture is shown exactly as far as the document shows it, and never less. Where that part is not square, more of the same picture is used
(first below, for the jersey, then above), and only what is still missing is filled, by carrying the picture's own edge outwards."""
import sys, csv, json, re, unicodedata, hashlib, pathlib
from collections import defaultdict
import numpy as np, pikepdf, pdfplumber
from PIL import Image
ROOT = pathlib.Path(__file__).parents[2]; OUT = ROOT / 'apps/web/public/photos'; SIDE, GAP = 304, 4
words = lambda s: re.sub(r'[^a-z ]', '', unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower().replace('-', ' ').replace('.', ' ')).split()
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()).strip('-')

def table(path):
    """Every row that has a list number, with its first name, surname and height on the page."""
    rows = []
    with pdfplumber.open(path) as pdf:
        for n, page in enumerate(pdf.pages, 1):
            if not page.images: page.close(); continue
            w = page.extract_words()
            for s in [x for x in w if x['x1'] < 110 and x['text'].isdigit()]:
                y = (s['top'] + s['bottom']) / 2; near = sorted((x for x in w if abs((x['top'] + x['bottom']) / 2 - y) < 40 and x['x0'] > 315), key=lambda x: (x['x0'] > 403, round(x['top'] / 6), x['x0'])); rows.append(dict(page=n, y=y, sr=s['text'], name=' '.join(x['text'] for x in near), pics=[]))
            page.close()
    return rows
def pictures(pdf):
    """Every picture with where it is drawn (box) and the part of it that shows (seen), in points from the top of the page."""
    mul = lambda a, b: [a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3], a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3], a[4]*b[0]+a[5]*b[2]+b[4], a[4]*b[1]+a[5]*b[3]+b[5]]
    def rect(m, x, y, w, h): p = [(u*m[0]+v*m[2]+m[4], u*m[1]+v*m[3]+m[5]) for u, v in ((x, y), (x+w, y), (x, y+h), (x+w, y+h))]; return [min(q[0] for q in p), min(q[1] for q in p), max(q[0] for q in p), max(q[1] for q in p)]
    for n, page in enumerate(pdf.pages, 1):
        xo, top = page.Resources.get('/XObject', {}), float(page.mediabox[3])
        if not len(xo): continue
        stack, m, clip, path, cut = [], [1, 0, 0, 1, 0, 0], None, [], False
        for args, op in pikepdf.parse_content_stream(page):
            o = str(op)
            if o == 'q': stack.append((m, clip))
            elif o == 'Q': m, clip = stack.pop()
            elif o == 'cm': m = mul([float(v) for v in args], m)
            elif o == 're': path.append(rect(m, *[float(v) for v in args]))
            elif o in ('m', 'l'): path.append(rect(m, float(args[0]), float(args[1]), 0, 0))
            elif o in ('W', 'W*'): cut = True
            elif o in ('n', 'f', 'f*', 'S', 's', 'B', 'B*', 'b', 'b*', 'F'):
                if cut and path: b = [min(p[0] for p in path), min(p[1] for p in path), max(p[2] for p in path), max(p[3] for p in path)]; clip = b if clip is None else [max(clip[0], b[0]), max(clip[1], b[1]), min(clip[2], b[2]), min(clip[3], b[3])]
                path, cut = [], False
            elif o == 'Do' and xo[args[0]].Subtype == '/Image':
                b = rect(m, 0, 0, 1, 1); s = b if clip is None else [max(clip[0], b[0]), max(clip[1], b[1]), min(clip[2], b[2]), min(clip[3], b[3])]
                if s[2] - s[0] > 4 and s[3] - s[1] > 4: yield dict(page=n, obj=xo[args[0]], id=xo[args[0]].objgen[0], box=[b[0], top-b[3], b[2], top-b[1]], seen=[s[0], top-s[3], s[2], top-s[1]])
def square(c):
    im = pikepdf.PdfImage(c['obj']).as_pil_image().convert('RGB'); mask = c['obj'].get('/SMask')
    if mask is not None: a = pikepdf.PdfImage(mask).as_pil_image().convert('L').resize(im.size); bg = Image.new('RGB', im.size, 'white'); bg.paste(im, mask=a); im = bg
    (W, H), b, v = im.size, c['box'], c['seen']; kx, ky = W / (b[2] - b[0]), H / (b[3] - b[1])
    x0, y0, x1, y1 = max(0, (v[0]-b[0])*kx), max(0, (v[1]-b[1])*ky), min(W, (v[2]-b[0])*kx), min(H, (v[3]-b[1])*ky); side = max(x1 - x0, y1 - y0)
    low = min(side - (y1 - y0), H - y1); high = min(side - (y1 - y0) - low, y0); wide = side - (x1 - x0); left = min(wide / 2, x0); right = min(wide - left, W - x1)
    a = np.asarray(im.crop((round(x0 - left), round(y0 - high), round(x1 + right), round(y1 + low)))); h, w = a.shape[:2]; n = max(w, h)
    if n - w > 1: l = (n - w) // 2; a = np.pad(a, ((0, 0), (l, n - w - l), (0, 0)), 'edge')
    if n - h > 1: a = np.concatenate([np.broadcast_to(np.median(a[:2], axis=(0, 1)).astype(np.uint8), (n - h, a.shape[1], 3)), a])
    return Image.fromarray(a).resize((SIDE, SIDE), Image.LANCZOS)

if __name__ == '__main__':
    rows, pdf = table(sys.argv[1]), pikepdf.open(sys.argv[1]); by = {(p['sr'], ' '.join(sorted(words(p['name'])))): p for p in csv.DictReader(open(ROOT / 'data/official/players.csv'))}
    loose = {(sr, n.replace(' ', '')): p for (sr, n), p in by.items()} # "RS Ambrish" is "R S Ambrish"
    for c in pictures(pdf):
        r = min((r for r in rows if r['page'] == c['page']), key=lambda r: abs(r['y'] - (c['seen'][1] + c['seen'][3]) / 2)); d = abs(r['y'] - (c['seen'][1] + c['seen'][3]) / 2)
        if d < 30: r['pics'].append(c)
    got, used = {}, {}
    for r in rows:
        k = ' '.join(sorted(words(r['name']))); p = by.get((r['sr'], k)) or loose.get((r['sr'], ''.join(sorted(words(r['name']), key=len)))) or next((q for (sr, n), q in by.items() if sr == r['sr'] and sorted(n.replace(' ', '')) == sorted(k.replace(' ', ''))), None)
        if not p: sys.exit(f"No player matches row {r['sr']} {r['name']}")
        if len(r['pics']) != 1: sys.exit(f"{r['name']} has {len(r['pics'])} pictures")
        c = r['pics'][0]
        if c['id'] in used: sys.exit(f"{r['name']} and {used[c['id']]} share a picture")
        used[c['id']] = p['name']; got[p['name']] = square(c)
    sets = defaultdict(list); [sets[p['set']].append(p['name']) for p in by.values()]; missing = [p['name'] for p in by.values() if p['name'] not in got]; print(len(got), 'pictures. Without one:', missing or 'nobody')
    OUT.mkdir(parents=True, exist_ok=True); [f.unlink() for f in OUT.glob('*.webp')]; index = {'side': SIDE, 'gap': GAP, 'sheets': {}, 'who': {}}
    for s, names in sets.items():
        names = [n for n in names if n in got]; sheet = Image.new('RGB', (len(names) * (SIDE + GAP), SIDE))
        for i, n in enumerate(names): sheet.paste(got[n].resize((SIDE + GAP, SIDE)).crop((SIDE, 0, SIDE + GAP, SIDE)), (i * (SIDE + GAP) + SIDE, 0)); sheet.paste(got[n], (i * (SIDE + GAP), 0)); index['who'][slug(n)] = [s, i]
        f = OUT / f'{s}.webp'; sheet.save(f, quality=84, method=6); index['sheets'][s] = [len(names), hashlib.sha256(f.read_bytes()).hexdigest()[:8]]
    (OUT / 'index.json').write_text(json.dumps(index, separators=(',', ':')))
