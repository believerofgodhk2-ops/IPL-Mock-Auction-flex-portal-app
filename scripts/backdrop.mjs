// Draws the 20th-season backdrop: one scene and two confetti tiles. Run: node scripts/backdrop.mjs
import { writeFileSync } from 'node:fs'
let seed = 2027
const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const f = n => +n.toFixed(1), out = (n, s) => writeFileSync(new URL('../apps/web/src/anniversary/' + n, import.meta.url), s.replace(/\n\s*/g, ''))
const pol = (r, a) => [f(r * Math.cos(a)), f(r * Math.sin(a))], TAU = Math.PI * 2
// A rosette with twenty petals, one for each season
const petal = (r1, r2, w, n = 20, off = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU + off, m = (r1 + r2) / 2; return `M${pol(r1, a)}Q${pol(m, a - w)} ${pol(r2, a)}Q${pol(m, a + w)} ${pol(r1, a)}` }).join('')
const star = (r1, r2, n) => 'M' + Array.from({ length: n * 2 }, (_, i) => pol(i % 2 ? r1 : r2, (i / n / 2) * TAU)).join('L') + 'Z'
const rosette = `<g id="ro" fill="none" stroke="url(#au)" stroke-width="2.2"><circle r="58"/><path d="${star(66, 92, 20)}"/><path d="${petal(98, 200, .13)}"/><path d="${petal(150, 268, .1, 20, TAU / 40)}"/><circle r="276"/><path d="${star(284, 312, 40)}"/><path d="${petal(318, 400, .06, 40)}"/><circle r="410" stroke-width="4"/><circle r="420"/></g>`
const tower = (x, d) => { let l = ''; for (let i = 0; i < 24; i++) l += `<circle cx="${x - 50 + (i % 6) * 20}" cy="${128 + ((i / 6) | 0) * 19}" r="6"/>`
  return `<g><path d="M${x - 62} 108h124v88h-124zM${x - 9} 196h18l10 560h-38z" fill="#5a68c8" opacity=".3"/><path d="M${x - 55} 150L${x + d * 330 - 260} 1000H${x + d * 330 + 420}L${x + 55} 150z" fill="url(#beam)" filter="url(#bl)"/><circle cx="${x}" cy="152" r="230" fill="url(#fl)"/><g fill="#ffd98a" opacity=".46">${l}</g></g>` }
const wave = (y, a, k) => `M-20 ${y}C260 ${y - a} 480 ${y + a} 800 ${y}S1340 ${y - a * k} 1620 ${y - a * .3}`
let waves = ''; for (let i = 0; i < 9; i++) waves += `<path d="${wave(800 + i * 15, 120 - i * 9, 1.1)}" opacity="${f(.62 - i * .055)}" stroke-width="${i % 3 ? 1.6 : 3.4}"/>`
for (let i = 0; i < 5; i++) waves += `<path d="${wave(330 + i * 13, -90 + i * 10, .9)}" opacity=".26" stroke-width="1.6"/>`
const stumps = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="url(#au)" stroke-width="3"><path d="M0 0h16v230H0zM36 0h16v230H36zM72 0h16v230H72z"/><rect x="4" y="-13" width="38" height="9" rx="4" transform="rotate(-9 23 -9)"/><rect x="48" y="-24" width="38" height="9" rx="4" transform="rotate(16 67 -20)"/></g>`
const ball = `<g fill="none" stroke="url(#au)"><path d="M1010 610C1120 480 1240 420 1392 402" stroke-width="3" stroke-dasharray="2 14" stroke-linecap="round"/><path d="M1060 640C1160 520 1260 456 1390 428M1090 560C1190 450 1290 400 1390 380" stroke-width="1.6" opacity=".6"/><circle cx="1430" cy="400" r="34" stroke-width="3"/><path d="M1414 370C1432 388 1432 414 1416 431M1424 367C1444 388 1444 414 1426 434" stroke-width="2"/></g>`
let lattice = ''; for (let x = 0; x <= 20; x++) for (let y = 0; y <= 13; y++) if ((x + y) % 2 === 0) { const X = x * 80, Y = y * 80; lattice += `M${X} ${Y - 40}L${X + 40} ${Y}L${X} ${Y + 40}L${X - 40} ${Y}ZM${X} ${Y - 15}L${X + 15} ${Y}L${X} ${Y + 15}L${X - 15} ${Y}Z` }
const flares = [[70, 420, 170], [1530, 560, 210], [420, 950, 200], [1180, 110, 150], [800, 1010, 330], [1330, 900, 150]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#fl)"/>`).join('')
const glint = [[96, 560, 74], [1530, 262, 92], [1548, 690, 60], [300, 236, 40], [1236, 300, 34], [560, 930, 46]].map(([x, y, r]) => `<g transform="translate(${x} ${y})" fill="url(#gl)"><ellipse rx="${r}" ry="1.8"/><ellipse rx="1.8" ry="${r}"/><circle r="${f(r * .17)}"/></g>`).join('')
out('backdrop-scene.svg', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs>
<linearGradient id="au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd35c"/><stop offset=".5" stop-color="#f59f1c"/><stop offset="1" stop-color="#ffc845"/></linearGradient>
<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf73" stop-opacity=".34"/><stop offset="1" stop-color="#6f7dff" stop-opacity="0"/></linearGradient>
<radialGradient id="fl"><stop offset="0" stop-color="#ffb52e" stop-opacity=".5"/><stop offset=".45" stop-color="#ff8f1f" stop-opacity=".17"/><stop offset="1" stop-color="#ff7a1f" stop-opacity="0"/></radialGradient>
<filter id="bl" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="26"/></filter><radialGradient id="gl"><stop offset="0" stop-color="#fff6d8"/><stop offset=".35" stop-color="#ffd266" stop-opacity=".75"/><stop offset="1" stop-color="#ffb52e" stop-opacity="0"/></radialGradient><linearGradient id="lf"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#fff" stop-opacity=".18"/><stop offset=".7" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="ms"><rect width="1600" height="1000" fill="url(#lf)"/></mask>${rosette}</defs>
<g mask="url(#ms)"><path d="${lattice}" fill="none" stroke="#e8b95a" stroke-width="1.3" opacity=".2"/></g>
${flares}${tower(175, 1)}${tower(1425, -1)}
<use href="#ro" xlink:href="#ro" transform="translate(-20 880)" opacity=".5"/><use href="#ro" xlink:href="#ro" transform="translate(1640 800) rotate(9)" opacity=".5"/><use href="#ro" xlink:href="#ro" transform="translate(800 -40) scale(1.15)" opacity=".2"/>
<g fill="none" stroke="url(#au)">${waves}</g><g opacity=".5">${stumps(250, 690, 1.05)}${stumps(1258, 640, .9)}</g><g opacity=".55">${ball}</g><g opacity=".85">${glint}</g></svg>`)
const tile = (n, w, h, k, pal, o) => { let s = ''
  for (let i = 0; i < k; i++) { const x = f(20 + R() * (w - 40)), y = f(20 + R() * (h - 40)), c = pal[(R() * pal.length) | 0], t = R(), a = f(R() * 360), z = f(6 + R() * 8), op = f(o + R() * .3)
    s += t < .5 ? `<rect x="${-z / 2}" y="${-z}" width="${z}" height="${f(z * 1.9)}" rx="1.5" transform="translate(${x} ${y}) rotate(${a}) skewX(18)" fill="${c}" opacity="${op}"/>` : t < .72 ? `<path d="M0 ${-z}L${z} ${z}H${-z}Z" transform="translate(${x} ${y}) rotate(${a})" fill="${c}" opacity="${op}"/>` : `<path d="M-14 0Q-7-9 0 0T14 0" transform="translate(${x} ${y}) rotate(${a})" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round" opacity="${op}"/>` }
  out(n, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`) }
tile('confetti.svg', 760, 900, 74, ['#ffd977', '#ecbd52', '#ff9f45', '#ff6f91', '#5fd0e6', '#ffe9a8', '#c77dff'], .55)
let dust = ''; for (let i = 0; i < 70; i++) dust += `<circle cx="${f(R() * 640)}" cy="${f(R() * 700)}" r="${f(.8 + R() * 1.9)}" fill="#ffe6a6" opacity="${f(.3 + R() * .5)}"/>`
for (let i = 0; i < 13; i++) { const r = f(12 + R() * 26); dust += `<circle cx="${f(45 + R() * 550)}" cy="${f(45 + R() * 610)}" r="${r}" fill="url(#b)" stroke="#ffe6a6" stroke-opacity=".22" opacity="${f(.4 + R() * .5)}"/>` }
out('golddust.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="700" viewBox="0 0 640 700"><defs><radialGradient id="b"><stop offset="0" stop-color="#ffd977" stop-opacity=".1"/><stop offset="1" stop-color="#ffd977" stop-opacity=".34"/></radialGradient></defs>${dust}</svg>`)
