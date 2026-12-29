import type { Auction } from './engine.ts'
import type { TeamId } from './types.ts'
import type { View } from './view.ts'
import { BREATH, PASSAGES } from './welcome.ts'
import { closing, commentate, cues, greeting, Pace, plan, type Cast, type Clips, type Heat, type Line, type LineKind, type Part } from './commentary.ts'

/** One spoken line, chosen once and sent to everybody, so the host, bidders and viewers all hear the same recordings. */
export interface Say {
  /** Counts up through the auction. */ n: number
  kind: LineKind; heat: Heat; speed: number; text: string; parts: Part[]
  /** When it began, on the clock of whoever runs the auction, and how long it takes. */ at: number; ms: number
  /** It overtakes the line before it, which stops at once. Otherwise that line is always heard to its end. */ cut?: boolean
}
const RANK: Record<LineKind, number> = { pass: 0, open: 1, bid: 1, warn: 1, intro: 2, event: 2, result: 3, welcome: 2 }
/** Quiet after the hammer call before the next player, which also covers slow connections. */
const REST = 1200, KEEP = 4

/**
 * The auctioneer. There is one per auction, running next to the engine: in the host's browser for single player, on the server for rooms.
 * It decides what is said, when, and for how long, from the lengths of the recordings. After a sale it holds the next player back
 * until it has finished speaking.
 */
export class Caller {
  private a: Auction; private clips: Clips; private wall: () => number; private cast: Cast
  private prev: View | null = null; private pace = new Pace(); private n = 0; private said: Say[] = []
  private queue: Line[] = []; private cur: Say | null = null; private ends = 0; private more: { at: number; line: Line } | null = null; private left = 0; private lot = 0; private held = false
  /** Whether anybody is listening. With the voice off there is nothing to wait for. */
  listening: () => boolean = () => true
  constructor(a: Auction, clips: Clips, wall: () => number = Date.now) { this.a = a; this.clips = clips; this.wall = wall; this.cast = { info: a.scout.info }; this.said = a.s.say ?? []; this.n = this.said.at(-1)?.n ?? 0 }
  get last() { return this.n }

  /** Call with the picture after every change. `now` is any steady clock, in milliseconds. */
  see(v: View, now: number) {
    const was = this.prev, l = v.lot; this.prev = v; this.a.s.say = this.said
    if (!was) return
    if (l && l.bidCount > (was.lot?.no === l.no ? was.lot.bidCount : 0)) this.pace.hit(l.no, now)
    const lines = commentate(was, v, this.cast, this.pace.heat(now)); if (lines.length) this.push(lines, now)
  }
  /** Call as time passes, after the auction has moved forward. */
  tick(now: number) {
    const s = this.a.s, l = s.lot
    if (s.paused !== this.held) { this.held = s.paused; if (s.paused && this.cur?.kind !== 'result') { this.queue = []; this.cur = null; this.more = null } else if (!s.paused && s.phase === 'welcome' && this.prev) { const g = greeting(this.prev); if (g) this.push([g], now) } } // a paused welcome takes up its passage again
    if (this.cur && now >= this.ends) this.cur = null
    if (this.more && now >= this.more.at) { const { line } = this.more; this.more = null; if (!this.cur && !this.queue.length && this.fits(line)) this.queue.push(line) }
    if (l && s.phase === 'open' && !s.paused && !l.intro && s.config.speed <= 4 && this.prev) {
      const was = this.lot === l.no ? this.left : 0, rem = l.remaining; this.lot = l.no; this.left = rem
      const due = rem > 0 && rem < was ? cues(l.total, s.config.speed).findLast(([ms]) => was > ms && rem <= ms) : undefined
      const line = due && closing(this.prev, due[1], this.cast); if (line) this.push([line], now)
    }
    this.pump(now)
    if (s.welcome && s.phase === 'welcome' && !s.paused && this.cur?.kind === 'welcome') s.welcome.left = (this.ends - now + (s.welcome.part === PASSAGES - 1 ? BREATH.end : BREATH.between)) * s.config.speed
    // The next player waits for the end of the hammer call, at every speed that has a voice.
    if (s.phase === 'result' && s.config.speed <= 4 && this.listening()) {
      const need = this.cur?.kind === 'result' ? this.ends - now + (s.config.speed > 1 ? 300 : REST) : this.queue.some(q => q.kind === 'result') ? 600 : 0
      s.resultLeft = Math.max(s.resultLeft, need * s.config.speed)
    }
  }
  /** A remark that the next AI bid would cut off after a word or two is left out, so she never sounds as if she keeps being interrupted. */
  private fits(l: Line) {
    const s = this.a.s; if (!s.lot || s.phase !== 'open') return false
    const next = Math.min(...Object.entries(s.plans).filter(([t, p]) => p && !p.out && !p.lurk && t !== s.lot!.leader && s.teams[t as TeamId].controller === 'ai').map(([, p]) => p!.nextAt))
    return next - s.clock > plan(l.parts, l, 1, this.clips).ms * 0.85
  }
  /** After a reload: says again whatever the reload cut short. */
  resume(savedAt: number, now: number) { const x = this.said.at(-1); if (x && x.speed <= 4 && x.at + x.ms > savedAt) this.speak({ kind: x.kind, heat: x.heat, text: x.text, parts: x.parts, brief: x.parts, ...(x.kind === 'welcome' && { always: true }) }, now, true) }

  /** Always the current price: a new bid replaces anything waiting and cuts off the call it has overtaken. */
  private push(lines: Line[], now: number) {
    let cut = false; if (this.cur && now >= this.ends) this.cur = null
    for (const l of lines) {
      this.more = null; const r = RANK[l.kind]
      if (l.kind === 'intro') this.queue = [] // bidding opens on time, so an introduction never waits
      this.queue = this.queue.filter(q => RANK[q.kind] > r || (r >= 2 && RANK[q.kind] >= 2 && q.kind !== l.kind))
      if (l.kind === 'pass' && (this.cur || this.queue.length)) continue
      this.queue.push(l); const c = this.cur
      if (c && ((r === 1 && RANK[c.kind] <= 1 && this.ends - now > 150) || l.kind === 'intro' || (c.kind === 'welcome' && l.kind !== 'welcome') || (r >= 2 && (RANK[c.kind] < 2 || (c.kind === 'intro' && l.kind !== 'event'))))) { this.cur = null; cut = true }
    }
    this.pump(now, cut)
  }
  private pump(now: number, cut = false) { if (!this.cur && this.queue.length) this.speak(this.queue.shift()!, now, cut) }
  private speak(l: Line, now: number, cut: boolean) {
    const speed = l.always ? 1 : this.a.s.config.speed, parts = speed > 1 ? l.brief : l.parts, ms = speed > 4 ? 0 : plan(parts, l, speed, this.clips).ms
    const say: Say = { n: ++this.n, kind: l.kind, heat: l.heat, speed, text: parts.map(p => p.text).join(' '), parts, at: this.wall(), ms, ...(cut && { cut }) }
    this.said = this.a.s.say = [...this.said, say].slice(-KEEP); this.cur = ms ? say : null; this.ends = now + ms
    // Said only if the price has not moved by then.
    if (l.then && speed === 1) this.more = { at: this.ends + (l.soon ? 120 : [900 + Math.random() * 900, 450 + Math.random() * 300, 80][l.heat]!), line: { ...l, parts: l.then, brief: l.then, then: undefined } }
  }
}
