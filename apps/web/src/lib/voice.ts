import { plan, switchedOn, type Clips, type Line } from '@auction/engine/commentary'
import type { Say } from '@auction/engine/caller'
import { EMBED, mobileApp, packed, pref } from './platform.ts'

/**
 * Plays the lines the auction sends (packages/engine/src/caller.ts). It never chooses words, so everybody hears the same call.
 * Speaks commentary from recordings that ship with the app, so it works on devices with no voice of their own.
 * The list of clips is built into the page, so it always belongs to the code using it, and every recording is checked against it.
 * The device's own voice is used for one thing only: introducing an uploaded player whose name was never recorded.
 */
declare const __VOICE_INDEX__: Index
const INDEX = __VOICE_INDEX__
const ENDS: Record<string, number> = {}; for (const [f, start, secs] of Object.values(INDEX.clips)) ENDS[f] = Math.max(ENDS[f] ?? 0, start + secs)
interface Index { v: string; files: string[]; clips: Clips }
export type VoiceState = 'loading' | 'tap' | 'ready' | 'failed'
const base = new URL(EMBED ? 'commentary/' : '/commentary/', document.baseURI).href
const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis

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
  private queue: Say[] = []; private now: Say | null = null; private turn = 0; private missed: { say: Say; t: number } | null = null; private playing: AudioBufferSourceNode[] = []; private room: GainNode | null = null; private line: GainNode | null = null; private fs = new Set<() => void>()
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell(s = this.state) { this.state = s; for (const f of this.fs) f() }
  constructor() { for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, () => { if (this.on && this.ctx?.state !== 'running') this.wake() }, true) }

  /** Browsers only allow sound after a tap or key press, so this runs on each one until audio is going. */
  private wake() {
    try { this.ctx ??= new AudioContext({ sampleRate: 24_000 }) } catch { return this.tell('failed') }
    try { const a = (navigator as { audioSession?: { type: string } }).audioSession; if (a) a.type = 'playback' } catch { /* older phones */ } // iPhones otherwise mute the page with the ring switch
    const c = this.ctx; this.room ??= hall(c); c.onstatechange = () => { this.settle(); if (c.state === 'running') this.catchUp() }
    void c.resume().then(() => this.load()).catch(() => {})
  }
  private settle() { this.tell(this.ctx?.state === 'running' ? 'ready' : 'tap') }
  /** Gets the clips every auction starts with, ahead of the first player. */
  load() { if (!this.ctx) return this.settle(); if (this.state !== 'failed') this.settle(); void Promise.all(['common', 'p1', 'p2'].map(f => this.file(f))).then(() => this.file('talk')).then(() => this.fetchAll()) }
  private url(f: string) { return `${base}${f}.mp3?v=${this.index.v}` }
  private file(f: string): Promise<AudioBuffer | null> {
    let b = this.bufs.get(f)
    if (!b) {
      b = this.fetch(f).catch(() => { this.bufs.delete(f); this.tell('failed'); return null })
      this.bufs.set(f, b)
      const sets = [...this.bufs.keys()].filter(k => !/^(common|talk|p\d)$/.test(k)); if (sets.length > 3) this.bufs.delete(sets[0]!) // decoded audio is large, so keep only recent sets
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

  set(v: boolean) { this.on = v; pref.set('commentary', v ? null : '0'); if (v) { this.wake(); void this.load(); const l: Line = switchedOn(); this.hear({ ...l, n: 0, speed: 1, at: 0, ms: 900, cut: true }) } else this.stop(); this.tell() }
  level(v: number) { this.volume = v; pref.set('voiceVolume', String(v)); if (this.room) this.room.gain.value = 0.9 * v; this.tell() }
  /** Has the opening welcome ready before the host starts. */
  prepare() { if (this.on && this.ctx?.state === 'running') void this.file('welcome') }
  /** Fetches and decodes what the next few lines need, while the introduction plays. */
  warm(base: number, set: string) { if (this.on && this.ctx?.state === 'running') for (const f of ['common', 'talk', base < 200 ? 'p1' : 'p2', base < 200 ? 'p2' : 'p3', set]) if (this.index.files.includes(f)) void this.file(f) }
  /** Whether the hammer call is still being heard on this device. */
  get hammering() { return this.now?.kind === 'result' || this.queue.some(q => q.kind === 'result') }
  /** Plays a line as sent. `skip` is how much of it has already gone by, for people who join in the middle. */
  hear(say: Say, skip = 0) {
    if (skip < 500) skip = 0 // barely begun, so it is heard whole
    if (!this.on || say.speed > 4) return
    if (mobileApp && this.ctx?.state !== 'running') this.wake() // the apps may play sound without a tap first
    void this.load()
    if (this.ctx?.state !== 'running') { this.missed = { say, t: performance.now() - skip }; return }
    if (say.cut) this.stop()
    this.queue = [...this.queue.filter(q => q.kind === 'result'), say]; void this.next(skip)
  }
  /** Sound has just been allowed: joins the line in progress at the right moment. */
  private catchUp() { const m = this.missed; this.missed = null; if (!m || !this.on) return; const gone = performance.now() - m.t; if (gone < m.say.ms - 300) this.hear({ ...m.say, cut: true }, gone) }
  /** Bids and calls stop at once. The hammer call is always finished. */
  pause() { if (this.now?.kind === 'result') this.queue = []; else this.stop() }
  stop() { this.queue = []; this.missed = null; if (this.now) this.cut() }
  private cut() {
    this.turn++; this.now = null
    const t = this.ctx?.currentTime ?? 0; if (this.line) { this.line.gain.setValueAtTime(1, t); this.line.gain.linearRampToValueAtTime(0, t + 0.03) } // a quick fade, so an interrupted word never clicks
    for (const s of this.playing) { s.onended = null; try { s.stop(t + 0.04) } catch { /* not started */ } }
    this.playing = []; synth?.cancel()
  }

  private async next(skip = 0) {
    if (this.now || !this.queue.length || !this.on || this.ctx?.state !== 'running') return
    const l = (this.now = this.queue.shift()!), turn = ++this.turn, all = plan(l.parts, l, l.speed, this.index.clips)
    if ((l.kind === 'intro' || l.kind === 'result') && !all.clips.length) return synth?.getVoices().length ? this.device(l.text, turn, l.speed) : this.done(turn)
    const files = [...new Set(all.clips.map(c => this.index.clips[c.id]![0]))], got = await Promise.all(files.map(f => this.file(f)))
    if (turn !== this.turn) return
    this.tell()
    const c = this.ctx, out = (this.line = c.createGain()), t0 = c.currentTime + 0.01 - skip / 1000; out.connect(this.room!)
    this.playing = all.clips.flatMap(({ id, at }) => {
      const [f, start, secs] = this.index.clips[id]!, b = got[files.indexOf(f)], late = c.currentTime - (t0 + at), gone = late > 0.05 ? late * all.rate : 0; if (!b || gone > secs - 0.1) return []
      const n = c.createBufferSource(); n.buffer = b; n.playbackRate.value = all.rate; n.connect(out); n.start(Math.max(c.currentTime, t0 + at), Math.max(0, start - 0.02) + gone, secs + 0.06 - gone); return [n]
    })
    if (this.playing.length) this.playing.at(-1)!.onended = () => this.done(turn); else this.done(turn)
  }
  private done(turn: number) { if (turn !== this.turn) return; this.now = null; this.playing = []; void this.next() }
  private device(text: string, turn: number, speed: number) {
    const done = () => { if (turn !== this.turn) return; clearTimeout(guard); this.done(turn) }, guard = setTimeout(() => { if (turn === this.turn) { this.cut(); void this.next() } }, 3000 + text.length * 110) // some browsers never report the end
    const u = new SpeechSynthesisUtterance(text), vs = synth!.getVoices(), v = ['en-IN', 'en-GB', 'en'].map(c => vs.find(x => x.lang.replace('_', '-').startsWith(c))).find(Boolean)
    if (v) u.voice = v
    u.lang = v?.lang ?? 'en-IN'; u.rate = speed > 1 ? 1.35 : 1.08; u.onend = done; u.onerror = done; synth!.speak(u)
  }
}
export const voice = new Voice()
