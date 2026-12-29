import type { TeamId } from '@auction/engine'

/**
 * Banner fabrics in the colours and kind of pattern each team wore in IPL 2026: no logos, sponsors, names or lettering.
 * Each is drawn from scratch in a 240 by 240 box. To adjust one, change its colours or shapes here and every banner follows.
 */
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const rect = (fill: string, extra = '') => `<rect width="240" height="240" fill="${fill}" ${extra}/>`
const grad = (id: string, stops: string[], dir = 'x2="0" y2="1"') => `<linearGradient id="${id}" x1="0" y1="0" ${dir}>${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
const tile = (id: string, w: number, h: number, art: string) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${art}</pattern>`
const zig = (y: number, a: number, step: number) => 'M-10 ' + y + range(Math.ceil(260 / step) + 1).map(i => `L${-10 + (i + 0.5) * step} ${y + (i % 2 ? a : -a)}`).join('')
const bolt = (x: number, y: number, k: number) => `M${x} ${y}l${-34 * k} ${62 * k}h${20 * k}l${-26 * k} ${64 * k} ${62 * k} ${-78 * k}h${-22 * k}l${30 * k} ${-48 * k}z`

export const JERSEY: Record<TeamId, string> = {
  // Yellow with a faint geometric weave and blue zig-zags across the shoulders
  CSK: `<defs>${tile('p', 30, 26, '<path d="M0 0 15 26 30 0M15 26 0 52M15 26 30 52" fill="none" stroke="#d99a00" stroke-width="2" opacity=".55"/>')}</defs>${rect('#fdd10a')}${rect('url(#p)')}<path d="${zig(18, 13, 26)}" fill="none" stroke="#1746a8" stroke-width="15"/><path d="${zig(48, 13, 26)}" fill="none" stroke="#1746a8" stroke-width="7"/><path d="${zig(66, 13, 26)}" fill="none" stroke="#f2a900" stroke-width="5"/><path d="${zig(226, 13, 26)}" fill="none" stroke="#1746a8" stroke-width="7"/>`,
  // Deep blue with a repeating gold-edged peak
  MI: `<defs>${grad('g', ['#0a4f9c', '#04224f'])}${tile('p', 48, 40, '<path d="M0 36V12L12 26 24 6 36 26 48 12V36" fill="none" stroke="#3b9bea" stroke-width="4" opacity=".55"/><path d="M0 18 12 32 24 12 36 32 48 18" fill="none" stroke="#e3b34f" stroke-width="1.800" opacity=".85"/>')}</defs>${rect('url(#g)')}${rect('url(#p)')}<path d="M0 0H70L0 60zM240 0H170L240 60z" fill="#d9a441"/><path d="M0 0H56L0 48zM240 0H184L240 48z" fill="#04285f"/>`,
  // Scarlet falling into navy, split by sharp gold-edged shards
  RCB: `<defs>${grad('g', ['#dc262b', '#b81f2c'])}</defs>${rect('url(#g)')}<path d="M0 0H96L58 58 92 70 20 150 38 96 0 90zM240 0H150L186 52 158 70 226 152 206 98 240 92z" fill="#232055"/><path d="M96 0 58 58 92 70 20 150M150 0 186 52 158 70 226 152" fill="none" stroke="#d8a63e" stroke-width="4"/><path d="M0 190 60 158 44 196 120 164 104 204 180 168 166 206 240 172V240H0z" fill="#232055"/><path d="M0 190 60 158 44 196 120 164 104 204 180 168 166 206 240 172" fill="none" stroke="#d8a63e" stroke-width="3"/>`,
  // Purple with fine gold lines that gather towards the shoulders
  KKR: `<defs>${grad('g', ['#5b2a9d', '#2c1157'])}</defs>${rect('url(#g)')}<g fill="none" stroke="#e0ad3c">${range(11).map(i => `<path d="M${-20 + i * 9} -10Q${40 + i * 12} 120 ${-30 + i * 28} 250M${260 - i * 9} -10Q${200 - i * 12} 120 ${270 - i * 28} 250" stroke-width="${3.4 - i * 0.22}" opacity="${0.95 - i * 0.06}"/>`).join('')}</g><path d="M0 0H240V9H0z" fill="#e0ad3c"/>`,
  // Orange burning up from a cracked black hem
  SRH: `<defs>${grad('g', ['#ff8a1c', '#f1500f'])}</defs>${rect('url(#g)')}<path d="M0 240V150Q18 178 26 128 44 168 52 104 74 160 84 134 98 176 118 92 134 170 150 138 162 168 184 108 196 164 212 130 222 172 240 146V240z" fill="#c93406"/><path d="M0 240V186Q20 204 30 168 48 204 62 156 80 206 96 178 108 208 124 150 142 208 158 180 176 204 188 160 204 204 218 176 230 200 240 184V240z" fill="#17100d"/><path d="M0 0H92L60 26 74 34 28 70 36 44 0 54zM240 0H148L180 26 166 34 212 70 204 44 240 54z" fill="#17100d"/><path d="M92 0 60 26 74 34 28 70M148 0 180 26 166 34 212 70" fill="none" stroke="#ffc24a" stroke-width="3"/>`,
  // Navy melting into pink
  RR: `<defs>${grad('g', ['#12205f', '#3a2577', '#c42a83', '#f0489f'])}${tile('p', 20, 20, '<path d="M0 20 20 0" stroke="#fff" stroke-width="1.600" opacity=".2"/><circle cx="10" cy="10" r="1.800" fill="#fff" opacity=".28"/>')}</defs>${rect('url(#g)')}${rect('url(#p)')}<path d="M0 0H64L0 54zM240 0H176L240 54z" fill="#f0489f"/><path d="M64 0 0 54M176 0 240 54" stroke="#f6c667" stroke-width="4"/>`,
  // Royal blue with red tiger stripes rising from the hem
  DC: `<defs>${grad('g', ['#1d5fd0', '#0b2f86'])}${grad('r', ['#ff4b45', '#c40f22'])}</defs>${rect('url(#g)')}<g fill="url(#r)">${range(6).map(i => `<path d="M0 ${70 + i * 32}Q${50 + (i % 2) * 18} ${76 + i * 32} ${88 + (i % 3) * 16} ${100 + i * 32} ${44 + (i % 2) * 14} ${92 + i * 32} 0 ${88 + i * 32}zM240 ${84 + i * 32}Q${186 - (i % 2) * 16} ${88 + i * 32} ${150 - (i % 3) * 14} ${114 + i * 32} ${196 - (i % 2) * 12} ${106 + i * 32} 240 ${102 + i * 32}z"/>`).join('')}<path d="M0 0H50L0 30zM240 0H190L240 30z"/></g>`,
  // Red cut into diamond facets with blue at the shoulders
  PBKS: `<defs>${grad('g', ['#e0152c', '#a30b1e'])}${tile('p', 60, 80, '<path d="M30 0 60 40 30 80 0 40z" fill="#fff" opacity=".09"/><path d="M30 0 45 40 30 80 15 40z" fill="#5d0412" opacity=".35"/><path d="M30 0 60 40 30 80 0 40zM0 40H60" fill="none" stroke="#ffb3a8" stroke-width="1.600" opacity=".55"/>')}</defs>${rect('url(#g)')}${rect('url(#p)')}<path d="M0 0H84L42 42 0 66zM240 0H156L198 42 240 66z" fill="#1a3f9c"/><path d="M84 0 42 42 0 66M156 0 198 42 240 66" fill="none" stroke="#e9e4dc" stroke-width="4"/>`,
  // Navy with gold lightning
  GT: `<defs>${grad('g', ['#1c3154', '#0b1730'])}${tile('p', 24, 24, '<path d="M0 12 12 0 24 12 12 24z" fill="none" stroke="#6f8fc4" stroke-width="1.200" opacity=".4"/>')}</defs>${rect('url(#g)')}${rect('url(#p)')}<path d="${bolt(76, -14, 1.25)}${bolt(214, 60, 1.25)}" fill="#dcb45a"/><path d="${bolt(150, 34, 0.7)}${bolt(40, 150, 0.7)}" fill="none" stroke="#dcb45a" stroke-width="2.500" opacity=".7"/>`,
  // Red and blue vertical stripes with gold at the shoulders
  LSG: `${rect('#d61f35')}${range(4).map(i => `<rect x="${i * 60 + 30}" width="30" height="240" fill="#173a94"/><path d="M${i * 60 + 29} 0V240M${i * 60 + 61} 0V240" stroke="#f0bf55" stroke-width="2" opacity=".85"/>`).join('')}<path d="M0 0H70L0 40zM240 0H170L240 40z" fill="#eab64a"/>`,
}
export const kitUrl = (id: TeamId) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" preserveAspectRatio="xMidYMin slice">${JERSEY[id]}</svg>`)}")`

/** One rule per team, so any element with data-kit can use var(--kit). */
export function installKits() { const s = document.createElement('style'); s.textContent = (Object.keys(JERSEY) as TeamId[]).map(id => `[data-kit=${id}]{--kit:${kitUrl(id)}}`).join(''); document.head.append(s) }
