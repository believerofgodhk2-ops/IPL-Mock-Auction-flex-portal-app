import { EMBED, packed, pref } from './platform.ts'

/**
 * Background music for every page before an auction starts. Ten tracks of about two minutes, written for this portal
 * (scripts/music/rock.py), played in a random order that changes each time round. It fades away when the auction opens and comes back afterwards from the same place.
 */
declare const __MUSIC__: [name: string, seconds: number, version: string][]
const base = new URL(EMBED ? 'music/' : '/music/', document.baseURI).href, LEVEL = 0.29 // the tracks are mastered loud
const TRACKS = [...__MUSIC__]
/** A new random order. The track that has just played never comes straight back. */
const shuffle = (again: boolean) => { const last = TRACKS.at(-1); for (let i = TRACKS.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [TRACKS[i], TRACKS[j]] = [TRACKS[j]!, TRACKS[i]!] } if (again && TRACKS[0] === last) TRACKS.push(TRACKS.shift()!) }

class Music {
  on = pref.get('music') !== '0'
  /** True while an auction is running. The auctioneer has the room to herself. */
  hushed = false
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private at = 0; private busy = false; private src: AudioBufferSourceNode | null = null; private rest: ReturnType<typeof setTimeout> | undefined; private fs = new Set<() => void>()
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell() { for (const f of this.fs) f() }
  constructor() {
    // Browsers only allow sound after a tap or a key press.
    for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, () => { if (this.wanted && this.ctx?.state !== 'running') this.run() }, true)
    document.addEventListener('visibilitychange', () => this.run())
    addEventListener('intro-done', () => this.run()); addEventListener('intro-quiet', () => { this.on = false; this.tell(); this.run() }) // "Enter without sound" holds for this visit
  }
  private get wanted() { return this.on && !this.hushed && !document.hidden && !document.getElementById('intro') }
  set(v: boolean) { this.on = v; pref.set('music', v ? null : '0'); this.tell(); this.run() }
  hush(v: boolean) { if (v === this.hushed) return; this.hushed = v; this.tell(); this.run() }
  private run() {
    const c = this.ctx; clearTimeout(this.rest)
    if (!this.wanted) { if (!c || !this.out) return; this.fade(0, 0.5); this.rest = setTimeout(() => { if (!this.wanted) void c.suspend() }, 700); return } // suspended, so it uses nothing and keeps its place
    if (!navigator.userActivation?.hasBeenActive && !c) return
    try { this.ctx ??= new AudioContext() } catch { return }
    if (!this.out) { this.out = this.ctx.createGain(); this.out.gain.value = 0; this.out.connect(this.ctx.destination) }
    void this.ctx.resume().then(() => { if (!this.wanted) return; this.fade(LEVEL, 1.6); if (!this.src) void this.next() }).catch(() => {})
  }
  private fade(to: number, s: number) { const g = this.out!.gain, t = this.ctx!.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + s) }
  private async next() {
    if (this.busy) return; this.busy = true
    try {
      if (this.at % TRACKS.length === 0) shuffle(this.at > 0); const [name, , v] = TRACKS[this.at++ % TRACKS.length]!; let raw = packed(name + '.mp3'); if (!raw) { const r = await fetch(`${base}${name}.mp3?v=${v}`); if (!r.ok) throw new Error(); raw = await r.arrayBuffer() }
      const b = await this.ctx!.decodeAudioData(raw), n = this.ctx!.createBufferSource(); n.buffer = b; n.connect(this.out!); n.onended = () => { n.disconnect(); n.buffer = null; this.src = null; void this.next() }; this.src = n; n.start()
    } catch { setTimeout(() => { if (this.wanted && !this.src) void this.next() }, 15_000) } // offline, or a slow connection
    this.busy = false
  }
}
export const music = new Music()
