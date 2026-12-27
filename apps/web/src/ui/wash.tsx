import { useEffect, useRef, useState } from 'react'
import type { TeamId } from '@auction/engine'
import { useSession } from './ui.tsx'

/** Changes are at least this far apart, so a bidding war never becomes a flashing screen (WCAG 2.3.1). The latest bid always wins. */
const GAP = 350, FADE = 500
const lum = (c: number[]) => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
/** A team's own colour, darkened only as far as text of the given brightness needs to stay readable on it. */
function shade(hex: string, text: number, ratio: number) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); let k = 1
  if (text / (lum(c) + 0.05) >= ratio) return hex
  if (c[0]! > 180 && c[1]! > 180) c[1]! *= 0.8 // Darkened yellow turns olive, so lean it towards gold first.
  while (k > 0.1 && text / (lum(c.map(v => v * k)) + 0.05) < ratio) k -= 0.01
  return `rgb(${c.map(v => Math.round(v * k)).join(' ')})`
}
/** Behind the player's details, which are in pale blue and gold. */
export const deep = (hex: string) => shade(hex, 0.72, 5.2)
/** Teams whose banner is their exact official colour with plain white text, as the owner asked, although white is below 4.5:1 on it. */
export const PLAIN: readonly TeamId[] = ['CSK', 'SRH', 'RR']
/** Behind the highest bid and the sold banner, where text is pure white for every team. Most colours pass as they are. */
export const band = (hex: string, id?: TeamId | null) => { const plain = !!id && PLAIN.includes(id); return { '--t': hex, '--band': plain ? hex : shade(hex, 1.05, 4.55), ...(plain && { '--foot': '#0000' }) } as React.CSSProperties }
/** The outline of the sold card: the team's colour, lifted only if it is too dark to see against the green (3:1). */
export function rim(hex: string, id?: TeamId) {
  if (id && PLAIN.includes(id)) return hex
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), up = (k: number) => c.map(v => v + (255 - v) * k); let k = 0
  while (k < 1 && (lum(up(k)) + 0.05) / (lum([4, 35, 27]) + 0.05) < 3) k += 0.02
  return `rgb(${up(k).map(Math.round).join(' ')})`
}
type Layer = { n: number; team: TeamId | null }
/** The highest bidder's colour. Each change fades a new layer in over the last one, so only opacity animates. */
export function Wash({ inside }: { inside?: boolean }) {
  const { snap } = useSession(), { core, last, lot } = snap.view, team = core.phase === 'prep' ? null : last?.team ?? lot?.leader ?? null
  const [layers, set] = useState<Layer[]>([{ n: 0, team }]), at = useRef(0), top = layers[layers.length - 1]!
  useEffect(() => {
    if (top.team === team) return
    const t = setTimeout(() => { at.current = performance.now(); set(l => [...l.slice(-2), { n: l[l.length - 1]!.n + 1, team }]) }, Math.max(0, GAP - (performance.now() - at.current)))
    return () => clearTimeout(t)
  }, [team, top.team])
  useEffect(() => { if (layers.length < 2) return; const t = setTimeout(() => set(l => l.slice(-1)), FADE + 100); return () => clearTimeout(t) }, [layers])
  return <div className={inside ? 'wash in-lot' : 'wash'} data-team={top.team ?? ''} aria-hidden="true">{layers.map((l, i) => { const c = l.team && snap.teams[l.team].color
    // Going back to no bids fades the last colour out instead of fading a new one in.
    const off = !!c && i < layers.length - 1 && layers.slice(i + 1).some(x => !x.team)
    return c && <i key={l.n} data-kit={l.team} className={off ? 'off' : ''} style={{ '--t': c, '--deep': deep(c) } as React.CSSProperties} /> })}</div>
}
