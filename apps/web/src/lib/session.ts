import { applyPatch, Auction, briefing, clockOf, makeView, recordsOf, type Actor, type AuctionState, type Briefing, type Config, type Franchise, type Intent, type OfficialData, type Outcome, type PlayerInfo, type PoolDef, type Records, type TeamId, type View } from '@auction/engine'
import { Caller } from '@auction/engine/caller'
import type { Clips } from '@auction/engine/commentary'
import { setsOf } from '@auction/engine/import'
import type { ClientMsg, RoomInfo, ServerMsg } from '../../../../packages/server/src/protocol.ts'
import { makeScout } from '../../../../packages/engine/src/ai.ts'
import { load, pref, save, wsUrl } from './platform.ts'
import { kept } from './keep.ts'
import { Share } from './share.ts'

declare const __VOICE_INDEX__: { clips: Clips }

export type Conn = 'connecting' | 'online' | 'reconnecting' | 'closed'
export interface Snap {
  view: View; info: Record<string, PlayerInfo>; players: PlayerInfo[]; sets: string[]; teams: Record<TeamId, Franchise>
  me: { team: TeamId | null; /** Has the host's controls right now. */ host: boolean; spectator: boolean; id: string; /** Runs the auction for the host. The controls come and go as the host decides. */ auctioneer?: boolean }; room: RoomInfo | null; conn: Conn; closed: string
}
type Bare<T> = T extends unknown ? Omit<T, 'id'> : never
export interface Session {
  kind: 'local' | 'remote'; snap: Snap | null
  subscribe(f: () => void): () => void
  act(i: Intent): Promise<Outcome>
  ask(m: Bare<ClientMsg>): Promise<Outcome & { url?: string }>
  records(): Promise<Records>
  remaining(): number
  /** Milliseconds until bidding opens on this player. */
  introLeft(): number
  /** The time by the clock of whoever runs the auction. */
  now(): number
  /** How far behind the auction this connection runs, in milliseconds. Zero for live ones. */
  lag: number
  /** Settles once a finished auction is in the history and anyone watching has been told. */
  settled?(): Promise<void>
  close(): void
}
export const loadOfficial = () => import('@auction/engine/official').then(m => m.default as unknown as OfficialData)
export const officialPool = (d: OfficialData, custom: PlayerInfo[] | null): PoolDef => custom ? { players: custom, sets: setsOf(custom), teams: d.teams } : { players: d.players, sets: d.sets, teams: d.teams }

/** Same scouting briefing the AI uses, computed from the visible state. */
let scoutKey: unknown, scout: ReturnType<typeof makeScout>
export function brief(s: Snap, team: TeamId): Briefing {
  if (scoutKey !== s.players) { scoutKey = s.players; scout = makeScout(s.players, s.teams) }
  return briefing(s.view as unknown as AuctionState, scout, team)
}

class Base { snap: Snap | null = null; private fs = new Set<() => void>(); subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }; protected emit(s: Partial<Snap>) { this.snap = { ...this.snap!, ...s }; for (const f of this.fs) f() } }

/** `at` is when it was saved. */
export interface SavedLocal { state: AuctionState; custom: PlayerInfo[] | null; team: TeamId | null; name: string; at?: number }
/** Where an auction is kept: before it starts, while it runs, and once it is over. Only a running one is offered on the home page. */
const slot = (s: AuctionState) => (s.phase === 'lobby' ? 'draft' : s.phase === 'ended' ? 'last' : 'current')
/** Finds the auction this tab was showing, exactly as it was when the page was refreshed. */
export async function reopen(): Promise<SavedLocal | undefined> { const x = kept.json<SavedLocal>('live'); kept.set('live', null); return x ?? load<SavedLocal>(kept.get('playing') ?? 'current') }
export interface HistoryItem { id: string; at: number; team: TeamId | null; pool: string; records: Records; purses: Record<TeamId, number>; custom: PlayerInfo[] | null }

export class LocalSession extends Base implements Session {
  kind = 'local' as const
  private a: Auction; private timer: ReturnType<typeof setInterval>; private last = performance.now(); private sig = ''; private actor: Actor; private filed = false; private over = 0
  readonly share: Share; private caller: Caller; private saving = 0; lag = 0
  /** This device's voice. The next player waits for it as well as for the script, in case it started late. */
  static voice = { on: () => false, busy: () => false }
  private custom: PlayerInfo[] | null; private team: TeamId | null; private name: string
  constructor(d: OfficialData, o: { config: Config; team: TeamId | null; name: string; custom: PlayerInfo[] | null } | SavedLocal, refreshed = false) {
    super()
    const pool = officialPool(d, o.custom)
    this.custom = o.custom; this.team = o.team; this.name = o.name || 'You'
    if ('state' in o) { this.a = new Auction(pool, o.state); if (!refreshed) this.a.pauseFor('Picked up where you left off. Resume when ready.') }
    else this.a = Auction.create(pool, o.config, o.team ? { [o.team]: 'human' } : {})
    this.actor = { host: true, team: o.team, name: this.name }
    this.filed = this.a.s.phase === 'ended'
    this.caller = new Caller(this.a, __VOICE_INDEX__.clips); this.caller.listening = () => LocalSession.voice.on() || this.share?.state === 'live'
    const view = makeView(this.a); this.caller.see(view, performance.now()); if ('state' in o && refreshed && !this.a.s.paused) this.caller.resume(o.at ?? 0, performance.now()); view.say = structuredClone(this.a.s.say ?? [])
    this.snap = { view, info: this.a.scout.info, players: pool.players, sets: this.a.s.sets, teams: pool.teams, me: { team: o.team, host: true, spectator: false, id: 'me' }, room: null, conn: 'online', closed: '' }
    this.timer = setInterval(() => this.tick(), 50)
    this.share = new Share(this); if ('state' in o) this.share.resume()
    addEventListener('pagehide', this.hide); this.store()
  }
  private tick() {
    const t = performance.now(), dt = Math.min(t - this.last, 2000); this.last = t // a sleeping laptop does not run out the clock
    const s = this.a.s, step = dt * s.config.speed
    if (s.phase === 'result' && s.resultLeft <= step && LocalSession.voice.busy() && (this.over += dt) < 6000) s.resultLeft = step + 1; else if (s.phase !== 'result') this.over = 0
    this.a.advance(step); this.caller.tick(t); this.refresh()
  }
  private refresh() {
    const s = this.a.s, sig = [s.phase, s.welcome?.part, s.paused, s.nav, s.seq, s.logN, s.audit.length, s.lot?.passed.length, s.config.speed, s.config.seconds, this.caller.last].join()
    if (sig === this.sig) return
    const view = makeView(this.a); this.caller.see(view, performance.now()); view.say = structuredClone(s.say ?? [])
    this.sig = [sig.slice(0, sig.lastIndexOf(',')), this.caller.last].join(); this.emit({ view }); this.saving ||= window.setTimeout(this.store, 1500)
    if (s.phase === 'ended' && !this.filed) { this.filed = true; this.filing = this.file() }
    if (s.phase === 'lobby') this.filed = false
  }
  private saved(): SavedLocal { return { state: this.a.s, custom: this.custom, team: this.team, name: this.name, at: Date.now() } }
  private store = () => { clearTimeout(this.saving); this.saving = 0; const k = slot(this.a.s); kept.set('playing', k); void save(k, structuredClone(this.saved())) }
  /** Written in one go as the page closes, so a refresh carries on from this exact moment. */
  private hide = () => { if (!kept.set('live', JSON.stringify(this.saved()))) kept.set('live', null); this.store() }
  private async file() {
    const purses = Object.fromEntries(Object.entries(this.a.s.teams).map(([k, t]) => [k, t.purse])) as Record<TeamId, number>
    const item: HistoryItem = { id: String(Date.now()), at: Date.now(), team: this.team, pool: this.custom ? 'Custom pool' : 'Official pool', records: recordsOf(this.a), purses, custom: this.custom }
    await save('history', [item, ...((await load<HistoryItem[]>('history')) ?? [])].slice(0, 12)); await save('current', undefined)
  }
  async act(i: Intent) { this.tick(); const r = this.a.act(this.actor, i); this.refresh(); return r }
  private filing?: Promise<void>
  async settled() { await Promise.all([this.filing, this.share.state === 'live' && new Promise(f => setTimeout(f, 700))]) }
  /** Something the auctioneer asked for from another device. They hold no franchise, whatever the request says. */
  fromDesk(name: string, i: Intent): Outcome { if (!this.share.desk.on) return { ok: false, error: 'The host has switched off your controls.' }; this.tick(); const r = this.a.act({ host: true, team: null, name: name || 'Auctioneer', auctioneer: true }, i); this.refresh(); return r }
  /** Records something the host did about the auctioneer. */
  note(action: string, detail = '') { this.a.audit(`Host (${this.name})`, action, detail); this.refresh() }
  async ask(): Promise<Outcome> { return { ok: false, error: 'Only available in online rooms.' } }
  async records() { return recordsOf(this.a) }
  private gone() { return (performance.now() - this.last) * this.a.s.config.speed }
  remaining() { const c = clockOf(this.a); return c.running ? Math.max(0, c.remaining - Math.max(0, this.gone() - c.intro)) : c.remaining }
  introLeft() { const c = clockOf(this.a); return c.running ? Math.max(0, c.intro - this.gone()) : c.intro }
  close() { this.share.close(); clearInterval(this.timer); removeEventListener('pagehide', this.hide); clearTimeout(this.saving); kept.set('live', null); this.store() }
  now() { return Date.now() }
}

/** A session whose auction runs somewhere else, with a clock kept in step between updates. */
export class Far extends Base {
  protected clock = { remaining: 0, total: 1, running: false, intro: 0, now: 0 }; protected offset = 0; lag = 0
  now() { return Date.now() + this.offset }
  protected setClock(c: View['clock'], now: number) { this.clock = { ...c, now } }
  /** Remaining time, corrected for clock drift, travel time and playback speed. Display only; the auction itself decides. */
  private gone() { return this.clock.running && this.snap?.conn === 'online' ? Math.max(0, Date.now() + this.offset - this.clock.now) * this.snap.view.config.speed : 0 }
  remaining() { const c = this.clock; return Math.max(0, Math.min(c.total, c.remaining - Math.max(0, this.gone() - c.intro))) }
  introLeft() { return Math.max(0, this.clock.intro - this.gone()) }
}

export class RemoteSession extends Far implements Session {
  kind = 'remote' as const
  private ws: WebSocket | null = null; private id = 0; private wait = new Map<number, (m: ServerMsg | null) => void>(); private bestRtt = Infinity; private tries = 0; private dead = false; private pinger: ReturnType<typeof setInterval>
  private code: string; private token: string; private d?: OfficialData; private heard = false; private refused = 0
  /** Called when live connections are full or blocked, so a viewer can carry on another way. */
  fallback?: () => void
  constructor(code: string, token: string, d?: OfficialData) {
    super(); this.code = code; this.token = token; this.d = d; this.open()
    this.pinger = setInterval(() => this.ping(), 5000); addEventListener('online', this.poke)
  }
  private poke = () => { if (this.ws?.readyState !== 1 && !this.dead) { this.tries = 0; this.open() } }
  private ping() { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'ping', c: Date.now() })) }
  private open() {
    if (this.ws && this.ws.readyState < 2) return
    const ws = (this.ws = new WebSocket(wsUrl()))
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', token: this.token })) }
    ws.onmessage = e => { this.heard = true; this.refused = 0; this.on(JSON.parse(e.data) as ServerMsg) }
    ws.onclose = e => {
      if (this.ws !== ws) return
      for (const f of this.wait.values()) f(null); this.wait.clear()
      if (this.dead) return
      if (this.fallback && (e.code === 4006 || (!this.heard && ++this.refused >= 3))) return this.fallback()
      if (e.code === 4001 || e.code === 4003) return this.end('This seat is no longer connected.')
      if (this.snap) this.emit({ conn: 'reconnecting' }); else this.pendingConn = 'reconnecting'
      setTimeout(() => { if (!this.dead) this.open() }, Math.min(8000, 400 * 2 ** this.tries++) * (0.8 + Math.random() * 0.4))
    }
  }
  pendingConn: Conn = 'connecting'; ended = ''
  private end(reason: string) { this.dead = true; this.ended ||= reason; if (this.snap) this.emit({ conn: 'closed', closed: this.ended }); else this.listeners() }
  listeners: () => void = () => {}
  private on(m: ServerMsg) {
    switch (m.t) {
      case 'init': {
        const pool = m.pool ?? officialPool(this.d!, null)
        this.tries = 0; this.id = Math.max(this.id, m.seq); this.setClock(m.view.clock, m.now); if (this.bestRtt === Infinity) this.offset = m.now - Date.now(); this.ping()
        this.snap = { view: m.view, info: Object.fromEntries(pool.players.map(p => [p.id, p])), players: pool.players, sets: pool.sets, teams: pool.teams, me: this.me(m.you, m.room), room: m.room, conn: 'online', closed: '' }
        this.emit({}); this.listeners(); return
      }
      case 'patch': if (m.p.clock) this.setClock(m.p.clock, m.now); if (this.snap) this.emit({ view: applyPatch(this.snap.view, m.p) }); return
      case 'clock': return this.setClock(m.clock, m.now)
      case 'room': if (this.snap) this.emit({ room: m.room, me: this.me(m.you, m.room) }); return
      case 'pong': { const rtt = Date.now() - m.c; if (rtt <= this.bestRtt * 1.3) { this.bestRtt = Math.min(rtt, this.bestRtt); this.offset = m.now + rtt / 2 - Date.now() } return }
      case 'bye': if (/not live right now/.test(m.reason)) { this.pendingConn = 'reconnecting'; this.listeners(); return } this.ended = m.reason; if (/longer valid|removed/.test(m.reason)) pref.set('seat:' + this.code, null); if (/auctioneer|longer valid/.test(m.reason)) pref.set('desk:' + this.code, null); return
      case 'ack': case 'records': this.wait.get(m.id)?.(m); this.wait.delete(m.id)
    }
  }
  private me(y: { id: string; role: string; team: TeamId | null }, room: RoomInfo) { const chair = y.role === 'auctioneer'; return { id: y.id, team: y.team, host: y.role === 'host' || (chair && !!room.desk?.on), ...(chair && { auctioneer: true }), spectator: y.role === 'spectator' } }
  private call(m: object): Promise<ServerMsg | null> {
    if (this.ws?.readyState !== 1) return Promise.resolve(null)
    const id = ++this.id
    return new Promise(ok => { this.wait.set(id, ok); this.ws!.send(JSON.stringify({ ...m, id })); setTimeout(() => { if (this.wait.delete(id)) ok(null) }, 8000) })
  }
  async ask(m: Bare<ClientMsg>): Promise<Outcome & { url?: string }> { const r = await this.call(m); return r?.t === 'ack' ? (r.ok ? { ok: true, url: r.url } : { ok: false, error: r.error ?? 'Refused.', confirm: r.confirm }) : { ok: false, error: 'You are offline. Reconnecting now, so try again in a moment.' } }
  act(i: Intent) { return this.ask({ t: 'intent', i }) }
  async records() {
    if (this.d && this.snap?.me.spectator) return (await import('./pollwatch.ts')).watchResults(this.code, this.token) // a viewer: one shared answer for the whole audience
    let r = await this.call({ t: 'records' }); for (let i = 0; i < 6 && this.snap?.me.auctioneer && r?.t !== 'records'; i++) { await new Promise(f => setTimeout(f, 700)); r = await this.call({ t: 'records' }) } // a single-player host sends them a moment after the end
    if (r?.t !== 'records') throw new Error('Could not load the records. Try again once you are reconnected.'); return r.records }
  close() { this.dead = true; clearInterval(this.pinger); removeEventListener('online', this.poke); this.ws?.close() }
}
