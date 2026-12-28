// Renders the emblem from logo.mjs as the app icon at every size, for the web app, desktop, Android and iOS, with the splash screens.
// Run with: node scripts/icons.mjs   (CHROME can name a Chromium to use)
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { art, BOX, defs } from './logo.mjs'

const NAVY = '#0a1457', BG = `<radialGradient id="bg" cx=".5" cy=".42" r=".78"><stop offset="0" stop-color="#4468f5"/><stop offset=".45" stop-color="#1f37b0"/><stop offset="1" stop-color="${NAVY}"/></radialGradient>`
const beams = Array.from({ length: 16 }, (_, i) => { const p = d => { const a = (i * 22.5 + d) * Math.PI / 180; return `${(256 + 420 * Math.cos(a)).toFixed(1)} ${(250 + 420 * Math.sin(a)).toFixed(1)}` }; return `M256 250L${p(-4.5)} ${p(4.5)}Z` }).join('')
/** `fill` is the share of the square the emblem takes; `round` the corner radius; `frame` a gold border for icons shown as they are. */
const icon = ({ fill, round = 0, frame = false, ground = true }) => {
  const [x, y, w, h] = BOX, k = 512 * fill / Math.max(w, h)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${BG}${defs}</defs>${ground ? `<clipPath id="tile"><rect width="512" height="512" rx="${round}"/></clipPath><g clip-path="url(#tile)"><rect width="512" height="512" fill="url(#bg)"/><path d="${beams}" fill="#fff" opacity=".07"/></g>` : ''}${frame ? `<rect x="9" y="9" width="494" height="494" rx="${round - 9}" fill="none" stroke="#4a2a05" stroke-width="18"/><rect x="9" y="9" width="494" height="494" rx="${round - 9}" fill="none" stroke="url(#mk-rim)" stroke-width="13"/>` : ''}<g transform="translate(256 256) scale(${k}) translate(${-(x + w / 2)} ${-(y + h / 2)})">${art}</g></svg>`
}
const any = icon({ fill: .86, round: 104, frame: true }), full = icon({ fill: .84 }), safe = icon({ fill: .66 }), round = icon({ fill: .72 }), clear = icon({ fill: .56, ground: false })
const root = new URL('../', import.meta.url), web = 'apps/web/public/icons/', res = 'apps/mobile/android/app/src/main/res/', ios = 'apps/mobile/ios/App/App/Assets.xcassets/'
mkdirSync(new URL(web, root), { recursive: true }); writeFileSync(new URL(web + 'icon.svg', root), any)

const jobs = [[web + 'icon-192.png', 192, 192, any, null], [web + 'icon-512.png', 512, 512, any, null], [web + 'maskable-192.png', 192, 192, safe], [web + 'maskable-512.png', 512, 512, safe], [web + 'apple-touch-icon.png', 180, 180, full], [web + 'icon-1024.png', 1024, 1024, full], ['apps/desktop/build/icon.png', 1024, 1024, any, null], [ios + 'AppIcon.appiconset/AppIcon-512@2x.png', 1024, 1024, full]]
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) jobs.push([`${res}mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, any, null], [`${res}mipmap-${d}/ic_launcher_round.png`, 48 * k, 48 * k, round, 'circle'], [`${res}mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, clear, null])
const SPLASH = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] }
const splash = (file, w, h) => jobs.push([file, w, h, icon({ fill: 1, ground: false }), 'splash'])
for (const [d, [w, h]] of Object.entries(SPLASH)) { splash(`${res}drawable-port-${d}/splash.png`, w, h); splash(`${res}drawable-land-${d}/splash.png`, h, w) }
splash(res + 'drawable/splash.png', 480, 320); for (const n of ['', '-1', '-2']) splash(`${ios}Splash.imageset/splash-2732x2732${n}.png`, 2732, 2732)

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), p = await b.newPage()
for (const [file, w, h, svg, look] of jobs) {
  const size = look === 'splash' ? Math.round(Math.min(w, h) * .42) : w
  await p.setViewportSize({ width: w, height: h })
  await p.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;display:grid;place-items:center;overflow:hidden;${look === 'splash' ? `background:radial-gradient(circle at 50% 46%,#3150d8,#1b2f9e 38%,${NAVY} 85%)` : ''}}svg{display:block;width:${size}px;height:${size}px;${look === 'circle' ? 'border-radius:50%' : ''}}</style>${svg}`)
  await p.screenshot({ path: fileURLToPath(new URL(file, root)), omitBackground: look === null || look === 'circle' })
}
await b.close(); console.log(jobs.length, 'images')
