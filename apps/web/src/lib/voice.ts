import { switchedOn, type Line, type Part } from '@auction/engine/commentary'
import { EMBED, mobileApp, packed, pref } from './platform.ts'

/**
 * Speaks commentary from recordings that ship with the app, so it works on devices with no voice of their own.
 * The list of clips is built into the page, so it always belongs to the code using it, and every recording is checked against it.
 * The device's own voice is used for one thing only: introducing an uploaded player whose name was never recorded.
 */
declare const __VOICE_INDEX__: Index
const INDEX = __VOICE_INDEX__
const ENDS: Record<string, number> = {}; for (const [f, start, secs] of Object.values(INDEX.clips)) ENDS[f] = Math.max(ENDS[f] ?? 0, start + secs)
interface Index { v: string; files: string[]; clips: Record<string, [file: string, start: number, seconds: number]> }
export type VoiceState = 'loading' | 'tap' | 'ready' | 'failed'
const base = new URL(EMBED ? 'commentary/' : '/commentary/', document.baseURI).href
const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
const RANK: Record<Line['kind'], number> = { pass: 0, open: 1, bid: 1, warn: 1, intro: 2, event: 2, result: 3 }

/** Adds a touch of the auction room. Loudness is left alone, so quiet suspense and loud hammer calls stay as recorded. */
function hall(c: AudioContext): GainNode {
  const into = c.createGain(), echo = c.createConvolver(), wet = c.createGain(), n = Math.floor(c.sampleRate * 0.38), ir = c.createBuffer(2, n, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4 }
  echo.buffer = ir; into.gain.value = 0.9 * voice.volume; wet.gain.value = 0.1; into.connect(c.destination); into.connect(echo); echo.connect(wet); wet.connect(c.destination)
  return into
}

class Voice {
  on = pref.get('commentary') !== '0'
  state: VoiceState = 'loading'
  volume = Number(pref.get('voiceVolume') ?? 1)
  /** The line being spoken right now, so subtitles keep time with the voice. */
  get speaking() { return this.now }
  private ctx: AudioContext | null = null; private index = INDEX; private bufs = new Map<string, Promise<AudioBuffer | null>>();
  private queue: Line[] = []; private now: Line | null = null; private turn = 0; private speed = 1; private playing: AudioBufferSourceNode[] = []; private room: GainNode | null = null; private line: GainNode | null = null; private ends = 0; private later = 0; private fs = new Set<() => void>()
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell(s = this.state) { this.state = s; for (const f of this.fs) f() }
  constructor() { for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, () => { if (this.on && this.ctx?.state !== 'running') this.wake() }, true) }

  /** Browsers only allow sound after a tap or key press, so this runs on each one until audio is going. */
  private wake() {
    try { this.ctx ??= new AudioContext({ sampleRate: 24_000 }) } catch { return this.tell('failed') }
    try { const a = (navigator as { audioSession?: { type: string } }).audioSession; if (a) a.type = 'playback' } catch { /* older phones */ } // iPhones otherwise mute the page with the ring switch
    const c = this.ctx; this.room ??= hall(c); c.onstatechange = () => { this.settle(); if (c.state === 'running') void this.next() }
    void c.resume().then(() => this.load()).catch(() => {})
  }
  private settle() { this.tell(this.ctx?.state === 'running' ? 'ready' : 'tap') }
  /** Gets the clips every auction starts with, ahead of the first player. */
  load() { if (!this.ctx) return this.settle(); if (this.state !== 'failed') this.settle(); void Promise.all(['common', 'p1', 'p2'].map(f => this.file(f))).then(() => this.fetchAll()) }
  private url(f: string) { return `${base}${f}.mp3?v=${this.index.v}` }
  private file(f: string): Promise<AudioBuffer | null> {
    let b = this.bufs.get(f)
    if (!b) {
      b = this.fetch(f).catch(() => { this.bufs.delete(f); this.tell('failed'); return null })
      this.bufs.set(f, b)
      const sets = [...this.bufs.keys()].filter(k => k !== 'common' && !/^p\d$/.test(k)); if (sets.length > 3) this.bufs.delete(sets[0]!) // decoded audio is large, so keep only recent sets
    }
    return b
  }
  /** A copy kept from an older version is the wrong length, so it is fetched afresh. Dropped connections are retried. */
  private async fetch(f: string): Promise<AudioBuffer> {
    for (let i = 0; ; i++) try {
      let raw = packed(f + '.mp3'); if (!raw) { const r = await fetch(this.url(f), i ? { cache: 'reload' } : undefined); if (!r.ok) throw new Error(String(r.status)); raw = await r.arrayBuffer() }
      const b = await this.ctx!.decodeAudioData(raw); if (b.duration < ENDS[f]! - 0.05 || b.duration > ENDS[f]! + 0.5) throw new Error('out of date')
      if (this.state === 'failed') this.settle(); return b
    } catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, [0, 1000, 3000][i])) }
  }
  /** Downloads the remaining sets quietly so the installed app has them offline. */
  private async fetchAll() { if (EMBED || !navigator.serviceWorker?.controller || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return; for (const f of this.index.files) { if (!this.on) return; await fetch(this.url(f)).then(r => r.blob()).catch(() => {}) } }

  set(v: boolean) { this.on = v; pref.set('commentary', v ? null : '0'); if (v) { this.wake(); void this.load(); this.say([switchedOn()], 1) } else this.stop(); this.tell() }
  level(v: number) { this.volume = v; pref.set('voiceVolume', String(v)); if (this.room) this.room.gain.value = 0.9 * v; this.tell() }
  /** Fetches and decodes what the next few lines need, while the introduction plays. */
  warm(base: number, set: string) { if (this.on && this.ctx?.state === 'running') for (const f of ['common', base < 200 ? 'p1' : 'p2', base < 200 ? 'p2' : 'p3', set]) if (this.index.files.includes(f)) void this.file(f) }
  /** Always the current price: a new bid replaces anything waiting and cuts off the call it has overtaken. */
  say(lines: Line[], speed: number) {
    this.speed = speed
    if (!this.on || speed > 4) return
    if (mobileApp && this.ctx?.state !== 'running') this.wake() // the apps may play sound without a tap first
    void this.load()
    for (const l of lines) {
      clearTimeout(this.later)
      const r = RANK[l.kind]
      if (l.kind === 'intro') this.queue = [] // bidding opens on time, so an introduction never waits
      this.queue = this.queue.filter(q => RANK[q.kind] > r || (r >= 2 && RANK[q.kind] >= 2 && q.kind !== l.kind))
      if (l.kind === 'pass' && (this.now || this.queue.length)) continue
      this.queue.push(l)
      const cur = this.now
      const stale = !!cur && r === 1 && RANK[cur.kind] <= 1 && !!this.ctx && this.ends - this.ctx.currentTime > 0.15
      if (cur && (stale || l.kind === 'intro' || (r >= 2 && (RANK[cur.kind] < 2 || (cur.kind === 'intro' && l.kind !== 'event'))))) this.cut()
    }
    void this.next()
  }
  stop() { this.queue = []; this.cut() }
  private cut() {
    this.turn++; this.now = null; clearTimeout(this.later)
    const t = this.ctx?.currentTime ?? 0; if (this.line) { this.line.gain.setValueAtTime(1, t); this.line.gain.linearRampToValueAtTime(0, t + 0.03) } // a quick fade, so an interrupted word never clicks
    for (const s of this.playing) { s.onended = null; try { s.stop(t + 0.04) } catch { /* not started */ } }
    this.playing = []; synth?.cancel()
  }

  private find(p: Part): string[] | null { for (const opt of p.clip.split('|')) { const ids = opt.split('+'); if (opt && ids.every(i => this.index.clips[i])) return ids } return null }
  private async next() {
    if (this.now || !this.queue.length || !this.on) return
    if (this.ctx?.state !== 'running') { this.queue = this.queue.slice(-1); return }
    const l = (this.now = this.queue.shift()!), turn = ++this.turn, all = this.speed > 1 ? l.brief : l.parts
    if (l.kind === 'intro' && !this.find(all[0]!) && synth?.getVoices().length) return this.device(this.words(l), turn)
    const parts = all.filter(p => this.find(p)), found = parts.map(p => this.find(p)) // an uploaded name is left out rather than read in another voice
    const ids = found.flatMap(f => f ?? []), rests = found.flatMap((f, i) => (f ?? []).map((_, j) => j === f!.length - 1 ? (parts[i]!.pause ?? 0) / 1000 : 0)), clips = ids.map(i => this.index.clips[i]!), files = [...new Set(clips.map(c => c[0]))], got = await Promise.all(files.map(f => this.file(f)))
    if (turn !== this.turn) return
    this.tell()
    // Closer together as the bidding heats up. Speed barely changes, because it would move her pitch too.
    const rate = [1, 1, 1.01][l.heat]! * (this.speed > 1 ? 1.12 : 1) * (0.995 + Math.random() * 0.01), gap = [0.05, 0.02, -0.02][l.heat]!, c = this.ctx, out = (this.line = c.createGain()); out.connect(this.room!)
    let at = c.currentTime + 0.01
    this.playing = clips.flatMap(([f, start, secs], i) => { const b = got[files.indexOf(f)]; if (!b) return []; const n = c.createBufferSource(); n.buffer = b; n.playbackRate.value = rate; n.connect(out); n.start(at, Math.max(0, start - 0.02), secs + 0.06); at += secs / rate + (rests[i] ? rests[i]! / this.speed : gap); return [n] })
    this.ends = at
    const end = () => {
      if (turn !== this.turn) return
      this.now = null; this.playing = []
      const more = l.then; if (more && this.speed === 1 && !this.queue.length) this.later = window.setTimeout(() => { if (!this.now && !this.queue.length && this.on) { this.queue.push({ ...l, parts: more, brief: more, then: undefined }); void this.next() } }, [900 + Math.random() * 900, 450 + Math.random() * 300, 80][l.heat])
      void this.next()
    }
    if (this.playing.length) this.playing.at(-1)!.onended = end; else end()
  }
  private words(l: Line) { return (this.speed > 1 ? l.brief : l.parts).map(p => p.text).join(' ') }
  private device(text: string, turn: number) {
    const done = () => { if (turn !== this.turn) return; clearTimeout(guard); this.now = null; void this.next() }, guard = setTimeout(() => { if (turn === this.turn) { this.cut(); void this.next() } }, 3000 + text.length * 110) // some browsers never report the end
    if (!synth) return done()
    const u = new SpeechSynthesisUtterance(text), vs = synth.getVoices(), v = ['en-IN', 'en-GB', 'en'].map(c => vs.find(x => x.lang.replace('_', '-').startsWith(c))).find(Boolean)
    if (v) u.voice = v
    u.lang = v?.lang ?? 'en-IN'; u.rate = this.speed > 1 ? 1.35 : 1.08; u.onend = done; u.onerror = done; synth.speak(u)
  }
}
export const voice = new Voice()
