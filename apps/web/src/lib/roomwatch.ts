import { applyPatch, type Intent, type OfficialData, type Outcome, type Patch, type Records, type TeamId } from '@auction/engine'
import { sign, tagOf, type Card } from './desk.ts'
import { Far, officialPool, type Session, type Snap } from './session.ts'
import { claude, sleep, unpack, type Room, type RoomMsg } from './share.ts'

/**
 * Follows an auction shared from the artifact. A viewer can ask for the picture again and nothing else.
 * With the auctioneer's key it also sends requests, which the host's browser checks and carries out.
 */
export interface Chair { key: string; name: string }
export class RoomWatch extends Far implements Session {
  kind = 'remote' as const
  /** Host clock minus this one. Used for speech only. */ private skew = 0; override now() { return Date.now() + this.skew }
  waiting = 'Looking for the auction.'; listeners: () => void = () => {}
  private room: Room | null = null; private off: (() => void)[] = []; private next = 0; private whole = false; private asks = 0; private parts: string[] = []; private rec: Records | null = null; private dead = false; private heard = 0; private watchdog: ReturnType<typeof setInterval>; private d: OfficialData; private work: Promise<unknown> = Promise.resolve()
  private chair?: Chair; private code: string; private id = Math.random().toString(36).slice(2) + Date.now().toString(36); private born = Date.now(); private n = 0; private card: Card | null = null; private seated = false; private on = false; private turn: Promise<unknown> = Promise.resolve(); private wait: ((r: { ok: boolean; error?: string; confirm?: boolean }) => void) | null = null
  constructor(d: OfficialData, code: string, chair?: Chair) { super(); this.d = d; this.code = code; this.chair = chair; this.watchdog = setInterval(() => this.check(), 1000); void this.open(code) }
  private say(w: string) { this.waiting = w; this.listeners() }
  private async open(code: string) {
    try {
      const room = await claude?.use('room'); if (!room) return this.say('Live viewing is not available here. Open the link on claude.ai while signed in to an account that can see this portal.')
      const r = await room.join('watch-' + code); if (this.dead) return void r.leave()
      this.room = r; this.off.push(r.on('feed', m => { this.work = this.work.then(() => this.hear(m.data)).catch(() => this.again()) }, () => { if (this.snap) this.emit({ conn: 'closed', closed: 'The connection to this auction ended.' }) }))
      if (this.chair) await this.show('')
      this.say('Waiting for the host. The auction appears here as soon as they are live. If nothing happens, check the code or link.')
    } catch { this.say('This auction could not be opened. Reload the page to try again.') }
  }
  private again() { this.whole = false; this.asks++; void this.present() }
  private present() { return this.room?.presence({ need: this.asks, ...(this.card && { desk: this.card }) }).catch(() => {}) }
  private async show(m: string, r = 0) { this.card = await sign(this.chair!.key, this.code, { id: this.id, at: this.born, name: this.chair!.name, n: this.n, r, m }); await this.present() }
  private me(): Snap['me'] { return this.chair ? { id: 'auctioneer', team: null, host: this.seated && this.on, spectator: false, auctioneer: true } : { id: 'viewer', team: null as TeamId | null, host: false, spectator: true } }
  private quit(why: string) { this.waiting = why; if (this.snap) this.emit({ conn: 'closed', closed: why }); this.listeners() }
  /** The host's word on who the auctioneer is. */
  private async told(x: Extract<RoomMsg, { t: 'desk' }>) {
    if (!this.chair) return
    if (x.tag !== (await tagOf(this.chair.key))) return this.quit('The host replaced this auctioneer link. Ask them for the new one.')
    if (x.id === this.id) this.seated = true; else if (this.seated && x.id) { this.seated = false; return this.quit('The auctioneer screen was opened somewhere else.') }
    this.on = x.on; if (this.snap) this.emit({ me: this.me() })
  }
  private check() { if (!this.snap || this.snap.conn === 'closed' || this.snap.view.core.phase === 'ended') return; const quiet = Date.now() - this.heard > 7000 && this.snap.view.clock.running && !this.snap.view.core.paused; if (quiet !== (this.snap.conn === 'reconnecting')) { this.emit({ conn: quiet ? 'reconnecting' : 'online' }); if (quiet) this.again() } }
  private async hear(raw: unknown) {
    const m = raw as { n: number; i: number; of: number; d: string }; if (!m || typeof m.d !== 'string') return
    if (m.i === 0) { if (this.whole && m.n !== this.next) this.again(); this.next = m.n; this.parts = [] }
    if (m.n !== this.next || m.i !== this.parts.length) return this.again()
    this.parts.push(m.d); if (m.i < m.of - 1) return
    this.next = m.n + 1; const x = (await unpack(this.parts.join(''))) as RoomMsg; this.heard = Date.now()
    if (x.t === 'full') {
      const pool = officialPool(this.d, x.players); this.whole = true; this.skew = x.now ? x.now - Date.now() : 0; this.setClock(x.view.clock, Date.now())
      this.snap = { view: x.view, info: Object.fromEntries(pool.players.map(p => [p.id, p])), players: pool.players, sets: pool.sets, teams: pool.teams, me: this.me(), room: null, conn: 'online', closed: '' }
      this.emit({}); return this.listeners()
    }
    if (x.t === 'records') { this.rec = x.records; return }
    if (x.t === 'stop') { if (this.snap) this.emit({ conn: 'closed', closed: 'The host stopped sharing this auction.' }); return this.say('The host stopped sharing this auction.') }
    if (x.t === 'desk') return this.told(x)
    if (x.t === 'desk-ack') { if (x.id === this.id && x.n === this.n) this.wait?.(x); return }
    if (!this.whole || !this.snap) return
    if (x.t === 'part') { const p = x.p as Patch; if (p.clock) this.setClock(p.clock, Date.now()); this.emit({ view: applyPatch(this.snap.view, p), conn: 'online' }) } else this.setClock(x.clock, Date.now())
  }
  act(i: Intent): Promise<Outcome> {
    if (!this.chair) return Promise.resolve({ ok: false, error: 'Viewers can watch but not take part.' })
    const go = this.turn.then(() => this.request(i)); this.turn = go.catch(() => {}); return go
  }
  /** One request at a time. It is repeated until the host answers, and the host carries it out once however often it arrives. */
  private async request(i: Intent): Promise<Outcome> {
    const m = JSON.stringify(i); if (JSON.stringify(m).length > 3500) return { ok: false, error: 'That list is too long to send from here. Ask the host to do this step.' }
    this.n++; const got = new Promise<Outcome>(ok => { this.wait = r => ok(r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Refused.', confirm: r.confirm }) })
    for (let r = 0; r < 4 && !this.dead; r++) { await this.show(m, r); const x = await Promise.race([got, sleep(2500).then(() => null)]); if (x) { this.wait = null; return x } }
    this.wait = null; return { ok: false, error: 'The host did not answer. Their page has to stay open.' }
  }
  async ask(): Promise<Outcome> { return { ok: false, error: 'Only the host can do that.' } }
  async records() { for (let i = 0; i < 40 && !this.rec; i++) { if (i === 12) this.again(); await sleep(250) } if (!this.rec) throw new Error('The results have not arrived from the host yet.'); return this.rec }
  close() { this.dead = true; clearInterval(this.watchdog); for (const f of this.off) f(); void this.room?.leave().catch(() => {}) }
}
