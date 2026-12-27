import { gzipSync } from 'node:zlib'
import type { WebSocket } from 'ws'
import type { ServerMsg } from './protocol.ts'

/** What an audience needs from the auction it watches. */
export interface Stage { /** The whole picture, or null while there is nothing to show yet. */ init(): ServerMsg | null; /** The number watching changed. */ counted(): void }
export type Page = { body: Buffer; zip: Buffer }
const SLICE = 1000, SLOW = 512 * 1024, STATE_MS = 900

/**
 * Everyone watching one auction, with no limit on how many.
 *
 * Live connections: each update is turned into bytes once and handed to every viewer in slices, so a large audience never holds up
 * the bidding. A viewer on a slow line is skipped and then given the whole picture once their line clears, so memory stays flat.
 *
 * Cached pages: `state()` is one small answer for the whole audience, rebuilt at most once a second. It is the same for everybody, so
 * a content network in front of the server can answer for it, and the audience can grow without the server doing more work.
 */
export class Audience {
  private seen = new Map<WebSocket, number>(); private frames: { n: number; b: Buffer }[] = []; private n = 0; private busy = false; private timer: ReturnType<typeof setTimeout> | null = null
  private first: { n: number; at: number; b: Buffer } | null = null; private page: { at: number; n: number; p: Page } | null = null; private asks: number[] = []; private s: Stage
  constructor(s: Stage) { this.s = s }
  /** Live connections, plus those on cached pages as far as this server can see them (one request a second each). */
  get size() { return this.seen.size + this.polling }
  get polling() { const from = Date.now() - 5000; while (this.asks.length && this.asks[0]! < from) this.asks.shift(); return Math.round(this.asks.length / 5) }
  has(ws: WebSocket) { return this.seen.has(ws) }
  private put(ws: WebSocket, b: Buffer) { if (ws.readyState === 1) ws.send(b, { binary: false }) }
  private hello(): Buffer | null { const now = Date.now(); if (this.first && this.first.n === this.n && now - this.first.at < 250) return this.first.b; const m = this.s.init(); if (!m) return null; this.first = { n: this.n, at: now, b: Buffer.from(JSON.stringify(m)) }; return this.first.b }
  add(ws: WebSocket) { const b = this.hello(); this.seen.set(ws, this.n); if (b) this.put(ws, b); this.count() }
  remove(ws: WebSocket) { if (!this.seen.delete(ws)) return false; this.count(); return true }
  /** Sends one update to everyone, in order. */
  cast(m: ServerMsg) { this.n++; if (!this.seen.size) return; this.frames.push({ n: this.n, b: Buffer.from(JSON.stringify(m)) }); if (!this.busy) { this.busy = true; this.pump() } }
  /** Starts everyone from the whole picture again. */
  restart() { const m = this.s.init(); if (m) this.cast(m) }
  private pump() {
    const f = this.frames.shift(); if (!f) { this.busy = false; return }
    const it = this.seen.entries(), slice = () => {
      for (let i = 0; i < SLICE; i++) {
        const x = it.next(); if (x.done) return this.frames.length ? void setImmediate(() => this.pump()) : void (this.busy = false)
        const [ws, at] = x.value; if (at >= f.n) continue // joined after this happened, so they already have it
        if (at < 0) { if (ws.bufferedAmount < SLOW / 8) { const b = this.hello(); if (b) { this.seen.set(ws, this.n); this.put(ws, b) } } continue }
        if (ws.bufferedAmount > SLOW) { this.seen.set(ws, -1); continue }
        this.put(ws, f.b)
      }
      setImmediate(slice)
    }
    slice()
  }
  /** The head count goes out at most once a second, however many people arrive at once. */
  private count() { this.timer ??= setTimeout(() => { this.timer = null; this.s.counted() }, 1000) }
  /** The picture for viewers without a live connection. */
  state(): Page | null {
    const now = Date.now(); if (!this.asks.length) this.count(); this.asks.push(now); if (this.asks.length > 200_000) this.asks.splice(0, 100_000)
    if (this.page && now - this.page.at < STATE_MS) return this.page.p
    const m = this.s.init(); if (!m) return null
    this.page = { at: now, n: this.n, p: pageOf(m) }; return this.page.p
  }
  /** Ends the link for everyone using it. */
  drop(reason: string) { const b = Buffer.from(JSON.stringify({ t: 'bye', reason })); for (const ws of this.seen.keys()) { this.put(ws, b); ws.close(4003) } this.seen.clear(); this.frames = []; this.page = null; this.count() }
  close(code = 1012) { if (this.timer) clearTimeout(this.timer); this.frames = []; for (const ws of this.seen.keys()) ws.close(code) }
}
export const pageOf = (v: unknown): Page => { const body = Buffer.from(JSON.stringify(v)); return { body, zip: gzipSync(body) } }
