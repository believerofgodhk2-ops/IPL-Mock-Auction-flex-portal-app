import { appFile } from './appfile.ts'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { extname, join, normalize, resolve } from 'node:path'
import { timingSafeEqual, createHash } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'
import { Auction, clean, TEAM_IDS, type Config, type Mode, type PlayerInfo, type TeamId } from '@auction/engine'
import { sanitisePool } from '@auction/engine/import'
import { poolDef, Room } from './room.ts'
import { pageOf } from './audience.ts'
import { parseShare, Relay } from './relay.ts'
import { Store, type SavedPerson } from './store.ts'
import { roomCode, shortId, Tokens } from './tokens.ts'
import { isTeam, parseMessage } from './validate.ts'

export interface Options { port: number; publicUrl: string; dbPath: string; webDir?: string; secret?: string; hostPasscode?: string; origins?: string[]; trustProxy?: boolean; photoUrl?: string; /** SHA-256 fingerprints of the keys the Android app is signed with. */ androidCerts?: string[]; androidApp?: string; ttlDays?: number; /** Live connections for viewers across all auctions. Anyone beyond this gets the cached feed instead, so nobody is turned away. */ liveViewers?: number }
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv; charset=utf-8', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.apk': 'application/vnd.android.package-archive' }

class Bucket {
  private m = new Map<string, { n: number; t: number }>()
  private rate: number; private burst: number
  constructor(rate: number, burst: number) { this.rate = rate; this.burst = burst }
  take(k: string) {
    const now = Date.now(), b = this.m.get(k) ?? { n: this.burst, t: now }
    b.n = Math.min(this.burst, b.n + ((now - b.t) / 1000) * this.rate); b.t = now; this.m.set(k, b)
    if (this.m.size > 5000) for (const [x, y] of this.m) if (now - y.t > 600_000) this.m.delete(x)
    if (b.n < 1) return false
    b.n--; return true
  }
}

export async function startServer(o: Options) {
  const store = new Store(o.dbPath), publicUrl = o.publicUrl.replace(/\/+$/, '')
  const photo = o.photoUrl && /^https:\/\/[^\s;,'"]+$/.test(o.photoUrl) && /\{(slug|name)\}/.test(o.photoUrl.replace(/^https:\/\/[^/]*/, '')) ? o.photoUrl : null
  if (o.photoUrl && !photo) console.warn('PHOTO_URL was ignored. It must start with https:// and contain {slug} or {name} after the site name.')
  const tokens = new Tokens(o.secret || store.secret()), deps = { store, tokens, publicUrl }
  const rooms = new Map<string, Room>()
  const relays = new Map<string, Relay>()
  /** Codes of single-player auctions whose host has replaced them. */ const replaced = new Set<string>()
  const get = (code: string): Room | null => {
    if (!/^[A-Z2-9]{6}$/.test(code)) return null
    const r = rooms.get(code); if (r) return r
    const saved = store.load(code); if (!saved) return null
    const room = new Room(saved, deps, true); rooms.set(code, room); return room
  }
  const watchUrl = (r: Relay) => `${publicUrl}/watch/${r.code}?token=${tokens.sign({ k: 'view', r: r.code, v: r.v })}`
  const creates = new Bucket(0.1, 10), joins = new Bucket(1, 30), codes = new Bucket(0.2, 12)
  const allowed = new Set([new URL(publicUrl).origin, 'capacitor://localhost', 'https://localhost', 'http://localhost', 'app://auction', ...(o.origins ?? [])])
  const okOrigin = (x?: string) => !x || allowed.has(x) || (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(x))
  const ip = (q: IncomingMessage) => (o.trustProxy && String(q.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim()) || q.socket.remoteAddress || '?'

  let offered: ReturnType<typeof appFile> | null = null // the files do not change while the server runs
  const json = (s: ServerResponse, code: number, body: unknown) => { s.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); s.end(JSON.stringify(body)) }
  const body = (q: IncomingMessage, limit = 1_000_000) => new Promise<Record<string, unknown>>((ok, bad) => {
    let n = 0; const parts: Buffer[] = []
    q.on('data', (c: Buffer) => { if ((n += c.length) > limit) { bad(new Error('too large')); q.destroy() } else parts.push(c) })
    q.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); v && typeof v === 'object' && !Array.isArray(v) ? ok(v) : bad(new Error('bad json')) } catch { bad(new Error('bad json')) } })
    q.on('error', bad)
  })
  const passOk = (v: unknown) => { const h = (x: string) => createHash('sha256').update(x).digest(); return timingSafeEqual(h(String(v ?? '')), h(o.hostPasscode!)) }

  async function api(q: IncomingMessage, s: ServerResponse, path: string) {
    if (path === '/api/health') return json(s, 200, { ok: true, rooms: rooms.size, viewers: watching })
    if (path === '/api/app') return json(s, 200, (offered ??= appFile(web)))
    if (path === '/api/config') return json(s, 200, { publicUrl, passcode: !!o.hostPasscode, photoUrl: photo })
    if (path === '/api/rooms' && q.method === 'POST') {
      if (!creates.take(ip(q))) return json(s, 429, { error: 'Too many rooms created. Wait a minute and try again.' })
      const b = await body(q)
      if (o.hostPasscode && !passOk(b.passcode)) return json(s, 401, { error: 'That host passcode is not right.' })
      const mode = b.mode as Mode; if (mode !== 'open' && mode !== 'assigned') return json(s, 400, { error: 'Choose open lobby or host-assigned.' })
      let pool: PlayerInfo[] | null = null
      if (b.pool === 'custom') { const p = sanitisePool(b.players); if (typeof p === 'string') return json(s, 400, { error: p }); pool = p }
      const seconds = [30, 20, 15, 10, 5].includes(b.seconds as number) ? (b.seconds as Config['seconds']) : 30, team = isTeam(b.team) ? b.team : null
      const seed = Number.isInteger(b.seed) ? (b.seed as number) : Math.floor(Math.random() * 2 ** 31)
      const config: Config = { mode, wisher: b.wisher === true, pool: pool ? 'custom' : 'official', seconds, speed: 1, seed, allowDuplicate: b.allowDuplicate === true }
      const a = Auction.create(poolDef(pool), config, team ? { [team]: 'human' } : {})
      const host: SavedPerson = { id: shortId(), name: clean(b.name, 24) || 'Host', role: 'host', team, version: 1, lastId: 0 }
      let code = roomCode(); while (store.load(code)) code = roomCode()
      const saved = { code, createdAt: Date.now(), state: a.s, pool, people: [host], invites: Object.fromEntries(TEAM_IDS.filter(t => t !== team).map(t => [t, { v: 1, person: null }])) }
      store.create(saved); const room = new Room(saved, deps); rooms.set(code, room)
      return json(s, 201, { code, token: room.seatToken(host) })
    }
    // A host sharing a single-player auction. Sending the token back reopens the same link, or replaces it with renew.
    if (path === '/api/share' && q.method === 'POST') {
      if (!creates.take(ip(q))) return json(s, 429, { error: 'Too many attempts. Wait a minute and try again.' })
      const b = await body(q), had = b.token ? tokens.verify(String(b.token)) : null, old = had?.k === 'relay' ? had : null
      if (!old && o.hostPasscode && !passOk(b.passcode)) return json(s, 401, { error: 'That host passcode is not right.' })
      let pool: PlayerInfo[] | null = null
      if (b.players) { const p = sanitisePool(b.players); if (typeof p === 'string') return json(s, 400, { error: p }); pool = p }
      if (relays.size >= 500 && !(old && relays.has(old.r))) return json(s, 503, { error: 'The server is sharing as many auctions as it can. Try again later.' })
      if (old && replaced.has(old.r)) return json(s, 403, { error: 'This viewer link was replaced from another window.' })
      // Replacing gives a new code as well as a new link, because the old link has the old code in it and a code is enough to watch.
      const fresh = b.renew === true || !old
      if (old && fresh) { if (replaced.size > 5000) replaced.clear(); replaced.add(old.r); relays.get(old.r)?.drop('The host replaced this viewer link.'); relays.delete(old.r) }
      let code = fresh ? roomCode() : old!.r; while (fresh && (relays.has(code) || replaced.has(code) || store.load(code))) code = roomCode()
      let r = relays.get(code)
      if (r && old && old.v !== r.v) return json(s, 403, { error: 'This viewer link was replaced from another window.' })
      if (r) r.use(pool); else relays.set(code, (r = new Relay(code, fresh ? 1 : old!.v, pool, publicUrl)))
      return json(s, 200, { code, token: tokens.sign({ k: 'relay', r: code, v: r.v }), url: watchUrl(r) })
    }
    // The same small answers for a whole audience. They carry cache headers, so a content network can serve any number of viewers.
    const w = path.match(/^\/api\/watch\/([A-Z2-9]{6})\/(state|pool|results)$/)
    if (w && (q.method === 'GET' || q.method === 'HEAD')) {
      const c = tokens.verify(new URL(q.url!, 'http://x').searchParams.get('token') ?? ''), t = c?.k === 'view' && c.r === w[1] ? c : null
      if (!t) return json(s, 403, { error: 'This viewer link is not valid. Ask the host for a new one.' })
      const live = relays.get(t.r), r = live ? null : get(t.r)
      if (replaced.has(t.r)) return json(s, 410, { error: 'This viewer link was replaced. Ask the host for the new one.' })
      if (!live && !r) return json(s, 404, { error: 'This auction is not live right now.' })
      if (live ? live.v !== t.v : !r!.linkOk(t.v)) return json(s, 410, { error: 'This viewer link was replaced. Ask the host for the new one.' })
      const page = w[2] === 'state' ? (live ?? r)!.state() : w[2] === 'pool' ? pageOf((live ?? r)!.poolOf()) : live ? live.results() : r!.resultsPage()
      if (!page) return json(s, 404, { error: 'This auction is not live right now.' })
      const zip = /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? '')), age = w[2] === 'state' ? 1 : w[2] === 'pool' ? 300 : 5
      s.writeHead(200, { 'content-type': 'application/json', 'cache-control': `public, max-age=${age}, s-maxage=${age}, stale-while-revalidate=${age * 2}`, vary: 'accept-encoding', ...(zip && { 'content-encoding': 'gzip' }) })
      return void s.end(q.method === 'HEAD' ? undefined : zip ? page.zip : page.body)
    }
    // The auctioneer's link, for a room or a single-player auction. It asks for a name and gives back a seat.
    if (path === '/api/desk-code' && q.method === 'POST') {
      if (!codes.take(ip(q))) return json(s, 429, { error: 'Too many attempts. Wait a moment and try again.' })
      const b = await body(q, 1000), pin = /^[A-Z2-9]{8}$/.test(String(b.pin)) ? String(b.pin) : ''
      if (pin) for (const r of relays.values()) { const key = r.keyFor(pin); if (key) return json(s, 200, { code: r.code, key }) }
      return json(s, 404, { error: 'No live auction has that auctioneer code. Check it with the host, whose page has to stay open.' })
    }
    const k = path.match(/^\/api\/desk\/([A-Z2-9]{6})$/)
    if (k && q.method === 'POST') {
      if (!joins.take(ip(q))) return json(s, 429, { error: 'Too many attempts. Wait a moment and try again.' })
      const b = await body(q, 10_000), name = clean(b.name, 24) || 'Auctioneer', live = relays.get(k[1]!)
      if (live) return !live.deskOpen ? json(s, 404, { error: 'The host is not connected yet. Try again in a moment.' }) : live.deskOk(b.invite) ? json(s, 200, { code: live.code, token: tokens.sign({ k: 'chair', r: live.code, key: String(b.invite), name, v: 1 }) }) : json(s, 403, { error: 'This auctioneer link was replaced. Ask the host for a new one.' })
      const r = get(k[1]!), c = tokens.verify(String(b.invite ?? '')); if (!r) return json(s, 404, { error: 'This auction is not live right now. Try again once the host is back.' })
      if (c?.k !== 'invite' || c.r !== r.code || c.team !== 'DESK') return json(s, 403, { error: 'This auctioneer link is not valid. Ask the host for a new one.' })
      const p = r.joinDesk(c.v, name); return typeof p === 'string' ? json(s, 403, { error: p }) : json(s, 200, { code: r.code, token: r.seatToken(p) })
    }
    const m = path.match(/^\/api\/rooms\/([A-Za-z0-9]{6})(\/join|\/watch)?$/), room = m && get(m[1]!.toUpperCase())
    if (m) {
      if (!joins.take(ip(q))) return json(s, 429, { error: 'Too many attempts. Wait a moment and try again.' })
      // A single-player auction has a code as well, and it works the same way for watching.
      const shared = !room && relays.get(m[1]!.toUpperCase())
      if (shared) return m[2] === '/watch' && q.method === 'POST' ? json(s, 200, { url: watchUrl(shared) }) : json(s, 403, { error: 'That code is for watching a single player auction. Choose Spectate to use it.' })
      if (!room) return json(s, 404, { error: 'No room has that code.' })
      if (!m[2] && q.method === 'GET') return json(s, 200, { code: room.code, mode: room.mode, phase: room.auction.s.phase, pool: room.auction.s.config.pool })
      // Spectating with the room code needs no name, no seat and no approval.
      if (m[2] === '/watch' && q.method === 'POST') return json(s, 200, { url: room.viewerUrl() })
      if (m[2] === '/join' && q.method === 'POST') {
        const b = await body(q, 10_000); let p: SavedPerson | string
        if (b.invite) {
          const c = tokens.verify(String(b.invite))
          if (!c || c.k !== 'invite' || c.r !== room.code || !isTeam(c.team)) return json(s, 403, { error: 'This invitation link is not valid for this room.' })
          const seat = tokens.verify(String(b.seat ?? '')), held = seat?.k === 'seat' && seat.r === room.code ? room.person(seat.p) : undefined
          p = room.joinInvite(c.team as TeamId, c.v, String(b.name ?? ''), held && held.version === seat!.v ? held.id : undefined)
        } else p = room.join(String(b.name ?? ''), b.spectator === true)
        return typeof p === 'string' ? json(s, 403, { error: p }) : json(s, 200, { code: room.code, token: room.seatToken(p) })
      }
    }
    json(s, 404, { error: 'Not found' })
  }

  const web = o.webDir && existsSync(o.webDir) ? resolve(o.webDir) : null
  const zipped = new Map<string, Buffer>() // the web build does not change while the server runs
  function files(q: IncomingMessage, s: ServerResponse, path: string) {
    if (!web) return json(s, 404, { error: 'Web build not found. Run npm run build.' })
    let f = resolve(join(web, normalize(decodeURIComponent(path))))
    const hit = f.startsWith(web) && existsSync(f) && statSync(f).isFile()
    if (!hit) { if (extname(path) && !path.startsWith('/room/') && !path.startsWith('/watch/')) { s.writeHead(404).end(); return } f = join(web, 'index.html') } // deep links load the app
    const html = f.endsWith('.html')
    const zip = /\.(html|js|css|json|svg|webmanifest|csv)$/.test(f) && /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? ''))
    if (zip && !zipped.has(f)) zipped.set(f, gzipSync(readFileSync(f)))
    s.writeHead(200, { ...(zip ? { 'content-encoding': 'gzip' } : { 'content-length': statSync(f).size }), ...(f.endsWith('.apk') && { 'content-disposition': 'attachment' }), vary: 'accept-encoding', 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'cache-control': /[/\\]assets[/\\]/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(html && { 'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://upload.wikimedia.org${photo ? ' ' + new URL(photo).origin : ''}; connect-src 'self' ws: wss: https://en.wikipedia.org; frame-ancestors 'none'; base-uri 'none'` }) })
    if (q.method === 'HEAD') return void s.end()
    if (zip) return void s.end(zipped.get(f))
    createReadStream(f).pipe(s)
  }

  // Android asks for this file before it lets the installed app open this site's links.
  const certs = (o.androidCerts ?? []).map(x => x.trim().toUpperCase()).filter(x => { const ok = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x); if (!ok) console.warn('An ANDROID_CERT_SHA256 value was ignored. It must be 32 pairs separated by colons.'); return ok })
  const links = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: o.androidApp || 'com.mockauction.app', sha256_cert_fingerprints: certs } }])

  const http = createServer((q, s) => {
    const origin = q.headers.origin, path = (q.url ?? '/').split('?')[0]!
    s.setHeader('x-content-type-options', 'nosniff'); s.setHeader('referrer-policy', 'no-referrer'); s.setHeader('x-frame-options', 'DENY')
    if (publicUrl.startsWith('https:')) s.setHeader('strict-transport-security', 'max-age=31536000')
    if (path.startsWith('/api/')) {
      if (!okOrigin(origin)) return json(s, 403, { error: 'Origin not allowed' })
      if (origin) { s.setHeader('access-control-allow-origin', origin); s.setHeader('vary', 'origin'); s.setHeader('access-control-allow-headers', 'content-type') }
      if (q.method === 'OPTIONS') { s.writeHead(204).end(); return }
      api(q, s, path).catch(e => { if (!s.headersSent) json(s, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'That upload is too large.' : 'That request could not be read.' }) })
      return
    }
    if (q.method !== 'GET' && q.method !== 'HEAD') { s.writeHead(405).end(); return }
    if (path === '/.well-known/assetlinks.json') { if (!certs.length) return json(s, 404, { error: 'No Android app is linked to this site.' }); s.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' }); return void s.end(q.method === 'HEAD' ? undefined : links) }
    try { files(q, s, path) } catch { s.writeHead(400).end() }
  })

  let watching = 0
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
  http.on('upgrade', (q, sock, head) => {
    if ((q.url ?? '').split('?')[0] !== '/ws' || !okOrigin(q.headers.origin)) { sock.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return sock.destroy() }
    wss.handleUpgrade(q, sock, head, ws => wss.emit('connection', ws))
  })
  const alive = new WeakMap<WebSocket, boolean>()
  wss.on('connection', (ws: WebSocket) => {
    let room: Room | null = null, who: SavedPerson | null = null, strikes = 0, relay: Relay | null = null, role: 'seat' | 'viewer' | 'sharer' | 'chair' = 'seat', signed = false
    let limit = new Bucket(15, 40); alive.set(ws, true)
    const bye = (reason: string, code = 4000) => { ws.send(JSON.stringify({ t: 'bye', reason })); ws.close(code) }
    const late = setTimeout(() => { if (!signed) bye('No sign-in received.', 4002) }, 8000)
    ws.on('pong', () => alive.set(ws, true)); ws.on('error', () => {})
    ws.on('message', (data, bin) => {
      if (!limit.take('x')) { if (++strikes > 60) bye('Too many messages.', 4008); return }
      const raw = bin ? '' : String(data)
      if (role === 'sharer') { const x = parseShare(raw); if (!x) { if (++strikes > 10) bye('Too many invalid messages.', 4008); return } if (x.t === 'stop') { relays.delete(relay!.code); relay!.drop('The host stopped sharing this auction.'); return ws.close(1000) } return relay!.fromHost(ws, x) }
      // Only a sharing host sends anything large.
      if (raw.length > 32 * 1024) return bye('That message is too large.', 1009)
      const m = parseMessage(raw)
      if (!m) { if (++strikes > 10) bye('Too many invalid messages.', 4008); else ws.send(JSON.stringify({ t: 'ack', id: 0, ok: false, error: 'That message was not understood.' })); return }
      if (m.t === 'hello') {
        if (signed) return
        const c = tokens.verify(m.token)
        if (c?.k === 'view') {
          const live = relays.get(c.r), r = live ? null : get(c.r)
          if (replaced.has(c.r)) return bye('This viewer link was replaced. Ask the host for the new one.', 4003)
          if (!live && !r) { ws.send(JSON.stringify({ t: 'bye', reason: 'This auction is not live right now.' })); return ws.close(4004) } // the page keeps trying, so it opens when the host is back
          if (live ? c.v !== live.v : !r!.linkOk(c.v)) return bye('This viewer link was replaced. Ask the host for the new one.', 4003)
          if (watching >= (o.liveViewers ?? 10_000)) return ws.close(4006) // the page carries on with the cached feed
          watching++; (live ?? r)!.watch(ws)
          clearTimeout(late); signed = true; role = 'viewer'; relay = live ?? null; room = r; return
        }
        if (c?.k === 'chair') {
          const live = relays.get(c.r); if (replaced.has(c.r)) return bye('This auctioneer link was replaced. Ask the host for the new one.', 4003)
          if (!live?.deskOpen) { ws.send(JSON.stringify({ t: 'bye', reason: 'This auction is not live right now.' })); return ws.close(4004) }
          if (!live.deskOk(c.key)) return bye('This auctioneer link was replaced. Ask the host for a new one.', 4003)
          clearTimeout(late); signed = true; role = 'chair'; relay = live; return live.sit(ws, c.name)
        }
        if (c?.k === 'relay') {
          const live = relays.get(c.r); if (!live || c.v !== live.v) return bye('Sharing has to be started again.', 4003)
          clearTimeout(late); signed = true; role = 'sharer'; relay = live; limit = new Bucket(40, 120); return live.hostJoin(ws)
        }
        const r = c?.k === 'seat' ? get(c.r) : null, p = c?.k === 'seat' && r ? r.person(c.p) : undefined
        if (!r || !p || c!.v !== p.version) return bye('Your seat in this room is no longer valid.', 4003)
        clearTimeout(late); signed = true; room = r; who = p; return r.connect(ws, p)
      }
      // Viewers can check the time and read finished results. Everything else is refused here, before it can reach an auction.
      if (role === 'viewer') return m.t === 'ping' ? ws.send(JSON.stringify({ t: 'pong', c: m.c, now: Date.now() })) : m.t === 'records' ? (relay ? relay.ask(ws, m.id) : room!.results(ws, m.id)) : ws.send(JSON.stringify({ t: 'ack', id: m.id, ok: false, error: 'Viewers can watch but not take part.' }))
      if (role === 'chair') return m.t === 'ping' ? ws.send(JSON.stringify({ t: 'pong', c: m.c, now: Date.now() })) : m.t === 'intent' ? relay!.fromChair(ws, m.id, m.i) : m.t === 'records' ? relay!.ask(ws, m.id) : ws.send(JSON.stringify({ t: 'ack', id: m.id, ok: false, error: 'Only the host can do that.' }))
      if (!room || !who) return bye('Sign in first.', 4002)
      if (room.person(who.id) !== who) return bye('The host removed you from this room.', 4003)
      room.handle(ws, who, m)
    })
    ws.on('close', () => { clearTimeout(late); if (role === 'viewer') watching--; if (relay) relay.leave(ws); else if (role === 'viewer') room?.unwatch(ws); else if (room && who) room.disconnect(ws, who) })
  })

  const loop = setInterval(() => { for (const [c, r] of rooms) { try { r.tick() } catch (e) { console.error(`room ${c}`, e) } } }, 100)
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!alive.get(ws)) { ws.terminate(); continue } alive.set(ws, false); ws.ping() } }, 15_000)
  const sweep = setInterval(() => { for (const [c, r] of rooms) if (!r.connected && Date.now() - r.idleSince > 3_600_000) { r.save(); rooms.delete(c) } for (const [c, r] of relays) if (r.idle) { r.drop('This auction is over.'); relays.delete(c) } store.prune(Date.now() - (o.ttlDays ?? 30) * 86_400_000) }, 600_000)
  await new Promise<void>(ok => http.listen(o.port, ok))
  const addr = http.address(), port = typeof addr === 'object' && addr ? addr.port : o.port
  return { port, rooms, relays, store, async stop() { clearInterval(loop); clearInterval(beat); clearInterval(sweep); for (const r of rooms.values()) r.shutdown(); for (const r of relays.values()) r.close(); for (const c of wss.clients) c.terminate(); wss.close(); await new Promise(ok => http.close(ok)); store.close() } }
}
