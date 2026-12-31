import type { View } from '@auction/engine'
import { EMBED, packed } from './platform.ts'
import { sound } from './sound.ts'
import { voice } from './voice.ts'

/**
 * The music for the pause while a franchise makes up its mind: a heartbeat that quickens until somebody bids (scripts/music/tension.py).
 * It plays only in that pause, takes the two tracks in turn, and always leaves at least five quiet seconds before it plays again.
 * It never touches the auctioneer. She talks as she always does, and the music steps back while she does.
 */
const base = new URL(EMBED ? 'music/' : '/music/', document.baseURI).href, FULL = 0.5, UNDER = 0.2, REST = 5000, DECIDING = 3000
type Name = 'tension-1' | 'tension-2' | 'tension-land'

/** The table that is holding things up: an AI side that has stopped to talk, or a person who has bid on this player and been outbid. */
export function holding(v: View): 'now' | 'soon' | null {
  const l = v.lot; if (v.core.phase !== 'open' || v.core.paused || v.core.intro || !l || v.config.speed !== 1) return null
  if (l.thinking) return 'now'
  const rival = l.leader && l.bids.findLast(b => b.team !== l.leader)?.team
  return rival && v.teams[rival].controller === 'human' && !l.passed.includes(rival) && v.teams[rival].slots > 0 && v.core.next <= v.teams[rival].purse ? 'soon' : null
}
class Tension {
  private ctx: AudioContext | null = null; private bufs = new Map<Name, Promise<AudioBuffer | null>>(); private now: { src: AudioBufferSourceNode; gain: GainNode; duck: GainNode } | null = null
  private turn = 0; private ended = -1e9; private due: ReturnType<typeof setTimeout> | undefined; private watch: ReturnType<typeof setInterval> | undefined; private want = 0
  private open() { try { this.ctx ??= new AudioContext() } catch { return null } if (this.ctx.state !== 'running') void this.ctx.resume(); return this.ctx }
  private file(n: Name) {
    let b = this.bufs.get(n)
    if (!b) { b = (async () => { let raw = packed(n + '.mp3'); if (!raw) { const r = await fetch(base + n + '.mp3'); if (!r.ok) throw new Error(); raw = await r.arrayBuffer() } return this.ctx!.decodeAudioData(raw) })().catch(() => { this.bufs.delete(n); return null }); this.bufs.set(n, b) }
    return b
  }
  /** Fetched when an auction opens, so the first pause is not missed. */
  ready() { if (sound.on && navigator.userActivation?.hasBeenActive !== false && this.open()) for (const n of ['tension-1', 'tension-2', 'tension-land'] as const) void this.file(n) }
  /** Told whenever the state of the auction changes. `bid` is true when the pause ended with a bid. */
  follow(state: 'now' | 'soon' | null, bid: boolean) {
    clearTimeout(this.due); const id = ++this.want
    if (!state) return this.stop(bid)
    if (this.now) { if (!bid) return; this.stop(true) } // somebody else has bid and the next table is already thinking
    this.due = setTimeout(() => void this.start(id), Math.max(state === 'soon' ? DECIDING : 250, this.ended + REST - performance.now()))
  }
  private async start(id: number) {
    if (!sound.on || !sound.volume || document.hidden) return; const c = this.open(); if (!c) return
    const b = await this.file(this.turn % 2 ? 'tension-2' : 'tension-1'); if (!b || id !== this.want || this.now) return
    this.turn++; const src = c.createBufferSource(), gain = c.createGain(), duck = c.createGain(), t = c.currentTime; src.buffer = b
    duck.gain.value = this.level(); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + 0.5); src.connect(duck).connect(gain).connect(c.destination); src.start(t)
    const me = (this.now = { src, gain, duck }); src.onended = () => { if (this.now === me) { this.now = null; this.ended = performance.now(); clearInterval(this.watch) } }
    this.watch = setInterval(() => { duck.gain.setTargetAtTime(this.level(), c.currentTime, voice.speaking ? 0.08 : 0.35) }, 80)
  }
  private level() { return sound.on ? sound.volume * (voice.on && voice.speaking ? UNDER : FULL) : 0 }
  /** A bid lands with a blow and the tension lets go. Anything else, such as a pass or a pause, and it just fades. */
  stop(bid = false) {
    clearTimeout(this.due); this.want++; const m = this.now, c = this.ctx; if (!m || !c) return
    this.now = null; clearInterval(this.watch); this.ended = performance.now(); const t = c.currentTime, s = bid ? 0.35 : 0.7
    m.gain.gain.cancelScheduledValues(t); m.gain.gain.setValueAtTime(m.gain.gain.value, t); m.gain.gain.linearRampToValueAtTime(0, t + s); m.src.stop(t + s + 0.05)
    if (bid && sound.on) void this.file('tension-land').then(b => { if (!b) return; const n = c.createBufferSource(), g = c.createGain(); n.buffer = b; g.gain.value = this.level() * 1.1; n.connect(g).connect(c.destination); n.start() })
  }
}
export const tension = new Tension()
