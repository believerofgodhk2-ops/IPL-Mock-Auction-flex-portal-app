import { diff, type PlayerInfo, type Records, type View } from '@auction/engine'
import type { ServerMsg, ShareMsg } from '../../../../packages/server/src/protocol.ts'
import { api, ARTIFACT, EMBED, MULTIPLAYER, pref, wsUrl } from './platform.ts'
import type { LocalSession } from './session.ts'

/**
 * Lets people watch a single-player auction, which runs in the host's browser.
 * With the app's server, a relay passes the feed on. Inside Claude, the artifact's live room does, and only its editors can send there.
 * The feed is what the host's screen shows. Nothing comes back except a request to send it again.
 */
type Feed = Exclude<ShareMsg, { t: 'ping' }>
interface Wire { send(m: Feed): void; close(): void }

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

export type RoomMsg = Exclude<Feed, { t: 'full' }> | { t: 'full'; view: View; now?: number; players: PlayerInfo[] | null }

export type ShareState = 'off' | 'starting' | 'live' | 'lost' | 'failed'
export class Share {
  state: ShareState = 'off'; url = ''; code = ''; viewers = 0; more = false; error = ''; needPass = false
  private wire: Wire | null = null; private fs = new Set<() => void>(); private sent: View | null = null; private stopView: (() => void) | null = null; private timer = 0; private beat: ReturnType<typeof setInterval> | null = null; private rev = 0; private token = ''
  private s: LocalSession; private key: string
  constructor(s: LocalSession) { this.s = s; this.key = String(s.snap!.view.config.seed) }
  get version() { return this.rev }
  subscribe = (f: () => void) => { this.fs.add(f); return () => { this.fs.delete(f) } }
  private tell(p: Partial<Pick<Share, 'state' | 'url' | 'code' | 'viewers' | 'more' | 'error' | 'needPass'>>) { Object.assign(this, p); this.rev++; for (const f of this.fs) f() }
  private custom() { const { view, players } = this.s.snap!; return view.config.pool === 'custom' ? players : null }

  /** Picks up the same link after a reload, if this auction was being shared. */
  resume() { try { const o = JSON.parse(pref.get('share') ?? 'null') as { key: string; token: string } | null; if (o?.key === this.key && o.token) { this.token = o.token; void this.start() } } catch { /* nothing saved */ } }
  async start(passcode?: string) {
    if (this.state === 'starting' || this.state === 'live') return
    this.tell({ state: 'starting', error: '' })
    try { if (CARRIER === 'server') await this.viaServer(false, passcode); else await this.viaClaude() } catch (e) { const m = (e as Error).message; this.tell({ state: 'failed', error: m, needPass: this.needPass || /passcode/i.test(m) }) }
  }
  async renew() { this.halt(); this.tell({ state: 'starting' }); try { if (CARRIER === 'server') await this.viaServer(true); else { this.token = ''; await this.viaClaude() } } catch (e) { this.tell({ state: 'failed', error: (e as Error).message }) } }
  stop() { this.wire?.send({ t: 'stop' }); this.halt(); this.token = ''; pref.set('share', null); this.tell({ state: 'off', url: '', code: '', viewers: 0 }) }
  /** Leaves quietly, so viewers wait for the host to come back. */
  close() { this.halt() }
  private halt() { this.stopView?.(); this.stopView = null; clearTimeout(this.timer); if (this.beat) clearInterval(this.beat); const w = this.wire; this.wire = null; w?.close(); this.sent = null }
  private remember(token: string) { this.token = token; pref.set('share', JSON.stringify({ key: this.key, token })) }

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
    this.beat = setInterval(() => { if (this.sent && (this.clock().running || this.s.snap!.view.core.phase === 'result')) this.wire?.send({ t: 'clock', clock: this.clock() }) }, gap > 100 ? 2000 : 1000)
  }

  // ---- through the app's server ----
  private async viaServer(renew: boolean, passcode?: string) {
    const open = () => api<{ code: string; token: string; url: string }>('/api/share', { token: this.token || undefined, renew, passcode, players: this.custom() ?? undefined })
    const r = await open(); renew = false; this.remember(r.token)
    let tries = 0, over = false, ws: WebSocket
    const connect = () => {
      ws = new WebSocket(wsUrl()); let ready = false
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: this.token }))
      ws.onmessage = e => { const m = JSON.parse(e.data as string) as ServerMsg; if (m.t !== 'viewers') return; if (!ready) { ready = true; tries = 0; this.full(); this.tell({ state: 'live', error: '' }) } if (m.n !== this.viewers || !!m.more !== this.more) this.tell({ viewers: m.n, more: !!m.more }) }
      ws.onclose = e => {
        if (over) return
        if (e.code === 4001) { over = true; this.halt(); return this.tell({ state: 'off', error: 'Sharing moved to another window.' }) }
        this.sent = null; this.tell({ state: 'lost' })
        // A restarted server has forgotten the auction, so the same link is opened again before reconnecting.
        setTimeout(async () => { if (over) return; try { this.remember((await open()).token) } catch { /* still away */ } if (!over) connect() }, Math.min(8000, 500 * 2 ** tries++))
      }
    }
    this.wire = { send: m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }, close: () => { over = true; ws.close() } }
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
    const send = (m: Feed) => { const x: RoomMsg = m.t === 'full' ? { ...m, players: this.custom() } : m; line = line.then(async () => { const data = await pack(x), id = ++n, of = Math.ceil(data.length / PIECE); for (let i = 0; i < of; i++) { await r.emit('feed', { n: id, i, of, d: data.slice(i * PIECE, (i + 1) * PIECE) }).catch(() => {}); if (of > 1) await sleep(60) } }) }
    const again = () => { if (waiting || over) return; waiting = window.setTimeout(() => { waiting = 0; last = Date.now(); this.full() }, Math.max(150, 2500 - (Date.now() - last))) }
    const off = r.onPeers(c => {
      const people = c.peers.filter(p => p.kind === 'viewer' && !p.sameTab); if (people.length !== this.viewers) this.tell({ viewers: people.length })
      // Newcomers, and anyone who missed a message, get the whole picture again.
      let want = c.joined.some(p => !p.sameTab); for (const p of c.updated) if (!p.sameTab && p.presence.need !== undefined && asked.get(p.peer) !== p.presence.need) { asked.set(p.peer, p.presence.need); want = true }
      if (want) again()
    })
    this.wire = { send, close: () => { over = true; clearTimeout(waiting); off(); void line.then(() => r.leave()).catch(() => {}) } }
    // Very large rooms do not announce every arrival, so the whole picture is repeated for anyone it missed.
    const repeat = setInterval(() => { if (this.viewers > 0 && Date.now() - last > 12_000) again() }, 6000), end = this.wire.close; this.wire.close = () => { clearInterval(repeat); end() }
    this.flow(250); this.full(); this.tell({ state: 'live', code: code.toUpperCase(), url: `${ARTIFACT}#watch-${code}` })
  }
}
