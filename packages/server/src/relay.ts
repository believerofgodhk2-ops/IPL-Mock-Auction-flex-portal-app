import { timingSafeEqual } from 'node:crypto'
import type { WebSocket } from 'ws'
import { applyPatch, TEAM_IDS, type Intent, type Patch, type PlayerInfo, type PoolDef, type Records, type View } from '@auction/engine'
import type { RoomInfo, ServerMsg, ShareMsg } from './protocol.ts'
import { Audience, pageOf, type Page } from './audience.ts'
import { official, poolDef } from './room.ts'

const CHAIR = { id: 'auctioneer', role: 'auctioneer' as const, team: null }
type O = Record<string, unknown>
const obj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v)
const PARTS: Record<string, (v: unknown) => boolean> = {
  config: v => obj(v) && Number.isInteger(v.seconds) && Number.isInteger(v.speed), core: v => obj(v) && typeof v.phase === 'string' && typeof v.paused === 'boolean',
  lot: v => v === null || (obj(v) && typeof v.pid === 'string' && Array.isArray(v.passed) && Array.isArray(v.bids)), last: v => v === null || (obj(v) && typeof v.outcome === 'string'),
  say: v => Array.isArray(v) && v.length <= 8 && v.every(x => obj(x) && Number.isInteger(x.n) && typeof x.text === 'string' && x.text.length < 400 && Array.isArray(x.parts) && x.parts.length < 12 && Number.isFinite(x.at) && Number.isFinite(x.ms)),
  clock: v => obj(v) && ['remaining', 'total', 'intro'].every(k => Number.isFinite(v[k])), accel: v => obj(v) && Array.isArray(v.list), teams: v => obj(v) && Object.keys(v).every(k => TEAM_IDS.includes(k as never)), players: obj, log: v => Array.isArray(v) && v.length <= 2000,
}
const only = (v: unknown): O | null => { if (!obj(v)) return null; for (const k of Object.keys(v)) if (!Object.hasOwn(PARTS, k) || !PARTS[k]!(v[k])) return null; return v }

/** Checks a frame from a host who is sharing a single-player auction. */
export function parseShare(raw: string): ShareMsg | null {
  let o: unknown; try { o = JSON.parse(raw) } catch { return null }
  if (!obj(o)) return null
  switch (o.t) {
    case 'ping': return typeof o.c === 'number' ? { t: 'ping', c: o.c } : null
    case 'full': { const v = only(o.view); return v && Object.keys(PARTS).every(k => k in v) && TEAM_IDS.every(t => obj((v.teams as O)[t])) ? { t: 'full', view: v as unknown as View, ...(Number.isFinite(o.now) && { now: o.now as number }) } : null }
    case 'part': { const p = only(o.p); return p && { t: 'part', p: p as Patch } }
    case 'clock': return PARTS.clock!(o.clock) ? { t: 'clock', clock: o.clock as View['clock'] } : null
    case 'records': return obj(o.records) && Array.isArray(o.records.results) ? { t: 'records', records: o.records as unknown as Records } : null
    case 'desk': return typeof o.key === 'string' && /^([a-z0-9]{20,40})?$/.test(o.key) && typeof o.on === 'boolean' && (o.pin === undefined || (typeof o.pin === 'string' && /^[A-Z2-9]{8}$/.test(o.pin))) ? { t: 'desk', key: o.key, on: o.on, ...(o.pin !== undefined && { pin: o.pin as string }) } : null
    case 'desk-ack': return Number.isInteger(o.n) && typeof o.ok === 'boolean' ? { t: 'desk-ack', n: o.n as number, ok: o.ok, ...(typeof o.error === 'string' && { error: o.error.slice(0, 300) }), ...(o.confirm === true && { confirm: true }) } : null
    case 'stop': return { t: 'stop' }
    default: return null
  }
}

/**
 * A single-player auction runs in its host's browser. This passes a copy of what that screen shows to people with the viewer link.
 * Nothing a viewer sends reaches the host, so watching can never change an auction. Nothing is written to disk.
 * One person can hold more than a viewer link: the auctioneer, whose link the host makes. Their requests are passed to the host's
 * browser, which decides, and are dropped here while the host has their controls switched off.
 */
export class Relay {
  private host: WebSocket | null = null; private audience: Audience; private view: View | null = null; private records: Records | null = null; private final: Page | null = null
  private pool: PoolDef
  private key = ''; private pin = ''; private on = true; private chair: { ws: WebSocket; name: string } | null = null; private asks = new Map<number, { ws: WebSocket; id: number }>(); private n = 0
  /** Server clock minus host clock, so viewers can tell how far into a line they are. */ private skew = 0
  touched = Date.now(); readonly code: string; v: number; private custom: boolean; private url: string
  constructor(code: string, v: number, players: PlayerInfo[] | null, url: string) { this.code = code; this.v = v; this.custom = !!players; this.pool = poolDef(players); this.url = url; this.audience = new Audience({ init: () => this.init(), counted: () => this.told() }) }
  use(players: PlayerInfo[] | null) { this.custom = !!players; this.pool = poolDef(players) }
  get idle() { return !this.host && Date.now() - this.touched > 3_600_000 }
  private send(ws: WebSocket, m: ServerMsg) { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }
  private cast(m: ServerMsg) { this.audience.cast(m); if (this.chair && this.view) this.send(this.chair.ws, m) }
  private info(): RoomInfo { return { code: this.code, mode: 'single', people: [], publicUrl: this.url, dataLabel: this.custom ? 'Custom pool' : official.meta.status, viewers: this.audience.size } }
  private init(): ServerMsg | null { return this.view && { t: 'init', you: { id: 'viewer', role: 'spectator', team: null }, room: this.info(), view: this.view, pool: this.custom ? this.pool : null, seq: 0, now: Date.now() } }
  private told() { if (this.host) this.send(this.host, { t: 'viewers', n: this.audience.size, ...(this.audience.polling && { more: true }) }) }
  // ---- the auctioneer ----
  /** Known only while the host is sharing. After a restart the host's browser sends it again. */
  get deskOpen() { return !!this.key }
  deskOk(key: unknown) { return !!this.key && typeof key === 'string' && key.length === this.key.length && timingSafeEqual(Buffer.from(key), Buffer.from(this.key)) }
  /** The auctioneer's key, for someone who typed their code. Every character is compared, so timing gives nothing away. */
  keyFor(pin: string) { return this.key && this.pin && pin.length === this.pin.length && timingSafeEqual(Buffer.from(pin), Buffer.from(this.pin)) ? this.key : null }
  private seat() { const m = this.init(); if (this.chair && m?.t === 'init') this.send(this.chair.ws, { ...m, you: CHAIR, room: { ...m.room, desk: this.desk() } }) }
  private desk() { return { name: this.chair?.name ?? '', online: !!this.chair, on: this.on } }
  private tellDesk() { if (this.host) this.send(this.host, { t: 'desk', name: this.chair?.name ?? '', online: !!this.chair }) }
  sit(ws: WebSocket, name: string) { const old = this.chair; this.chair = { ws, name }; if (old) { this.send(old.ws, { t: 'bye', reason: 'You opened this seat somewhere else.' }); old.ws.close(4001) } this.seat(); this.tellDesk() }
  private unseat(reason: string) { const c = this.chair; this.chair = null; if (c) { this.send(c.ws, { t: 'bye', reason }); c.ws.close(4003) } }
  fromChair(ws: WebSocket, id: number, i: Intent) {
    if (this.chair?.ws !== ws) return
    const no = (error: string) => this.send(ws, { t: 'ack', id, ok: false, error })
    if (!this.on) return no('The host has switched off your controls.')
    if (!this.host) return no('The host is reconnecting. Try again in a moment.')
    if (this.asks.size > 50) this.asks.clear()
    this.asks.set(++this.n, { ws, id }); this.send(this.host, { t: 'desk-act', n: this.n, i })
  }
  watch(ws: WebSocket) { this.audience.add(ws) }
  poolOf() { return this.pool }
  state() { return this.audience.state() }
  results() { return this.records && (this.final ??= pageOf(this.records)) }
  hostJoin(ws: WebSocket) { if (this.host && this.host !== ws) { this.send(this.host, { t: 'bye', reason: 'Sharing moved to another window.' }); this.host.close(4001) } this.host = ws; this.touched = Date.now(); this.told(); this.tellDesk() }
  leave(ws: WebSocket) {
    if (this.audience.remove(ws)) return
    if (this.chair?.ws === ws) { this.chair = null; return this.tellDesk() }
    if (this.host !== ws) return
    this.host = null; this.touched = Date.now()
    if (this.view && this.view.core.phase !== 'ended') this.apply({ core: { ...this.view.core, paused: true, pauseReason: 'Waiting for the host to reconnect.' }, clock: { ...this.view.clock, running: false } })
  }
  private mine(say: View['say']) { return say.map(x => ({ ...x, at: x.at + this.skew })) }
  private apply(p: Patch) { this.view = applyPatch(this.view!, p); this.cast({ t: 'patch', p, now: Date.now() }) }
  fromHost(ws: WebSocket, m: ShareMsg) {
    if (ws !== this.host) return
    this.touched = Date.now()
    if (m.t === 'ping') return this.send(ws, { t: 'pong', c: m.c, now: Date.now() })
    if (m.t === 'full') { this.skew = m.now ? Date.now() - m.now : 0; this.view = { ...m.view, say: this.mine(m.view.say) }; this.audience.restart(); return this.seat() }
    if (m.t === 'desk') {
      if (this.key && m.key !== this.key) this.unseat('The host removed you as auctioneer.')
      this.key = m.key; this.pin = m.pin ?? ''; this.on = m.on; if (this.chair && this.view) this.send(this.chair.ws, { t: 'room', room: { ...this.info(), desk: this.desk() }, you: CHAIR }); return this.tellDesk()
    }
    if (m.t === 'desk-ack') { const x = this.asks.get(m.n); this.asks.delete(m.n); if (x) this.send(x.ws, { t: 'ack', id: x.id, ok: m.ok, ...(m.error && { error: m.error }), ...(m.confirm && { confirm: true }) }); return }
    if (m.t === 'records') { this.records = { ...m.records, audit: [] }; this.final = null; return }
    if (!this.view) return
    if (m.t === 'part') return this.apply(m.p.say ? { ...m.p, say: this.mine(m.p.say) } : m.p)
    if (m.t === 'clock') { this.view = { ...this.view, clock: m.clock }; this.cast({ t: 'clock', clock: m.clock, now: Date.now() }) }
  }
  /** Viewers may only ask for the finished results. */
  ask(ws: WebSocket, id: number) { this.send(ws, this.records ? { t: 'records', id, records: this.records } : { t: 'ack', id, ok: false, error: 'The results are not ready yet.' }) }
  /** Ends the old link for everyone using it. */
  drop(reason: string) { this.audience.drop(reason); this.unseat(reason) }
  close(code = 1012) { this.audience.close(code); this.chair?.ws.close(code); this.host?.close(code) }
}
