import { diff, type PlayerInfo, type Records, type View } from '@auction/engine'
import type { ServerMsg, ShareMsg } from '../../../../packages/server/src/protocol.ts'
import { api, ARTIFACT, EMBED, MULTIPLAYER, pref, wsUrl } from './platform.ts'
import { parseIntent } from '../../../../packages/server/src/validate.ts'
import { genuine, lockUp, newKey, newPin, opener, tagOf, type Card } from './desk.ts'
import type { LocalSession } from './session.ts'

/**
 * Lets people watch a single-player auction, which runs in the host's browser.
 * With the app's server, a relay passes the feed on. Inside Claude, the artifact's live room does, and only its editors can send there.
 * The feed is what the host's screen shows. Viewers send nothing back except a request to send it again.
 * The auctioneer, if the host has made a link for one, sends requests. This browser checks each one and carries it out.
 */
type Feed = Exclude<ShareMsg, { t: 'ping' }>
interface Wire { send(m: Feed): void; close(): void; /** Passes on the auctioneer's link and whether their controls are on. */ desk(): void }

// ---- the artifact's live room ----
interface Peer { peer: string; sameTab: boolean; kind: string; presence: Record<string, unknown> }
export interface Room {
  emit(topic: string, data: unknown): Promise<void>; on(topic: string, f: (m: { data?: unknown; peer: string }) => void, e?: (e: { code: string }) => void): () => void
  presence(p: Record<string, unknown>): Promise<void>; onPeers(f: (c: { peers: readonly Peer[]; joined: readonly Peer[]; updated: readonly Peer[] }) => void): () => void; leave(): Promise<void>
}
interface ClaudeHost { use(n: 'room'): Promise<{ join(n: string): Promise<Room> } | null>; use(n: 'user'): Promise<{ canEdit(): Promise<boolean | null> } | null> }
export const claude = (globalThis as { claude?: ClaudeHost }).claude
export const IN_CLAUDE = EMBED && !!claude?.use
/** How this copy of the portal can carry viewers, if at all. */
export const CARRIER: 'server' | 'claude' | null = MULTIPLAYER ? 'server' : IN_CLAUDE ? 'claude' : null

const bytes = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s).arrayBuffer())
const pack = async (v: unknown) => { const b = await bytes(new Blob([JSON.stringify(v)]).stream().pipeThrough(new CompressionStream('deflate-raw'))); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }
export const unpack = async (s: string) => JSON.parse(new TextDecoder().decode(await bytes(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw')))))
const PIECE = 3000 // a room message holds 4 KiB
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export type RoomMsg = Exclude<Feed, { t: 'full' | 'desk' | 'desk-ack' }> | { t: 'desk'; tag: string; id: string; name: string; on: boolean } | { t: 'desk-ack'; id: string; n: number; ok: boolean; error?: string; confirm?: boolean } | { t: 'full'; view: View; now?: number; players: PlayerInfo[] | null }

export type ShareState = 'off' | 'starting' | 'live' | 'lost' | 'failed'
export class Share {
  state: ShareState = 'off'; url = ''; code = ''; viewers = 0; more = false; error = ''; needPass = false
  desk = { key: '', pin: '', on: true, name: '', online: false }; private done: Record<string, number> = {}
  private wire: Wire | null = null; private fs = new Set<() => void>(); private sent: View | null = null; private stopView: (() => void) | null = null; private timer = 0; private beat: ReturnType<typeof setInterval> | null = null; private rev = 0; private token = ''
  private s: LocalSession; private key: string
  constructor(s: LocalSession) { this.s = s; this.key = String(s.snap!.view.config.seed) }
  get version() { return this.rev }
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell(p: Partial<Pick<Share, 'state' | 'url' | 'code' | 'viewers' | 'more' | 'error' | 'needPass' | 'desk'>>) { Object.assign(this, p); this.rev++; for (const f of this.fs) f() }
  private custom() { const { view, players } = this.s.snap!; return view.config.pool === 'custom' ? players : null }

  /** Picks up the same link after a reload, if this auction was being shared. */
  resume() { try { const o = JSON.parse(pref.get('share') ?? 'null') as { key: string; token: string; desk?: { key: string; pin?: string; on: boolean }; done?: Record<string, number> } | null; if (o?.key === this.key && o.token) { this.token = o.token; this.done = o.done ?? {}; if (o.desk) this.desk = { ...this.desk, ...o.desk, pin: o.desk.key ? (o.desk.pin ?? newPin()) : '' }; void this.start() } } catch { /* nothing saved */ } }
  async start(passcode?: string) {
    if (this.state === 'starting' || this.state === 'live') return
    this.tell({ state: 'starting', error: '' })
    try { if (CARRIER === 'server') await this.viaServer(false, passcode); else await this.viaClaude() } catch (e) { const m = (e as Error).message; this.tell({ state: 'failed', error: m, needPass: this.needPass || /passcode/i.test(m) }) }
  }
  async renew() { this.halt(); this.tell({ state: 'starting' }); try { if (CARRIER === 'server') await this.viaServer(true); else { this.token = ''; await this.viaClaude() } } catch (e) { this.tell({ state: 'failed', error: (e as Error).message }) } }
  stop() { this.wire?.send({ t: 'stop' }); this.halt(); this.token = ''; pref.set('share', null); this.tell({ state: 'off', url: '', code: '', viewers: 0, desk: { key: '', pin: '', on: true, name: '', online: false } }) }
  /** Leaves quietly, so viewers wait for the host to come back. */
  close() { this.halt() }
  private halt() { this.stopView?.(); this.stopView = null; clearTimeout(this.timer); if (this.beat) clearInterval(this.beat); const w = this.wire; this.wire = null; w?.close(); this.sent = null; if (this.desk.online) this.tell({ desk: { ...this.desk, online: false } }) }
  private remember(token: string) { this.token = token; this.keep() }
  private keep() { if (this.token) pref.set('share', JSON.stringify({ key: this.key, token: this.token, desk: { key: this.desk.key, pin: this.desk.pin, on: this.desk.on }, done: this.done })) }

  // ---- the auctioneer ----
  /** The link that lets one person run the auction from another device. */
  get deskUrl() { const { key } = this.desk; return !key || !this.url ? '' : CARRIER === 'server' ? this.url.replace(/\/watch\/.*$/, `/auctioneer/${this.code}?token=${key}`) : `${ARTIFACT}#desk-${this.code.toLowerCase()}-${key}` }
  private setDeskTo(p: Partial<Share['desk']>) { this.tell({ desk: { ...this.desk, ...p } }); this.keep(); this.wire?.desk() }
  async openDesk(passcode?: string) { if (!this.desk.key) this.setDeskTo({ key: newKey(), pin: newPin() }); await this.start(passcode) }
  /** Only the host can reach this. The auctioneer's requests are refused from this moment. */
  controls(on: boolean) { if (on === this.desk.on) return; this.setDeskTo({ on }); this.s.note(on ? 'Auctioneer controls on' : 'Auctioneer controls off', this.desk.name) }
  /** Removes whoever has the link now, and makes a new one. */
  replaceDesk() { const { name } = this.desk; this.setDeskTo({ key: newKey(), pin: newPin(), name: '', online: false }); this.s.note('Auctioneer removed', name) }

  // ---- what is sent ----
  /** The seed would let a viewer work out the AI teams' limits, so it is left out until the end. */
  private view(): View { const v = this.s.snap!.view; return { ...v, clock: this.clock(), config: v.core.phase === 'ended' ? v.config : { ...v.config, seed: 0 } } }
  private clock(): View['clock'] { const v = this.s.snap!.view, on = v.core.phase === 'open' && !v.core.paused; return { remaining: Math.round(this.s.remaining()), total: v.lot?.total ?? v.config.seconds * 1000, running: on, intro: Math.round(this.s.introLeft()) } }
  private full = () => { this.sent = this.view(); this.wire?.send({ t: 'full', view: this.sent, now: Date.now() }); if (this.sent.core.phase === 'ended') void this.results() }
  private async results() { const r = await this.s.records(); this.wire?.send({ t: 'records', records: { ...r, audit: [], results: r.results.map(x => ({ ...x, bids: x.bids.map(b => ({ team: b.team, price: b.price, seq: b.seq, by: b.by, at: 0, wall: 0 })) })) } satisfies Records }) }
  private flow(gap: number) {
    const push = () => { this.timer = 0; if (!this.sent) return; const next = this.view(), p = diff(this.sent, next); if (!p) return; const over = next.core.phase === 'ended' && this.sent.core.phase !== 'ended'; this.sent = next; if (over) void this.results(); this.wire?.send({ t: 'part', p }) }
    this.stopView = this.s.subscribe(() => { this.timer ||= window.setTimeout(push, gap) })
    // It also beats while a result is up, so a viewer who missed that message finds out at once and asks again.
    this.beat = setInterval(() => { if (this.sent && (this.clock().running || ['result', 'welcome'].includes(this.s.snap!.view.core.phase))) this.wire?.send({ t: 'clock', clock: this.clock() }) }, gap > 100 ? 2000 : 1000)
  }

  // ---- through the app's server ----
  private async viaServer(renew: boolean, passcode?: string) {
    const open = () => api<{ code: string; token: string; url: string }>('/api/share', { token: this.token || undefined, renew, passcode, players: this.custom() ?? undefined })
    const r = await open(); renew = false; this.remember(r.token)
    let tries = 0, over = false, ws: WebSocket
    const connect = () => {
      ws = new WebSocket(wsUrl()); let ready = false
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: this.token }))
      ws.onmessage = e => { const m = JSON.parse(e.data as string) as ServerMsg
        if (m.t === 'desk') return ready ? this.tell({ desk: { ...this.desk, name: m.name || this.desk.name, online: m.online } }) : undefined
        if (m.t === 'desk-act') { const i = parseIntent(m.i), r = i ? this.s.fromDesk(this.desk.name, i) : { ok: false as const, error: 'That request was not understood.' }; return this.wire?.send({ t: 'desk-ack', n: m.n, ok: r.ok, ...(!r.ok && { error: r.error, ...(r.confirm && { confirm: true }) }) }) }
        if (m.t !== 'viewers') return; if (!ready) { ready = true; tries = 0; this.wire?.desk(); this.full(); this.tell({ state: 'live', error: '' }) } if (m.n !== this.viewers || !!m.more !== this.more) this.tell({ viewers: m.n, more: !!m.more }) }
      ws.onclose = e => {
        if (over) return
        if (e.code === 4001) { over = true; this.halt(); return this.tell({ state: 'off', error: 'Sharing moved to another window.' }) }
        this.sent = null; this.tell({ state: 'lost' })
        // A restarted server has forgotten the auction, so the same link is opened again before reconnecting.
        setTimeout(async () => { if (over) return; try { this.remember((await open()).token) } catch { /* still away */ } if (!over) connect() }, Math.min(8000, 500 * 2 ** tries++))
      }
    }
    this.wire = { send: m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }, close: () => { over = true; ws.close() }, desk: () => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'desk', key: this.desk.key, ...(this.desk.pin && { pin: this.desk.pin }), on: this.desk.on } satisfies ShareMsg)) } }
    this.flow(80); this.tell({ url: r.url, code: r.code }); connect()
  }

  // ---- through the artifact ----
  private async viaClaude() {
    const [room, user] = await Promise.all([claude!.use('room'), claude!.use('user')])
    if (!room) throw new Error('Live viewing is not available in this view. Open the portal on claude.ai while signed in.')
    if ((await user?.canEdit()) === false) throw new Error('Only the owner of this portal can share a live auction from here.')
    const old = this.token, code = /^[a-z2-9]{6}$/.test(old) ? old : Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
    const r = await room.join('watch-' + code); this.remember(code)
    let n = 0, line: Promise<unknown> = Promise.resolve(), last = 0, waiting = 0, over = false; const asked = new Map<string, unknown>()
    const post = (x: RoomMsg) => { line = line.then(async () => { const data = await pack(x), id = ++n, of = Math.ceil(data.length / PIECE); for (let i = 0; i < of; i++) { await r.emit('feed', { n: id, i, of, d: data.slice(i * PIECE, (i + 1) * PIECE) }).catch(() => {}); if (of > 1) await sleep(60) } }) }
    const send = (m: Feed) => { if (m.t === 'desk' || m.t === 'desk-ack') return; post(m.t === 'full' ? { ...m, players: this.custom() } : m); if (m.t === 'full') tellDesk() }
    // The auctioneer. Cards are checked one at a time, so requests are carried out in order.
    let chair: Card | null = null, check: Promise<unknown> = Promise.resolve(); const acks = new Map<string, Extract<RoomMsg, { t: 'desk-ack' }>>()
    const tellDesk = () => { const { key, on, name } = this.desk; if (key) void tagOf(key).then(tag => { if (!over) post({ t: 'desk', tag, id: chair?.id ?? '', name, on }) }) }
    const look = (peers: readonly Peer[]) => { check = check.then(async () => {
      const { key } = this.desk, cards = key ? (await Promise.all(peers.filter(p => !p.sameTab && p.presence.desk).map(p => genuine(key, code, p.presence.desk)))).filter(c => !!c) : []; if (over || key !== this.desk.key) return
      // The newest screen to open the link is the auctioneer.
      const top = cards.reduce<Card | null>((a, c) => (!a || c.at > a.at ? c : a), null); if (top && (!chair || top.at >= chair.at)) { const fresh = top.id !== chair?.id; chair = top; if (fresh || top.name !== this.desk.name) { this.tell({ desk: { ...this.desk, name: top.name } }); tellDesk() } }
      const online = !!chair && cards.some(c => c.id === chair!.id); if (online !== this.desk.online) this.tell({ desk: { ...this.desk, online } })
      for (const c of cards) if (c.m) {
        const had = acks.get(c.id), seen = this.done[c.id] ?? 0; if (c.n <= seen) { if (had?.n === c.n && c.n === seen && tries.get(c.id) !== c.mac) { tries.set(c.id, c.mac); post(had) } continue }
        let raw: unknown = null; try { raw = JSON.parse(c.m) } catch { /* refused below */ }
        const i = parseIntent(raw), r = c.id !== chair?.id ? { ok: false as const, error: 'The auctioneer screen is open somewhere else.' } : i ? this.s.fromDesk(c.name, i) : { ok: false as const, error: 'That request was not understood.' }
        this.done = Object.fromEntries([...Object.entries(this.done).filter(([k]) => k !== c.id), [c.id, c.n]].slice(-40)) as Record<string, number>; this.keep()
        const ack = { t: 'desk-ack' as const, id: c.id, n: c.n, ok: r.ok, ...(!r.ok && { error: r.error, ...(r.confirm && { confirm: true }) }) }; acks.set(c.id, ack); tries.set(c.id, c.mac); post(ack)
      }
    }).catch(() => {}) }
    const tries = new Map<string, string>()
    // Where the auctioneer's code leads. A new code gets a new room, and the old one closes.
    let door: { pin: string; room: Promise<Room | null> } | null = null
    const answer = () => { const { pin, key } = this.desk; if (door?.pin === pin) return; void door?.room.then(x => x?.leave()).catch(() => {}); door = !pin || over ? null : { pin, room: (async () => { const { room: at, box } = await lockUp(pin, code, key), x = await room.join(at); await x.presence({ box }); return x })().catch(() => null) } }
    const again = () => { if (waiting || over) return; waiting = window.setTimeout(() => { waiting = 0; last = Date.now(); this.full() }, Math.max(150, 2500 - (Date.now() - last))) }
    const off = r.onPeers(c => {
      look(c.peers)
      const people = c.peers.filter(p => p.kind === 'viewer' && !p.sameTab && !p.presence.desk); if (people.length !== this.viewers) this.tell({ viewers: people.length })
      // Newcomers, and anyone who missed a message, get the whole picture again.
      let want = c.joined.some(p => !p.sameTab); for (const p of c.updated) if (!p.sameTab && p.presence.need !== undefined && asked.get(p.peer) !== p.presence.need) { asked.set(p.peer, p.presence.need); want = true }
      if (want) again()
    })
    this.wire = { send, desk: () => { chair = this.desk.name ? chair : null; tellDesk(); answer() }, close: () => { over = true; void door?.room.then(x => x?.leave()).catch(() => {}); clearTimeout(waiting); off(); void line.then(() => r.leave()).catch(() => {}) } }
    // Very large rooms do not announce every arrival, so the whole picture is repeated for anyone it missed.
    const repeat = setInterval(() => { if ((this.viewers > 0 || this.desk.online) && Date.now() - last > 12_000) again() }, 6000), end = this.wire.close; this.wire.close = () => { clearInterval(repeat); end() }
    answer(); this.flow(250); this.full(); this.tell({ state: 'live', code: code.toUpperCase(), url: `${ARTIFACT}#watch-${code}` })
  }
}

/** Finds the auction an auctioneer code belongs to, and gives the address its link would open. */
export async function findDesk(pin: string): Promise<string> {
  if (CARRIER === 'server') { const r = await api<{ code: string; key: string }>('/api/desk-code', { pin }); return `/auctioneer/${r.code}?token=${r.key}` }
  const room = await claude!.use('room'); if (!room) throw new Error('Live auctions are not available in this view. Open the portal on claude.ai while signed in.')
  const { room: at, open } = await opener(pin), r = await room.join(at)
  try {
    const found = await new Promise<{ code: string; key: string } | null>(ok => { setTimeout(() => ok(null), 10_000); r.onPeers(c => { for (const p of c.peers) if (!p.sameTab && p.presence.box) void open(p.presence.box).then(x => { if (x) ok(x) }) }) })
    if (!found) throw new Error('No live auction has that auctioneer code. Check it with the host, whose page has to stay open.')
    return `/desk/${found.code}/${found.key}`
  } finally { void r.leave().catch(() => {}) }
}
