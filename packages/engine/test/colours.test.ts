import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import data from '../src/data/official.json'
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
it.each(Object.entries(data.teams))('%s: text on the team colour is readable (WCAG AA)', (_, t) => { const a = lum(t.color), b = lum(t.ink); expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5) })
it.each(['LSG', 'RCB', 'PBKS'])('white text is readable at every point of the %s blend', id => {
  const css = readFileSync(new URL('../../../apps/web/src/anniversary/blend.css', import.meta.url), 'utf8'), [, bright, dark] = new RegExp(`data-kit=${id}\\]\\{--blend:(linear-gradient\\(var.*?100%\\));--blend-deep:(linear-gradient\\(var.*?100%\\))`).exec(css)!
  const at = (g: string) => { const c = [...g.matchAll(/#[0-9a-f]{6}/g)].map(m => [1, 3, 5].map(i => parseInt(m[0].slice(i, i + 2), 16))), out: string[] = []; for (let i = 0; i + 1 < c.length; i++) for (let k = 0; k <= 10; k++) out.push('#' + c[i]!.map((v, j) => Math.round(v + (c[i + 1]![j]! - v) * k / 10).toString(16).padStart(2, '0')).join('')); return out }
  for (const h of at(bright!)) expect(1.05 / (lum(h) + 0.05), h).toBeGreaterThanOrEqual(4.5)
  for (const h of at(dark!)) expect((lum('#cfd8fb') + 0.05) / (lum(h) + 0.05), h).toBeGreaterThanOrEqual(4.5)
  if (id === 'LSG') expect(at(bright!).at(-1)).toBe(data.teams.LSG.color)
})
