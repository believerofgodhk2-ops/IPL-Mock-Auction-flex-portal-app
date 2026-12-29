import { pref } from './platform.ts'
let ctx: AudioContext | null = null
export const sound = {
  on: pref.get('sound') === '1', volume: Number(pref.get('soundVolume') ?? 1),
  level(v: number) { this.volume = v; pref.set('soundVolume', String(v)) },
  set(v: boolean) { this.on = v; pref.set('sound', v ? '1' : null); if (v) { ctx ??= new AudioContext(); void ctx.resume(); this.tick() } },
  tone(f: number, at: number, len: number, type: OscillatorType = 'sine', vol = 0.15) {
    if (!this.on || !this.volume) return
    vol *= this.volume
    try { ctx ??= new AudioContext(); if (ctx.state !== 'running') void ctx.resume(); const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len) } catch { /* the browser refused audio */ }
  },
  tick() { this.tone(1100, 0, 0.05, 'square', 0.05) },
  /** Timed to the picture: the hammer lands at 0.3 seconds for SOLD and 0.5 for UNSOLD, which falls at 0.86 (ui/finale.tsx). */
  gavel(at = 0.3) { this.tone(170, at, 0.12, 'triangle', 0.5); this.tone(70, at, 0.5, 'sine', 0.5); this.tone(120, at + 0.16, 0.2, 'triangle', 0.4) },
  sold() { this.gavel(); [523, 659, 784, 1047, 1319].forEach((f, i) => { this.tone(f, 0.55 + i * 0.11, 0.45, 'triangle', 0.14); this.tone(f / 2, 0.55 + i * 0.11, 0.6, 'sine', 0.08) }) },
  unsold() { this.gavel(0.5); for (const [i, t] of [0.3, 0.46, 0.62].entries()) this.tone(320 - i * 50, t, 0.05, 'square', 0.05); this.tone(58, 0.86, 1.4, 'sine', 0.6); this.tone(110, 0.86, 0.3, 'triangle', 0.4); this.tone(147, 1.34, 1.3, 'sine', 0.1); this.tone(110, 1.94, 1.8, 'sine', 0.1) },
}
