import type { OfficialData, Outcome, Records } from '@auction/engine'
import type { ServerMsg } from '../../../../packages/server/src/protocol.ts'
import { SERVER } from './platform.ts'
import { Far, officialPool, type Session } from './session.ts'

type Init = Extract<ServerMsg, { t: 'init' }>
const at = (code: string, what: string, token: string) => `${SERVER}/api/watch/${code}/${what}?token=${encodeURIComponent(token)}`
/** Finished results, from an answer that is the same for the whole audience. */
export async function watchResults(code: string, token: string): Promise<Records> { for (let i = 0; i < 8; i++) { const r = await fetch(at(code, 'results', token)).catch(() => null); if (r?.ok) return r.json() as Promise<Records>; await new Promise(f => setTimeout(f, 700 + Math.random() * 600)) } throw new Error('The results have not arrived yet. Try again in a moment.') }

/**
 * Watches through a small page fetched once a second in place of a live connection. Used when an auction has more viewers than the
 * server holds live connections for, or when a network blocks them. The page is the same for everyone, so a content network can
 * serve it to an audience of any size. It runs about a second behind.
 */
export class PollWatch extends Far implements Session {
  kind = 'remote' as const; override lag = 1600
  pendingConn: 'connecting' | 'reconnecting' = 'connecting'; ended = ''; listeners: () => void = () => {}
  private dead = false; private last = ''; private fails = 0; private synced = false; private code: string; private token: string; private d: OfficialData
  constructor(code: string, token: string, d: OfficialData) { super(); this.code = code; this.token = token; this.d = d; void this.run() }
  private async run() {
    while (!this.dead) {
      const wait = await this.once(); if (this.dead) return
      await new Promise(r => setTimeout(r, wait * (0.85 + Math.random() * 0.3))) // spread out, so an audience never asks all at once
    }
  }
  private async once(): Promise<number> {
    let r: Response; try { r = await fetch(at(this.code, 'state', this.token), { signal: AbortSignal.timeout(8000) }) } catch { return this.lost() }
    if (r.status === 403 || r.status === 410) { this.end(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'This viewer link no longer works.'); return 0 }
    if (!r.ok) return this.lost()
    let m: Init; try { m = (await r.json()) as Init } catch { return this.lost() }
    this.fails = 0
    // The answer may have waited in a cache. The freshest one seen so far gives the best reading of the server's clock.
    const lead = m.now - Date.now(); if (!this.synced || lead > this.offset) { this.synced = true; this.offset = lead }
    if (!this.snap) {
      const pool = m.pool ?? officialPool(this.d, null); this.setClock(m.view.clock, m.now)
      this.snap = { view: m.view, info: Object.fromEntries(pool.players.map(p => [p.id, p])), players: pool.players, sets: pool.sets, teams: pool.teams, me: { id: 'viewer', team: null, host: false, spectator: true }, room: m.room, conn: 'online', closed: '' }
      this.emit({}); this.listeners()
    } else {
      const { clock, ...rest } = m.view, key = JSON.stringify(rest); this.setClock(clock, m.now)
      if (key !== this.last || this.snap.conn !== 'online') this.emit({ view: m.view, room: m.room, conn: 'online' }); this.last = key
    }
    return m.view.core.phase === 'ended' ? 15_000 : m.view.core.phase === 'lobby' ? 2000 : 1000
  }
  private lost() { if (++this.fails > 2) { if (this.snap) this.emit({ conn: 'reconnecting' }); else { this.pendingConn = 'reconnecting'; this.listeners() } } return Math.min(8000, 1000 * this.fails) }
  private end(reason: string) { this.dead = true; this.ended = reason; if (this.snap) this.emit({ conn: 'closed', closed: reason }); this.listeners() }
  async act(): Promise<Outcome> { return { ok: false, error: 'Viewers can watch but not take part.' } }
  async ask(): Promise<Outcome> { return this.act() }
  records() { return watchResults(this.code, this.token) }
  close() { this.dead = true }
}
