import { applyPatch, type OfficialData, type Outcome, type Patch, type Records, type TeamId } from '@auction/engine'
import { Far, officialPool, type Session } from './session.ts'
import { claude, sleep, unpack, type Room, type RoomMsg } from './share.ts'

/** Watches an auction shared from the artifact. It can ask for the picture again and nothing else. */
export class RoomWatch extends Far implements Session {
  kind = 'remote' as const
  /** Host clock minus this one. Used for speech only. */ private skew = 0; override now() { return Date.now() + this.skew }
  waiting = 'Looking for the auction.'; listeners: () => void = () => {}
  private room: Room | null = null; private off: (() => void)[] = []; private next = 0; private whole = false; private asks = 0; private parts: string[] = []; private rec: Records | null = null; private dead = false; private heard = 0; private watchdog: ReturnType<typeof setInterval>; private d: OfficialData; private work: Promise<unknown> = Promise.resolve()
  constructor(d: OfficialData, code: string) { super(); this.d = d; this.watchdog = setInterval(() => this.check(), 1000); void this.open(code) }
  private say(w: string) { this.waiting = w; this.listeners() }
  private async open(code: string) {
    try {
      const room = await claude?.use('room'); if (!room) return this.say('Live viewing is not available here. Open the link on claude.ai while signed in to an account that can see this portal.')
      const r = await room.join('watch-' + code); if (this.dead) return void r.leave()
      this.room = r; this.off.push(r.on('feed', m => { this.work = this.work.then(() => this.hear(m.data)).catch(() => this.again()) }, () => { if (this.snap) this.emit({ conn: 'closed', closed: 'The connection to this auction ended.' }) }))
      this.say('Waiting for the host. The auction appears here as soon as they are live. If nothing happens, check the code or link.')
    } catch { this.say('This auction could not be opened. Reload the page to try again.') }
  }
  private again() { this.whole = false; void this.room?.presence({ need: ++this.asks }).catch(() => {}) }
  private check() { if (!this.snap || this.snap.conn === 'closed' || this.snap.view.core.phase === 'ended') return; const quiet = Date.now() - this.heard > 7000 && this.snap.view.clock.running && !this.snap.view.core.paused; if (quiet !== (this.snap.conn === 'reconnecting')) { this.emit({ conn: quiet ? 'reconnecting' : 'online' }); if (quiet) this.again() } }
  private async hear(raw: unknown) {
    const m = raw as { n: number; i: number; of: number; d: string }; if (!m || typeof m.d !== 'string') return
    if (m.i === 0) { if (this.whole && m.n !== this.next) this.again(); this.next = m.n; this.parts = [] }
    if (m.n !== this.next || m.i !== this.parts.length) return this.again()
    this.parts.push(m.d); if (m.i < m.of - 1) return
    this.next = m.n + 1; const x = (await unpack(this.parts.join(''))) as RoomMsg; this.heard = Date.now()
    if (x.t === 'full') {
      const pool = officialPool(this.d, x.players); this.whole = true; this.skew = x.now ? x.now - Date.now() : 0; this.setClock(x.view.clock, Date.now())
      this.snap = { view: x.view, info: Object.fromEntries(pool.players.map(p => [p.id, p])), players: pool.players, sets: pool.sets, teams: pool.teams, me: { id: 'viewer', team: null as TeamId | null, host: false, spectator: true }, room: null, conn: 'online', closed: '' }
      this.emit({}); return this.listeners()
    }
    if (x.t === 'records') { this.rec = x.records; return }
    if (x.t === 'stop') { if (this.snap) this.emit({ conn: 'closed', closed: 'The host stopped sharing this auction.' }); return this.say('The host stopped sharing this auction.') }
    if (!this.whole || !this.snap) return
    if (x.t === 'part') { const p = x.p as Patch; if (p.clock) this.setClock(p.clock, Date.now()); this.emit({ view: applyPatch(this.snap.view, p), conn: 'online' }) } else this.setClock(x.clock, Date.now())
  }
  async act(): Promise<Outcome> { return { ok: false, error: 'Viewers can watch but not take part.' } }
  async ask(): Promise<Outcome> { return this.act() }
  async records() { for (let i = 0; i < 40 && !this.rec; i++) { if (i === 12) this.again(); await sleep(250) } if (!this.rec) throw new Error('The results have not arrived from the host yet.'); return this.rec }
  close() { this.dead = true; clearInterval(this.watchdog); for (const f of this.off) f(); void this.room?.leave().catch(() => {}) }
}
