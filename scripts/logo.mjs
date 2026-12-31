// The IPL 2027 Mock Auction emblem: a crowned gold shield with laurels, a gavel striking a cricket ball, and a 2027 ribbon.
// It is this project's own drawing, made to sit beside the 20th anniversary emblem, and copies no official logo.
// Run with: node scripts/logo.mjs   It rewrites the `mark` symbol in apps/web/index.html. scripts/icons.mjs uses the same drawing.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const INK = '#4a2a05', stops = (...s) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')
const down = 'x1="0" y1="0" x2="0" y2="1"', slant = 'x1="0" y1="0" x2="1" y2="1"', lin = (id, dir, ...s) => `<linearGradient id="mk-${id}" ${dir}>${stops(...s)}</linearGradient>`, rad = (id, at, ...s) => `<radialGradient id="mk-${id}" ${at}>${stops(...s)}</radialGradient>`
export const defs = lin('gold', down, [0, '#fff8dd'], [.3, '#ffdc84'], [.62, '#d9962a'], [.82, '#b06d14'], [1, '#ffe39c'])
  + lin('rim', slant, [0, '#fffbe8'], [.24, '#ffd873'], [.48, '#b87418'], [.66, '#ffe9ae'], [1, '#a4640f']) + lin('bevel', slant, [0, '#8f560d'], [.45, '#ffe7a3'], [1, '#fff6d4'])
  + lin('cyl', down, [0, '#d79a35'], [.14, '#fffbe6'], [.36, '#ffd97c'], [.62, '#e09f2f'], [.86, '#8f560d'], [1, '#e2ab49']) + lin('cap', down, [0, '#c98a22'], [.16, '#fff3c6'], [.42, '#f3bd4f'], [.8, '#7f4a0a'], [1, '#d39a3a'])
  + lin('wood', '', [0, '#6a340c'], [.32, '#e09a55'], [.6, '#a55a20'], [1, '#4c2206']) + lin('blue', down, [0, '#0f1f7c'], [.4, '#4a6bff'], [1, '#0a1457']) + lin('red', down, [0, '#f04358'], [.5, '#c4162e'], [1, '#7d0a1d'])
  + rad('field', 'cx=".5" cy=".36" r=".75"', [0, '#4f74ff'], [.42, '#2440c4'], [1, '#090f45']) + rad('ball', 'cx=".36" cy=".32" r=".85"', [0, '#ffffff'], [.6, '#ffffff'], [.82, '#dce2ec'], [1, '#93a0b6']) + rad('glow', '', [0, '#fffbe0', 1], [.3, '#ffe08a', .75], [1, '#ffc94a', 0])

const f = n => +n.toFixed(1), line = `stroke="${INK}" stroke-linejoin="round"`, u = id => `fill="url(#mk-${id})"`
const SHIELD = 'M120 33C137 44 164 50 190 49V112C190 160 158 190 120 208 82 190 50 160 50 112V49C76 50 103 44 120 33Z', INNER = 'M120 47C137 56 159 61 178 61V112C178 152 152 178 120 194 88 178 62 152 62 112V61C81 61 103 56 120 47Z', LEAF = 'M0 0C-7 -9 -6 -20 0 -28 6 -20 7 -9 0 0Z'
/** Laurel branches: pairs of leaves along a curve, larger near the base. */
const laurel = () => {
  let s = ''; const P = [[52, 198], [96, 176], [112, 128], [92, 66]]
  for (const m of [-1, 1]) {
    const stem = `M${120 + m * 52} 198C${120 + m * 96} 176 ${120 + m * 112} 128 ${120 + m * 92} 66`
    s += `<path d="${stem}" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/><path d="${stem}" fill="none" stroke="#d9962a" stroke-width="2.6" stroke-linecap="round"/>`
    for (let i = 0; i < 7; i++) {
      const t = .13 + i * .135, q = 1 - t, at = k => q ** 3 * P[0][k] + 3 * q * q * t * P[1][k] + 3 * q * t * t * P[2][k] + t ** 3 * P[3][k], d = k => 3 * q * q * (P[1][k] - P[0][k]) + 6 * q * t * (P[2][k] - P[1][k]) + 3 * t * t * (P[3][k] - P[2][k]), a = Math.atan2(d(0), -d(1)) * 180 / Math.PI
      for (const side of [34, -40]) s += `<path d="${LEAF}" transform="translate(${f(120 + m * at(0))} ${f(at(1))}) rotate(${f(m * (a + side))}) scale(${f((1.08 - i * .06) * 10) / 10})" ${u(side > 0 ? 'gold' : 'rim')} ${line} stroke-width="1.3"/>`
    }
    s += `<path d="${LEAF}" transform="translate(${120 + m * 92} 67) rotate(${m * -16}) scale(.8)" ${u('gold')} ${line} stroke-width="1.4"/>`
  }
  return s
}
const crown = `<g ${line} stroke-width="1.8"><path d="M84 38 75 8 96 21 107 -2 120 17 133 -2 144 21 165 8 156 38Q120 26 84 38Z" ${u('gold')}/><path d="M83 36Q120 23 157 36L155 46Q120 34 85 46Z" ${u('rim')}/></g><path d="M89 31 83 16 97 25ZM112 20 107 7 100 24Z" fill="#fffbe6" opacity=".6"/>`
  + [[75, 7, 4.2], [107, -4, 4.8], [133, -4, 4.8], [165, 7, 4.2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" ${u('rim')} ${line} stroke-width="1.5"/>`).join('')
  + `<ellipse cx="120" cy="35" rx="6.5" ry="4.6" ${u('red')} ${line} stroke-width="1.3"/><circle cx="99" cy="37" r="2.8" fill="#4a6bff" ${line} stroke-width="1.1"/><circle cx="141" cy="37" r="2.8" fill="#4a6bff" ${line} stroke-width="1.1"/>`
const HIT = [80, 134] // where the gavel meets the ball
const rays = Array.from({ length: 14 }, (_, i) => { const a = (i * 360 / 14 + 6) * Math.PI / 180, w = .1, p = x => `${f(HIT[0] + 190 * Math.cos(x))} ${f(HIT[1] + 190 * Math.sin(x))}`; return `M${HIT}L${p(a - w)} ${p(a + w)}Z` }).join('')
/** A white ball: green stitches in the outer rows, white beside the join. */
const row = (k, c, w) => { let d = ''; for (let i = 0; i < 11; i++) { const t = (i + .5) / 11, y = -22 + 44 * t, x = 2 * t * (1 - t) * 10.5 - 1.5 + k, s = Math.sign(k); d += `M${(x - .5 * s).toFixed(1)} ${(y + 1).toFixed(1)}l${s} -2` } return `<path d="${d}" stroke="${c}" stroke-width="${w}"/>` }
const ball = `<g transform="translate(61 153)"><circle r="27" ${u('rim')} ${line} stroke-width="2"/><circle r="23" ${u('ball')} stroke="${INK}"/><g transform="rotate(20)" fill="none" stroke-linecap="round"><path d="M-1.5 -22Q9 0 -1.5 22" stroke="#8b97a8" stroke-width=".6"/>${row(-1.3, '#aeb8c6', .8)}${row(1.3, '#aeb8c6', .8)}${row(-3.4, '#0b7a45', 1.1)}${row(3.4, '#0b7a45', 1.1)}${row(-5.6, '#0b7a45', 1.1)}${row(5.6, '#0b7a45', 1.1)}</g></g>`
const star = (x, y, r) => { const k = f(r * .14); return `<path d="M${x} ${y - r}Q${f(x + k)} ${f(y - k)} ${x + r} ${y} ${f(x + k)} ${f(y + k)} ${x} ${y + r} ${f(x - k)} ${f(y + k)} ${x - r} ${y} ${f(x - k)} ${f(y - k)} ${x} ${y - r}Z" fill="#fffdf0"/>` }
const gavel = `<g transform="translate(124 97) rotate(-42)"><path d="M-9 20h18l-1.5 14c3 18 4.5 40 1.5 62q-1 9-9 9t-9-9c-3-22-1.5-44 1.5-62Z" ${u('wood')} ${line} stroke-width="2"/><path d="M-8.5 25h17v8h-17ZM-10.2 88h20.4v7h-20.4Z" ${u('gold')} ${line} stroke-width="1.6"/><circle cy="107" r="8.5" ${u('rim')} ${line} stroke-width="2"/>`
  + `<path d="M-36 -21H36V21H-36Z" ${u('cyl')} ${line} stroke-width="2"/><path d="M-13 -21h26v42h-26Z" ${u('blue')} ${line} stroke-width="1.4"/><path d="M-16 -22.5h4v45h-4ZM12 -22.5h4v45h-4Z" ${u('cap')} ${line} stroke-width="1.2"/><path d="M0 -11 2.9 -3.6 10.5 -3.2 4.6 1.7 6.6 9.2 0 5 -6.6 9.2 -4.6 1.7 -10.5 -3.2 -2.9 -3.6Z" ${u('gold')} ${line} stroke-width=".9"/>`
  + [-1, 1].map(m => `<g transform="scale(${m} 1)"><rect x="25" y="-24.5" width="6.5" height="49" rx="3" ${u('cap')} ${line} stroke-width="1.6"/><path d="M34 -24Q38 -27 42 -27H50Q55 -27 55 -21V21Q55 27 50 27H42Q38 27 34 24Z" ${u('cap')} ${line} stroke-width="2"/><path d="M46 -26v52" stroke="${INK}" stroke-opacity=".45" stroke-width="1.2"/></g>`).join('')
  + '<path d="M-50 -20H-37M-24 -16.5H-17M17 -16.5H24M37 -20H51" stroke="#fff" stroke-opacity=".85" stroke-width="3" stroke-linecap="round"/></g>'
// "2027" in the portal's own display face, as outlines, so it looks the same where the font is not installed.
const YEAR = 'M-38.8 -13.7 -40.8 -19.1Q-39.9 -19.9 -38.6 -20.4Q-37.3 -20.9 -35.8 -21.1Q-34.4 -21.4 -32.9 -21.4Q-30.5 -21.4 -28.5 -20.7Q-26.6 -19.9 -25.5 -18.6Q-24.3 -17.2 -24.3 -15.3Q-24.3 -13.8 -24.9 -12.6Q-25.6 -11.3 -26.6 -10.2Q-27.5 -9.2 -28.7 -8.2Q-29.9 -7.3 -31 -6.6Q-32.2 -5.8 -33.1 -5.3H-27.4Q-26.5 -5.3 -25.7 -5.6Q-25 -6 -24.4 -6.7Q-23.8 -7.3 -23.3 -8.4H-23L-25 0H-40.6V-0.3Q-39.3 -1.9 -37.9 -3.5Q-36.6 -5.1 -35.3 -6.6Q-34 -8.2 -33 -9.8Q-32 -11.3 -31.4 -12.9Q-30.8 -14.4 -30.8 -15.9Q-30.8 -17.8 -31.8 -19Q-32.9 -20.1 -34.6 -19.9Q-36.5 -19.8 -37.5 -18.2Q-38.5 -16.6 -38.5 -13.7ZM-9.6 -21.4Q-6.6 -21.4 -4.6 -20.1Q-2.5 -18.7 -1.4 -16.2Q-0.3 -13.8 -0.3 -10.5Q-0.3 -7.2 -1.4 -4.8Q-2.5 -2.3 -4.6 -0.9Q-6.6 0.4 -9.6 0.4Q-12.5 0.4 -14.6 -0.9Q-16.7 -2.3 -17.8 -4.8Q-18.9 -7.2 -18.9 -10.5Q-18.9 -13.8 -17.8 -16.2Q-16.7 -18.7 -14.6 -20.1Q-12.5 -21.4 -9.6 -21.4ZM-9.6 -19.9Q-11.1 -19.9 -11.9 -17.6Q-12.6 -15.3 -12.6 -10.5Q-12.6 -5.7 -11.9 -3.4Q-11.1 -1.1 -9.6 -1.1Q-8 -1.1 -7.3 -3.4Q-6.6 -5.7 -6.6 -10.5Q-6.6 -15.3 -7.3 -17.6Q-8 -19.9 -9.6 -19.9ZM5.7 -13.7 3.7 -19.1Q4.6 -19.9 5.8 -20.4Q7.1 -20.9 8.6 -21.1Q10.1 -21.4 11.5 -21.4Q14 -21.4 15.9 -20.7Q17.9 -19.9 19 -18.6Q20.1 -17.2 20.1 -15.3Q20.1 -13.8 19.5 -12.6Q18.9 -11.3 17.9 -10.2Q16.9 -9.2 15.7 -8.2Q14.6 -7.3 13.4 -6.6Q12.3 -5.8 11.4 -5.3H17.1Q18 -5.3 18.7 -5.6Q19.4 -6 20.1 -6.7Q20.7 -7.3 21.2 -8.4H21.5L19.4 0H3.8V-0.3Q5.1 -1.9 6.5 -3.5Q7.9 -5.1 9.1 -6.6Q10.4 -8.2 11.4 -9.8Q12.5 -11.3 13.1 -12.9Q13.7 -14.4 13.7 -15.9Q13.7 -17.8 12.6 -19Q11.6 -20.1 9.8 -19.9Q7.9 -19.8 7 -18.2Q6 -16.6 6 -13.7ZM24.7 -13.9H25Q25.3 -14.8 25.8 -15.3Q26.3 -15.8 27.2 -15.8H36.8L35.2 -12.4Q34.9 -11.6 34.2 -10.4Q33.6 -9.2 32.8 -7.8Q32 -6.3 31.2 -4.9Q30.4 -3.4 29.6 -2.2Q28.9 -0.9 28.3 0H33.4Q33.7 -0.8 34 -2Q34.4 -3.2 34.9 -4.6Q35.3 -5.9 35.8 -7.3Q36.3 -8.8 36.7 -10Q37.2 -11.2 37.6 -12.1L41.4 -21L25.5 -20.9Z'
const ribbon = `<g ${line} stroke-width="1.8"><path d="M62 192 34 190 44 204 35 219 66 219ZM178 192 206 190 196 204 205 219 174 219Z" fill="#8c0c22"/><path d="M52 184Q120 208 188 184V213Q120 237 52 213Z" ${u('red')}/></g><path d="M54.5 187Q120 209.5 185.5 187M54.5 211.5Q120 234 185.5 211.5" fill="none" stroke="#ffd97c" stroke-width="1.6"/><path transform="translate(120 219) scale(.92)" d="${YEAR}" fill="#fff4cd" ${line} stroke-width="2.6" paint-order="stroke"/>`
export const art = `${laurel()}<path d="${SHIELD}" fill="${INK}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="${SHIELD}" ${u('rim')}/><path d="${INNER}" ${u('field')} stroke="url(#mk-bevel)" stroke-width="4"/><path d="${INNER}" fill="none" stroke="${INK}"/><clipPath id="mk-clip"><path d="${INNER}"/></clipPath><g clip-path="url(#mk-clip)"><path d="${rays}" fill="#cfe0ff" opacity=".17"/></g>${crown}<circle cx="${HIT[0]}" cy="${HIT[1]}" r="34" ${u('glow')}/>${gavel}${ball}${star(88, 124, 13)}${star(50, 122, 7)}${star(103, 146, 6)}${ribbon}`
export const BOX = [4, -12, 232, 244]
export const symbol = `<symbol id="mark" viewBox="${BOX.join(' ')}">${defs}${art}</symbol>`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL('../apps/web/index.html', import.meta.url), h = readFileSync(file, 'utf8'), re = /<symbol id="mark"[\s\S]*?<\/symbol>/
  if (!re.test(h)) throw Error('No mark symbol in index.html')
  writeFileSync(file, h.replace(re, () => symbol)); console.log('mark', symbol.length, 'bytes')
}
