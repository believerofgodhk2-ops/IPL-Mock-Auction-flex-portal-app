// Makes one HTML file that runs by double-clicking: single player, with the recorded commentary, the music and the photo face check packed inside.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
const web = new URL('../apps/web/', import.meta.url), b64 = f => readFileSync(new URL(f, web)).toString('base64'), files = { 'faces.bin': 'data:application/octet-stream;base64,' + b64('public/faces.bin') }
for (const f of readdirSync(new URL('public/commentary/', web))) files[f] = `data:${f.endsWith('.json') ? 'application/json' : 'audio/mpeg'};base64,` + b64('public/commentary/' + f)
for (const f of readdirSync(new URL('public/photos/', web)).filter(f => f.endsWith('.webp'))) files[f] = 'data:image/webp;base64,' + b64('public/photos/' + f)
for (const f of readdirSync(new URL('public/music/', web)).filter(f => f.endsWith('.mp3'))) files[f] = 'data:audio/mpeg;base64,' + b64('public/music/' + f)
const html = readFileSync(new URL('dist-single/index.html', web), 'utf8'), at = html.lastIndexOf('<script type="module">')
if (at < 0) throw new Error('Run npm run build:single -w @auction/web first')
const out = process.argv[2] ?? 'IPL-2027-Mock-Auction.html'
writeFileSync(out, html.slice(0, at) + `<script>globalThis.__PACKED=${JSON.stringify(files)}</script>` + html.slice(at)); console.log(out)
