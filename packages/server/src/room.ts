import type { WebSocket } from 'ws'
import { Auction, clean, clockOf, diff, makeView, recordsOf, TEAM_IDS, type OfficialData, type PlayerInfo, type PoolDef, type Result, type TeamId, type View } from '@auction/engine'
import { setsOf } from '@auction/engine/import'
import { Caller } from '@auction/engine/caller'
import { shuffle, type Clips } from '@auction/engine/commentary'
import recordings from '../../../apps/web/public/commentary/index.json' with { type: 'json' }
import officialJson from '@auction/engine/official' with { type: 'json' }
import type { ClientMsg, RoomInfo, ServerMsg } from './protocol.ts'
import { Audience, pageOf, type Page } from './audience.ts'
import type { SavedPerson, SavedRoom, Store } from './store.ts'
import { shortId, type Tokens } from './tokens.ts'

export const official = officialJson as unknown as OfficialData
export const poolDef = (custom: PlayerInfo[] | null): PoolDef => custom ? { players: custom, sets: setsOf(custom), teams: official.teams } : { players: official.players, sets: official.sets, teams: official.teams }
export interface Deps { store: Store; tokens: Tokens; publicUrl: string }
const VIEWER = { id: 'viewer', role: 'spectator' as const, team: null }
const now = () => performance.now()
const CLIPS = recordings.clips as unknown as Clips
shuffle(Date.now() % 1_000_000) // a different run of phrases each time

/** One person for each franchise, and an auctioneer. The host is one of them. */
export const SEATS = TEAM_IDS.length + 1
export class Room {
  readonly code: string
  readonly auction: Auction
  private people: SavedPerson[]; private invites: SavedRoom['invites']
  private socks = new Map<string, WebSocket>(); private audience = new Audience({ init: () => ({ t: 'init', you: VIEWER, room: this.info(), view: { ...this.view, clock: clockOf(this.auction) }, pool: this.auction.s.config.pool === 'official' ? null : { ...this.auction.pool }, seq: 0, now: Date.now() }), counted: () => this.sendSeats() }); private final: { n: number; p: Page } | null = null
  /** Speaks for the whole room, viewers included. */ private caller: Caller
  private view: View; private sig = ''; private last = now(); private lastClock = 0; private auditSaved: number; private pending: Result[] = []; private emptySince = 0
  idleSince = Date.now()
  private d: Deps

  constructor(saved: SavedRoom, d: Deps, recovered = false) {
    this.d = d; this.code = saved.code; this.people = saved.people; this.invites = saved.invites
    this.auction = new Auction(poolDef(saved.pool), saved.state)
    this.auction.onResult = r => this.pending.push(r)
    this.auditSaved = recovered ? saved.state.audit.length : 0
    if (recovered) this.auction.pauseFor('The server restarted. The host can resume.')
    this.caller = new Caller(this.auction, CLIPS); this.view = makeView(this.auction); this.caller.see(this.view, now()); this.sig = this.signature()
  }
  get mode() { return this.auction.s.config.mode }
  get connected() { return this.socks.size + this.audience.size }

  // ---- seats ----
  seatToken(p: SavedPerson) { return this.d.tokens.sign({ k: 'seat', r: this.code, p: p.id, v: p.version }) }
  person(id: string) { return this.people.find(p => p.id === id) }
  join(name: string, spectator: boolean, role: SavedPerson['role'] = spectator ? 'spectator' : 'player'): SavedPerson | string {
    if (this.people.length >= 200) return 'This room is full.'
    if (role !== 'spectator' && this.max && this.people.filter(p => p.role !== 'spectator').length >= this.max) return `This room is full. It already has ${this.max} people. You can still watch with the viewer link or the room code.`
    const p: SavedPerson = { id: shortId(), name: clean(name, 24) || 'Guest', role, team: null, version: 1, lastId: 0 }
    this.people.push(p); this.savePeople(); this.sendRoom(); return p
  }
  /** Shared franchises can have any number of people, so those rooms have no limit. */
  private get max() { return this.auction.s.config.allowDuplicate ? undefined : SEATS }
  /**
   * A team's link is for one person. Whoever opens it first has the franchise, and it only leads back there from a device that already holds that seat.
   * After the host presses New link, the next person to open it takes the seat over, and the device that had it is signed out.
   */
  joinInvite(team: TeamId, v: number, name: string, holds?: string): SavedPerson | string {
    const inv = this.invites[team]
    if (!inv || inv.v !== v) return 'This invitation was replaced or revoked. Ask the host for a new link.'
    const mine = holds ? this.person(holds) : undefined
    if (mine?.team === team) return mine
    const now = this.auction.s.config.allowDuplicate ? undefined : this.people.find(p => p.team === team)
    if (now && this.invites['MOVE_' + team]?.v === v && now.role !== 'host') return this.handOver(now, team, name)
    if (now) return `${team} already has a player, ${now.name}. Each team link works for one person. To play on another device instead, ask the host for a new ${team} link.`
    if (mine && mine.role === 'player' && this.auction.s.phase === 'lobby') { mine.team = team; mine.set = true; inv.person = mine.id; this.syncSeats(); return mine }
    const p = this.join(name, false)
    if (typeof p === 'string') return p
    p.team = team; p.set = true; inv.person = p.id; this.syncSeats(); return p
  }
  private handOver(p: SavedPerson, team: TeamId, name: string) {
    const was = p.name, old = this.socks.get(p.id); p.version++; p.name = clean(name, 24) || p.name; this.invites[team]!.person = p.id; delete this.invites['MOVE_' + team]
    if (old) { this.send(old, { t: 'bye', reason: `The host moved ${team} to another device, so this seat is no longer valid here.` }); this.socks.delete(p.id); old.close(4003) }
    this.auction.audit('Room', 'Seat moved', `${team}: ${was}${was === p.name ? '' : ` to ${p.name}`}`); this.syncSeats(); return p
  }
  /** The auctioneer's link leads to one seat, so a room has one auctioneer, and opening it again moves them to that screen. */
  joinDesk(v: number, name: string): SavedPerson | string {
    const inv = this.invites.DESK
    if (!inv || inv.v !== v) return 'This auctioneer link was replaced. Ask the host for a new one.'
    const seat = inv.person && this.person(inv.person)
    if (seat) { seat.name = clean(name, 24) || seat.name; this.savePeople(); this.sendRoom(); return seat }
    const p = this.join(name, false, 'auctioneer'); if (typeof p === 'string') return p
    inv.person = p.id; this.savePeople(); this.sendRoom(); return p
  }
  private get deskOn() { return !this.invites.DESK_OFF }
  private desk() { const i = this.invites.DESK, p = i?.person ? this.person(i.person) : undefined; return i && { desk: { name: p?.name ?? '', online: !!p && this.socks.has(p.id), on: this.deskOn } } }
  private syncSeats() {
    const idle = this.auction.s.config.wisher ? 'none' : 'ai'
    for (const t of TEAM_IDS) this.auction.setController(t, this.people.some(p => p.team === t) ? 'human' : idle)
    this.savePeople(); this.sendRoom(); this.flush()
  }
  private savePeople() { this.d.store.people({ code: this.code, people: this.people, invites: this.invites }) }
  private taken(team: TeamId, except: string) { return !this.auction.s.config.allowDuplicate && this.people.some(p => p.team === team && p.id !== except) }

  info(): RoomInfo {
    const s = this.auction.s
    return { ...this.desk(), ...(this.max && { max: this.max }), code: this.code, mode: s.config.mode, publicUrl: this.d.publicUrl, viewers: this.audience.size, ...(this.audience.polling && { more: true }), open: !!this.invites.VIEW, dataLabel: s.config.pool === 'official' ? official.meta.status : 'Custom pool', people: this.people.map(p => ({ id: p.id, name: p.name, role: p.role, team: p.team as TeamId | null, online: this.socks.has(p.id), ...(p.set && p.team && { set: true }) })) }
  }

  // ---- connections ----
  connect(ws: WebSocket, p: SavedPerson) {
    const old = this.socks.get(p.id)
    if (old && old !== ws) { this.send(old, { t: 'bye', reason: 'You opened this seat somewhere else.' }); old.close(4001) }
    this.socks.set(p.id, ws); this.emptySince = 0
    this.tick()
    this.send(ws, { t: 'init', you: this.you(p), room: this.info(), view: { ...this.view, clock: clockOf(this.auction) }, pool: { ...this.auction.pool }, seq: p.lastId, now: Date.now() })
    this.sendRoom()
  }
  // ---- viewer link: people who can only watch. They hold no seat and never reach handle(). ----
  private get linkV() { return this.invites.VIEW?.v ?? 1 }
  viewerUrl() { return `${this.d.publicUrl}/watch/${this.code}?token=${this.d.tokens.sign({ k: 'view', r: this.code, v: this.linkV })}` }
  /** Whether a link is still the current one. Nobody has to approve a viewer, at any point in the auction. */
  linkOk(v: number) { return v === this.linkV }
  watch(ws: WebSocket) { this.tick(); this.audience.add(ws) }
  unwatch(ws: WebSocket) { if (this.audience.remove(ws)) this.idleSince = Date.now() }
  poolOf() { return this.auction.pool }
  state() { this.tick(); return this.audience.state() }
  /** Finished results for viewers, without the host's audit log. */
  resultsPage() { const n = this.auction.s.results.length; if (this.final?.n !== n) this.final = { n, p: pageOf({ ...recordsOf(this.auction), audit: [] }) }; return this.final.p }
  results(ws: WebSocket, id: number) { this.send(ws, { t: 'records', id, records: { ...recordsOf(this.auction), audit: [] } }) }

  disconnect(ws: WebSocket, p: SavedPerson) {
    if (this.socks.get(p.id) !== ws) return
    this.socks.delete(p.id); this.idleSince = Date.now()
    if (!this.socks.size) this.emptySince = Date.now()
    this.sendRoom()
  }
  private you(p: SavedPerson) { return { id: p.id, role: p.role, team: p.team as TeamId | null } }
  private send(ws: WebSocket, m: ServerMsg) { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }
  private cast(m: ServerMsg) { const x = JSON.stringify(m); for (const ws of this.socks.values()) if (ws.readyState === 1) ws.send(x); this.audience.cast(m) }
  private sendRoom() { this.sendSeats(); this.audience.cast({ t: 'room', room: this.info(), you: VIEWER }) }
  private sendSeats() { const room = this.info(); for (const [id, ws] of this.socks) { const p = this.person(id); if (p) this.send(ws, { t: 'room', room, you: this.you(p) }) } }

  handle(ws: WebSocket, p: SavedPerson, m: ClientMsg) {
    if (m.t === 'ping') return this.send(ws, { t: 'pong', c: m.c, now: Date.now() })
    if (m.t === 'hello') return
    const reply = (error?: string, extra: object = {}) => this.send(ws, { t: 'ack', id: m.id, ok: !error, ...(error && { error }), ...extra })
    // Message ids only go up, so a captured or resent bid is refused. The high-water mark survives reconnects and restarts.
    if (m.id <= p.lastId) return reply('That request was already handled.')
    p.lastId = m.id
    const host = p.role === 'host', a = this.auction
    switch (m.t) {
      case 'intent': {
        if (p.role === 'spectator') return reply('Spectators can watch but not take part.')
        const desk = p.role === 'auctioneer'; if (desk && !this.deskOn) return reply('The host has switched off your controls.')
        this.advance() // bring the clock to this instant first, so arrival order and the zero cut-off are exact
        const r = a.act(desk ? { host: true, team: null, name: p.name, auctioneer: true } : { host, team: p.team as TeamId | null, name: p.name }, m.i)
        reply(r.ok ? undefined : r.error, r.ok ? { at: Date.now() } : { confirm: r.confirm })
        return this.flush()
      }
      case 'claim': {
        if (p.role === 'spectator') return reply('Spectators cannot take a franchise.')
        if (p.role === 'auctioneer') return reply('The auctioneer cannot take a franchise.')
        if (this.mode === 'assigned' && !host) return reply('The host assigns franchises in this room.')
        if (a.s.phase !== 'lobby') return reply('Franchises are locked once the auction starts.')
        if (p.set && p.team && !host) return reply(`The host chose ${p.team} for you. Ask the host to change it.`)
        if (m.team && this.taken(m.team, p.id)) return reply(`${m.team} is already taken.`)
        p.team = m.team; reply(); return this.syncSeats()
      }
      case 'assign': {
        const q = this.person(m.person)
        if (!host) return reply('Only the host can assign franchises.')
        if (!q || q.role === 'spectator') return reply('That participant cannot hold a franchise.')
        // The host has the last word. Before the start, giving somebody a franchise takes it from whoever picked it.
        const had = m.team && !a.s.config.allowDuplicate ? this.people.find(x => x.team === m.team && x !== q) : undefined
        if (had && (a.s.phase !== 'lobby' || had.role === 'host')) return reply(`${m.team} is already taken.`)
        for (const i of Object.values(this.invites)) if (i.person === q.id || (had && i.person === had.id)) { i.v++; i.person = null }
        if (had) { had.team = null; delete had.set; a.audit(`Host (${p.name})`, 'Seat change', `${had.name}: no franchise`) }
        if (q.role === 'auctioneer') { q.role = 'player'; a.audit(`Host (${p.name})`, 'No longer auctioneer', q.name) }
        q.team = m.team; if (m.team && q.role !== 'host') q.set = true; else delete q.set; a.audit(`Host (${p.name})`, 'Seat change', `${q.name}: ${m.team ?? 'no franchise'}`); reply(); return this.syncSeats()
      }
      case 'auctioneer': {
        const q = this.person(m.person)
        if (!host) return reply('Only the host can choose the auctioneer.')
        if (!q || q.role === 'spectator' || q.role === 'host') return reply(q?.role === 'host' ? 'You already have every auctioneer control.' : 'That participant cannot be the auctioneer.')
        if (q.role === 'auctioneer') return reply()
        // There is one auctioneer, so whoever had the part becomes a player again. Links that led to either seat stop working.
        const desk = (this.invites.DESK ??= { v: 1, person: null }), was = desk.person ? this.person(desk.person) : undefined; if (was) was.role = 'player'
        for (const i of Object.values(this.invites)) if (i.person === q.id) { i.v++; i.person = null }
        desk.v++; desk.person = q.id; delete this.invites.DESK_OFF; q.role = 'auctioneer'; q.team = null; delete q.set
        a.audit(`Host (${p.name})`, 'Auctioneer chosen', was ? `${q.name}, in place of ${was.name}` : q.name); reply(); return this.syncSeats()
      }
      case 'remove': {
        const q = this.person(m.person)
        if (!host) return reply('Only the host can remove participants.')
        if (!q || q.role === 'host') return reply('That participant cannot be removed.')
        for (const i of Object.values(this.invites)) if (i.person === q.id) { i.v++; i.person = null }
        this.people = this.people.filter(x => x !== q)
        const s = this.socks.get(q.id); if (s) { this.send(s, { t: 'bye', reason: 'The host removed you from this room.' }); this.socks.delete(q.id); s.close(4003) }
        a.audit(`Host (${p.name})`, 'Participant removed', q.name); reply(); return this.syncSeats()
      }
      case 'invite': {
        if (!host) return reply('Only the host can create invitations.')
        const i = (this.invites[m.team] ??= { v: 1, person: null })
        if (m.renew) { i.v++; i.person = null; if (this.people.some(x => x.team === m.team)) this.invites['MOVE_' + m.team] = { v: i.v, person: null }; else delete this.invites['MOVE_' + m.team] }
        this.savePeople()
        return reply(undefined, { url: `${this.d.publicUrl}/room/${this.code}?team=${m.team}&token=${this.d.tokens.sign({ k: 'invite', r: this.code, team: m.team, v: i.v })}` })
      }
      case 'desk': {
        if (!host) return reply('Only the host can manage the auctioneer.')
        const i = (this.invites.DESK ??= { v: 1, person: null }), was = i.person ? this.person(i.person) : undefined
        if (m.do === 'renew') { i.v++; i.person = null; if (was) { this.people = this.people.filter(x => x !== was); const s = this.socks.get(was.id); if (s) { this.send(s, { t: 'bye', reason: 'The host removed you as auctioneer.' }); this.socks.delete(was.id); s.close(4003) } a.audit(`Host (${p.name})`, 'Auctioneer removed', was.name) } }
        if (m.do === 'off' && this.deskOn) { this.invites.DESK_OFF = { v: 1, person: null }; a.audit(`Host (${p.name})`, 'Auctioneer controls off', was?.name) }
        if (m.do === 'on' && !this.deskOn) { delete this.invites.DESK_OFF; a.audit(`Host (${p.name})`, 'Auctioneer controls on', was?.name) }
        this.savePeople(); this.sendRoom()
        return reply(undefined, { url: `${this.d.publicUrl}/auctioneer/${this.code}?token=${this.d.tokens.sign({ k: 'invite', r: this.code, team: 'DESK', v: i.v })}` })
      }
      case 'viewer': {
        // The host creates the link. After that, everyone taking part can share it.
        if (p.role === 'spectator') return reply('Viewers can watch but not take part.')
        if (!host && m.renew) return reply('Only the host can replace the viewer link.')
        if (!host && !this.invites.VIEW) return reply('The host has not opened this auction to viewers yet.')
        const fresh = !this.invites.VIEW; if (fresh) this.invites.VIEW = { v: 1, person: null }
        if (m.renew) { this.invites.VIEW!.v++; this.audience.drop('The host replaced this viewer link.'); a.audit(`Host (${p.name})`, 'Viewer link replaced') }
        if (fresh || m.renew) { this.savePeople(); this.sendRoom() }
        const url = this.viewerUrl(); return reply(undefined, { url })
      }
      case 'records': return p.role === 'spectator' ? this.results(ws, m.id) : this.send(ws, { t: 'records', id: m.id, records: recordsOf(a) })
    }
  }

  // ---- loop ----
  private advance() { const t = now(); this.auction.advance(Math.min(t - this.last, 60_000)); this.last = t; this.caller.tick(t) }
  tick() {
    if (this.emptySince && Date.now() - this.emptySince > 30_000) { this.auction.pauseFor('Everyone left the room. The host can resume.'); this.emptySince = 0 }
    this.advance(); this.flush()
    const c = clockOf(this.auction)
    if (c.running && Date.now() - this.lastClock >= 1000) { this.lastClock = Date.now(); this.cast({ t: 'clock', clock: c, now: Date.now() }) }
  }
  private signature() { const s = this.auction.s, x = s.accel; return [s.phase, s.welcome?.part, s.paused, s.nav, s.seq, s.logN, s.audit.length, s.lot?.passed.length, x.stage, x.list.length, x.savedAt, s.config.seconds, this.caller.last].join() }
  /** Broadcast what changed, then persist. Nothing is sent or written while only the clock moves. */
  private flush() {
    const sig = this.signature()
    if (sig === this.sig) return
    const next = makeView(this.auction); this.caller.see(next, now()); next.say = structuredClone(this.auction.s.say ?? []); this.sig = this.signature()
    const p = diff(this.view, next); if (p) { this.lastClock = Date.now(); this.cast({ t: 'patch', p, now: Date.now() }) }
    this.view = next; this.save()
  }
  save() {
    const a = this.auction.s.audit
    this.d.store.save(this.code, this.auction.s, a.slice(this.auditSaved), this.pending)
    this.auditSaved = a.length; this.pending = []
  }
  shutdown() { this.advance(); this.save(); this.savePeople(); this.audience.close(); for (const ws of this.socks.values()) ws.close(1012) }
}
