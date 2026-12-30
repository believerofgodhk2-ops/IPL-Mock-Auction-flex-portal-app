import { pref } from './platform.ts'
import { render } from './taps.ts'
let ctx: AudioContext | null = null
export const sound = {
  on: pref.get('sound') !== '0', volume: Number(pref.get('soundVolume') ?? 1),
  level(v: number) { this.volume = v; pref.set('soundVolume', String(v)) },
  set(v: boolean) { this.on = v; pref.set('sound', v ? null : '0'); if (v) { ctx ??= new AudioContext(); void ctx.resume(); this.tick() } },
  tone(f: number, at: number, len: number, type: OscillatorType = 'sine', vol = 0.15) {
    if (!this.on || !this.volume) return
    vol *= this.volume
    try { ctx ??= new AudioContext(); if (ctx.state !== 'running') void ctx.resume(); const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len) } catch { /* the browser refused audio */ }
  },
  tick() { this.tone(1100, 0, 0.05, 'square', 0.05) },
  /** Timed to the picture: the hammer lands at 0.44 seconds for SOLD and 0.5 for UNSOLD, which falls at 1.26 (ui/finale.tsx). */
  gavel(at = 0.44) { if (!this.on || !this.volume) return; try { const c = (ctx ??= new AudioContext()); if (c.state !== 'running') void c.resume(); const x = render('strike', c.sampleRate), b = c.createBuffer(1, x.length, c.sampleRate), n = c.createBufferSource(), g = c.createGain(); b.getChannelData(0).set(x); n.buffer = b; g.gain.value = 0.85 * this.volume; n.connect(g).connect(c.destination); n.start(c.currentTime + at) } catch { /* the browser refused audio */ } },
  sold() { this.gavel(); [523, 659, 784, 1047, 1319].forEach((f, i) => { this.tone(f, 0.94 + i * 0.11, 0.45, 'triangle', 0.14); this.tone(f / 2, 0.94 + i * 0.11, 0.6, 'sine', 0.08) }) },
  unsold() { this.gavel(0.5); for (const [i, t] of [0.3, 0.46, 0.62].entries()) this.tone(320 - i * 50, t, 0.05, 'square', 0.05); this.tone(58, 1.26, 1.4, 'sine', 0.6); this.tone(110, 1.26, 0.3, 'triangle', 0.4); this.tone(147, 1.74, 1.3, 'sine', 0.1); this.tone(110, 2.34, 1.8, 'sine', 0.1) },
}
