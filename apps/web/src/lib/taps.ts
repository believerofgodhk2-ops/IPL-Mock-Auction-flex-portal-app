import { pref } from './platform.ts'

/**
 * The sound of a button. Every one belongs to the auction: a knock on the auctioneer's desk, the gavel, a bidding chip, bat on ball.
 * They are computed, not downloaded, so the first press sounds at once and nothing is borrowed from another game.
 */
export type Tap = 'knock' | 'gavel' | 'chip' | 'bat' | 'low' | 'strike'
type Mode = [hz: number, loud: number, decay: number, from?: number]
const RECIPES: Record<Tap, { len: number; modes: Mode[]; crack: [loud: number, decay: number, dull: number, from?: number][] }> = {
  knock: { len: 0.17, modes: [[165, 0.9, 38], [415, 0.75, 46], [790, 0.7, 60], [1340, 0.35, 85], [2150, 0.16, 120]], crack: [[0.5, 420, 0.35]] }, // a knuckle on a teak desk
  gavel: { len: 0.55, modes: [[92, 1, 20], [238, 0.9, 32], [365, 0.75, 38], [640, 0.5, 55], [1180, 0.28, 90], [105, 0.45, 26, 0.085], [390, 0.4, 44, 0.085], [1568, 0.13, 9, 0.04], [2349, 0.09, 11, 0.06], [3136, 0.045, 14, 0.08]], crack: [[0.75, 260, 0.45], [0.3, 320, 0.4, 0.085]] }, // two strikes and a glint of gold
  chip: { len: 0.13, modes: [[2637, 0.42, 48], [3320, 0.3, 60], [4480, 0.16, 85], [620, 0.4, 90]], crack: [[0.35, 700, 0.15]] }, // a bidding chip set down
  bat: { len: 0.24, modes: [[210, 0.8, 34], [540, 0.6, 48], [985, 1, 52], [1660, 0.5, 78], [2480, 0.2, 120], [900, 0.16, 60, 0.05]], crack: [[1, 210, 0.3], [0.14, 90, 0.6, 0.05]] }, // the middle of the bat
  strike: { len: 1, modes: [[74, 1, 9, 0], [128, 0.8, 15], [252, 0.95, 26], [388, 0.8, 32], [655, 0.55, 48], [1230, 0.3, 80], [2380, 0.12, 120], [130, 0.22, 18, 0.071], [420, 0.2, 34, 0.071], [250, 0.10, 12, 0.11], [390, 0.07, 14, 0.15]], crack: [[1, 190, 0.35], [0.24, 260, 0.45, 0.071], [0.12, 11, 0.86, 0.02]] }, // the auctioneer's hammer on its block, with the small rebound and the room
  low: { len: 0.17, modes: [[118, 1, 32], [296, 0.7, 44], [560, 0.35, 66]], crack: [[0.3, 380, 0.6]] },
}
/** One sound as samples between -0.9 and 0.9. */
export function render(kind: Tap, rate: number): Float32Array {
  const r = RECIPES[kind], n = Math.ceil(r.len * rate), x = new Float32Array(n); let seed = 7
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1 }
  for (const [hz, loud, decay, from = 0] of r.modes) for (let i = Math.round(from * rate); i < n; i++) { const t = i / rate - from; x[i]! += loud * Math.sin(6.2832 * hz * t) * Math.exp(-decay * t) }
  for (const [loud, decay, dull, from = 0] of r.crack) { let y = 0; for (let i = Math.round(from * rate); i < n; i++) { const t = i / rate - from; y += (noise() - y) * (1 - dull); x[i]! += loud * y * Math.exp(-decay * t) } }
  const end = Math.round(0.02 * rate); for (let i = 0; i < end; i++) x[n - 1 - i]! *= i / end
  let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); for (let i = 0; i < n; i++) x[i]! *= 0.9 / top
  return x
}
const LOUD: Record<Tap, number> = { knock: 0.34, gavel: 0.42, chip: 0.24, bat: 0.38, low: 0.34, strike: 0.8 }

/** Which sound suits a control. Null for anything that is not one. */
export function tapFor(target: Element | null): Tap | null {
  const e = target?.closest<HTMLElement>('button,a[href],summary,[role=button],input[type=checkbox],input[type=radio],select,option'); if (!e || e.closest('#intro,[aria-disabled=true]') || e.matches(':disabled')) return null
  if (e.matches('.bidbar .gold,.bidbar .btn,.fr,.pickb,.plaque')) return 'bat'
  if (e.matches('.btn.gold')) return 'gavel'
  if (e.matches('.quiet,.danger,.brand') || /^(close|cancel|leave|back|not now)\b/i.test(e.textContent?.trim() ?? '')) return 'low'
  if (e.matches('summary,select,option,input,[aria-pressed],[aria-expanded],[role=tab],.tabs button,.seg button')) return 'chip'
  return 'knock'
}
class Taps {
  on = pref.get('taps') !== '0'
  private ctx: AudioContext | null = null; private bufs = new Map<Tap, AudioBuffer>(); private fs = new Set<() => void>()
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell() { for (const f of this.fs) f() }
  constructor() {
    addEventListener('pointerdown', () => { if (this.on) this.wake() }, true) // ready before the finger lifts
    addEventListener('click', e => { if (e.isTrusted) { const k = tapFor(e.target as Element); if (k && !(e.target as Element).closest('select')) this.play(k) } }, true)
    addEventListener('change', e => { if (e.isTrusted && (e.target as Element).matches('select')) this.play('chip') }, true)
    addEventListener('intro-quiet', () => { this.on = false; this.tell() })
  }
  private wake() { try { this.ctx ??= new AudioContext({ latencyHint: 'interactive' }); if (this.ctx.state !== 'running') void this.ctx.resume() } catch { /* the browser refused audio */ } return this.ctx }
  set(v: boolean) { this.on = v; pref.set('taps', v ? null : '0'); this.tell(); if (v) this.play('knock') }
  play(k: Tap) {
    if (!this.on) return; const c = this.wake(); if (!c) return
    try {
      let b = this.bufs.get(k); if (!b) { const x = render(k, c.sampleRate); b = c.createBuffer(1, x.length, c.sampleRate); b.getChannelData(0).set(x); this.bufs.set(k, b) }
      const n = c.createBufferSource(), g = c.createGain(); n.buffer = b; n.playbackRate.value = 0.97 + Math.random() * 0.06; g.gain.value = LOUD[k]; n.connect(g).connect(c.destination); n.start() // no two knocks are quite alike
    } catch { /* a press must never fail because of its sound */ }
  }
}
export const taps = new Taps()
