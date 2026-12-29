import { afterEach, expect, it } from 'vitest'
import WebSocket from 'ws'
import { applyPatch, Auction, diff, makeView, type View } from '@auction/engine'
import { startServer } from '../src/app.ts'
import { poolDef } from '../src/room.ts'

type Srv = Awaited<ReturnType<typeof startServer>>
let srv: Srv | null = null; const socks: WebSocket[] = []
const boot = async (x = {}) => (srv = await startServer({ port: 0, publicUrl: 'https://auction.example.com', dbPath: ':memory:', ...x }))
afterEach(async () => { socks.splice(0).forEach(w => w.terminate()); await srv?.stop(); srv = null })
const post = async (path: string, body: object) => { const r = await fetch(`http://localhost:${srv!.port}${path}`, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...((await r.json()) as { code: string; token: string; url: string; error?: string }) } }
const until = async (f: () => unknown) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 4000) throw new Error('timed out: ' + f); await new Promise(r => setTimeout(r, 10)) } }
const link = (url: string) => new URL(url).searchParams.get('token')!
class C {
  view?: View; msgs: Record<string, any>[] = []; closed = 0; ws: WebSocket; id = 0
  constructor(token: string) { this.ws = new WebSocket(`ws://localhost:${srv!.port}/ws`); socks.push(this.ws); this.ws.on('open', () => this.send({ t: 'hello', token })); this.ws.on('error', () => {}); this.ws.on('close', c => (this.closed = c)); this.ws.on('message', d => { const m = JSON.parse(String(d)); this.msgs.push(m); if (m.t === 'init') { this.view = m.view; this.id = m.seq } if (m.t === 'patch') this.view = applyPatch(this.view!, m.p) }) }
  send(m: object) { this.ws.send(JSON.stringify(m)) }
  async ask(m: object) { const id = ++this.id; this.send({ id, ...m }); await until(() => this.msgs.some(x => x.id === id)); return this.msgs.find(x => x.id === id)! }
}
const room = async (o = {}) => { const r = await post('/api/rooms', { mode: 'open', name: 'Asha', team: 'CSK', wisher: true, ...o }), host = new C(r.token); await until(() => host.view); return { code: r.code, host } }

it('a viewer link shows the live room and can change nothing', async () => {
  await boot(); const { code, host } = await room(), { url } = await host.ask({ t: 'viewer' }); expect(url).toMatch(new RegExp(`^https://auction.example.com/watch/${code}\\?token=`))
  const v = new C(link(url)); await until(() => v.view); expect(v.msgs[0]!.you).toEqual({ id: 'viewer', role: 'spectator', team: null }); expect(v.view!.config.seed).toBe(0)
  await host.ask({ t: 'intent', i: { t: 'start' } }); await until(() => v.view!.lot); for (const r of srv!.rooms.values()) r.auction.s.lot!.intro = 1; await until(() => !host.view!.core.intro)
  const before = JSON.stringify(srv!.rooms.get(code)!.auction.s.teams), nav = host.view!.core.nav
  for (const m of [{ t: 'intent', i: { t: 'bid', lot: 1, price: 75 } }, { t: 'intent', i: { t: 'pause' } }, { t: 'intent', i: { t: 'hammer', nav } }, { t: 'intent', i: { t: 'purse', team: 'MI', lakh: 9 } }, { t: 'claim', team: 'MI' }, { t: 'assign', person: 'x', team: 'MI' }, { t: 'remove', person: 'x' }, { t: 'invite', team: 'MI' }, { t: 'viewer', renew: true }]) { const r = await v.ask(m); expect([m.t, r.ok, r.error]).toEqual([m.t, false, 'Viewers can watch but not take part.']) }
  expect(JSON.stringify(srv!.rooms.get(code)!.auction.s.teams)).toBe(before); expect(host.view!.core.paused).toBe(false)
  await host.ask({ t: 'intent', i: { t: 'bid', lot: 1, price: host.view!.core.next } }); await until(() => v.view!.lot!.leader === 'CSK'); expect(v.view!.lot).toEqual(host.view!.lot)
  expect((await v.ask({ t: 'records' })).records.audit).toEqual([]); await until(() => host.msgs.findLast(m => m.t === 'room')!.room.viewers === 1); expect(host.msgs.findLast(m => m.t === 'room')!.room).toMatchObject({ viewers: 1, people: [{ name: 'Asha' }] })
})
it('replacing the link disconnects old viewers, and forged or reused tokens fail', async () => {
  await boot(); const { host, code } = await room(), a = (await host.ask({ t: 'viewer' })).url, v = new C(link(a)); await until(() => v.view)
  const b = (await host.ask({ t: 'viewer', renew: true })).url; expect(b).not.toBe(a); await until(() => v.closed === 4003)
  const old = new C(link(a)); await until(() => old.closed === 4003); const fake = new C(link(b).slice(0, -2) + 'xx'); await until(() => fake.closed === 4003); const ok = new C(link(b)); await until(() => ok.view)
  const inv = (await host.ask({ t: 'invite', team: 'MI' })).url; const cross = new C(link(inv)); await until(() => cross.closed === 4003)
  expect((await post(`/api/rooms/${code}/join`, { name: 'x', invite: link(b) })).status).toBe(403)
  const r = await post(`/api/rooms/${code}/join`, { name: 'Player' }), p = new C(r.token); await until(() => p.view); expect((await p.ask({ t: 'viewer', renew: true })).error).toMatch(/Only the host/)
})
it('relays a single-player auction one way, and waits when the host drops', async () => {
  await boot(); const s = await post('/api/share', {}), a = Auction.create(poolDef(null), { mode: 'single', wisher: false, pool: 'official', seconds: 30, speed: 1, seed: 5, allowDuplicate: false }, { CSK: 'human' })
  expect(s.url).toContain('/watch/' + s.code); const early = new C(link(s.url)), h = new C(s.token); await until(() => h.msgs.some(m => m.t === 'viewers')); let view = makeView(a); h.send({ t: 'full', view }); await until(() => early.view); const late = new C(link(s.url)); await until(() => late.view)
  a.act({ host: true, team: 'CSK', name: 'Asha' }, { t: 'start' }); a.advance(8000); a.act({ host: true, team: 'CSK', name: 'Asha' }, { t: 'bid', lot: 1, price: a.nextPrice() }); const next = makeView(a); h.send({ t: 'part', p: diff(view, next) }); view = next
  for (const v of [early, late]) { await until(() => v.view!.lot?.leader === 'CSK'); expect(v.view!.teams).toEqual(view.teams) }
  const seen = h.msgs.length; late.send({ t: 'part', p: { teams: {} } }); late.send({ t: 'full', view }); expect((await late.ask({ t: 'intent', i: { t: 'pause' } })).error).toMatch(/not take part|not understood/); expect(h.msgs.slice(seen).filter(m => m.t !== 'viewers')).toEqual([])
  h.send({ t: 'part', p: { teams: { XXX: {} } } }); h.send({ t: 'part', p: { lot: 7 } }); await new Promise(r => setTimeout(r, 80)); expect(late.view!.lot!.leader).toBe('CSK')
  h.ws.close(); await until(() => late.view!.core.paused); expect(late.view!.core.pauseReason).toMatch(/Waiting for the host/)
  const h2 = new C((await post('/api/share', { token: s.token })).token); await until(() => h2.msgs.length); h2.send({ t: 'full', view }); await until(() => !late.view!.core.paused)
  h2.send({ t: 'stop' }); await until(() => late.closed === 4003); const gone = new C(link(s.url)); await until(() => gone.closed === 4004)
})
it('sharing obeys the host passcode, and a restarted server reopens the same link', async () => {
  await boot({ hostPasscode: 'gate', secret: 's' }); expect((await post('/api/share', {})).status).toBe(401); const s = await post('/api/share', { passcode: 'gate' }); expect(s.status).toBe(200)
  await srv!.stop(); await boot({ hostPasscode: 'gate', secret: 's' }); const again = await post('/api/share', { token: s.token }); expect([again.code, again.url]).toEqual([s.code, s.url])
})

it('has no viewer limit: past the live connections a server holds, viewers get one shared cached page', async () => {
  await boot({ liveViewers: 3 }); const { host, code } = await room(), { url } = await host.ask({ t: 'viewer' }), t = link(url)
  const vs = Array.from({ length: 3 }, () => new C(t)); for (const v of vs) await until(() => v.view); const extra = new C(t); await until(() => extra.closed === 4006)
  const get = (what: string, token = t) => fetch(`http://localhost:${srv!.port}/api/watch/${code}/${what}?token=${token}`), one = await get('state'); expect(one.status).toBe(200); expect(one.headers.get('cache-control')).toMatch(/public, max-age=1, s-maxage=1/); expect(one.headers.get('vary')).not.toMatch(/origin/)
  const many = await Promise.all(Array.from({ length: 40 }, () => get('state').then(r => r.text()))); expect(new Set(many).size).toBeLessThanOrEqual(2) // the same bytes for everyone
  const m = JSON.parse(many[0]!); expect(m).toMatchObject({ t: 'init', you: { role: 'spectator' }, pool: null }); expect(m.view.config.seed).toBe(0)
  await host.ask({ t: 'intent', i: { t: 'start' } }); await new Promise(r => setTimeout(r, 1000)); expect((await (await get('state')).json()).view.lot.no).toBe(1); expect((await (await get('results')).json()).audit).toEqual([])
  vs[0]!.ws.close(); await new Promise(r => setTimeout(r, 100)); const back = new C(t); await until(() => back.view)
  await host.ask({ t: 'viewer', renew: true }); expect((await get('state')).status).toBe(410); expect((await get('state', t.slice(0, -2) + 'xx')).status).toBe(403)
})
it('the host creates the link, then everyone taking part can share it, and spectators cannot', async () => {
  await boot(); const { host, code } = await room(), j = await post(`/api/rooms/${code}/join`, { name: 'Ravi' }), p = new C(j.token); await until(() => p.view)
  expect((await p.ask({ t: 'viewer' })).error).toMatch(/not opened/); const a = await host.ask({ t: 'viewer' }); await until(() => p.msgs.some(m => m.t === 'room' && m.room.open)); expect((await p.ask({ t: 'viewer' })).url).toBe(a.url); expect((await p.ask({ t: 'viewer', renew: true })).error).toMatch(/Only the host/); expect((await host.ask({ t: 'viewer' })).url).toBe(a.url)
  // The room code alone lets anyone watch too, with no name, seat or approval, at any point
  await host.ask({ t: 'intent', i: { t: 'start' } }); const v = new C(link((await post(`/api/rooms/${code}/watch`, {})).url)); await until(() => v.view?.lot); expect(v.msgs[0]!.room.people.map((x: { name: string }) => x.name).sort()).toEqual(['Asha', 'Ravi'])
})
it('a viewer on a stalled line is skipped, then caught up, while everyone else stays in step', async () => {
  await boot(); const { host, code } = await room(), t = link((await host.ask({ t: 'viewer' })).url), a = new C(t), slow = new C(t); await until(() => a.view && slow.view); (slow.ws as any)._socket.pause()
  const r = srv!.rooms.get(code)!, fat = 'x'.repeat(400_000); for (let i = 0; i < 40; i++) { (r as any).cast({ t: 'pong', c: i, now: 0, fat }); await new Promise(f => setTimeout(f, 5)) }
  await until(() => a.msgs.filter(m => m.t === 'pong').length === 40); await host.ask({ t: 'intent', i: { t: 'start' } }); await until(() => a.view!.lot); (slow.ws as any)._socket.resume(); await until(() => slow.view!.lot?.no === 1); expect(slow.msgs.filter(m => m.t === 'pong').length).toBeLessThan(40); expect(slow.view!.teams).toEqual(a.view!.teams)
})
it('the server speaks once for the whole room: host, bidders, live viewers and cached viewers get the same lines', async () => {
  await boot(); const { code, host } = await room(), { url } = await host.ask({ t: 'viewer' }), v = new C(link(url)); await until(() => v.view); await host.ask({ t: 'intent', i: { t: 'start' } }); await until(() => host.view!.lot); for (const r of srv!.rooms.values()) r.auction.s.lot!.intro = 1; await until(() => !host.view!.core.intro)
  await host.ask({ t: 'intent', i: { t: 'bid', lot: 1, price: host.view!.core.next } }); await host.ask({ t: 'intent', i: { t: 'hammer', nav: host.view!.core.nav } }); await until(() => host.view!.say.at(-1)?.kind === 'result' && v.view!.say.at(-1)?.kind === 'result')
  const say = host.view!.say; expect(say.map(x => x.kind)).toEqual(expect.arrayContaining(['intro', 'result'])); expect(v.view!.say).toEqual(say); expect(say.at(-1)!.ms).toBeGreaterThan(2500); expect(say.at(-1)!.text).toMatch(/SOLD! Mayank Agarwal! .*Chennai Super Kings/)
  const page = (await (await fetch(`http://localhost:${srv!.port}/api/watch/${code}/state?token=${encodeURIComponent(link(url))}`)).json()) as { view: View }; expect(page.view.say.at(-1)).toEqual(say.at(-1))
})
it('a single-player auction has a room code that works like a room\'s, until the host replaces it', async () => {
  await boot({ secret: 's' }); const s = await post('/api/share', {}), h = new C(s.token); await until(() => h.msgs.length); h.send({ t: 'full', view: makeView(Auction.create(poolDef(null), { mode: 'single', wisher: false, pool: 'official', seconds: 30, speed: 1, seed: 5, allowDuplicate: false }, { CSK: 'human' })) })
  expect(s.code).toMatch(/^[A-Z2-9]{6}$/); const byCode = await post(`/api/rooms/${s.code.toLowerCase()}/watch`, {}); expect(byCode.url).toBe(s.url); const v = new C(link(byCode.url)); await until(() => v.view)
  expect(await post(`/api/rooms/${s.code}/join`, { name: 'x' })).toMatchObject({ status: 403, error: expect.stringMatching(/Choose Spectate/) })
  const n = await post('/api/share', { token: s.token, renew: true }); expect(n.code).not.toBe(s.code); await until(() => v.closed === 4000 || v.closed === 4003); expect((await post(`/api/rooms/${s.code}/watch`, {})).status).toBe(404); expect((await post(`/api/rooms/${n.code}/watch`, {})).url).toBe(n.url)
  const old = new C(link(s.url)); await until(() => old.closed === 4003); expect(old.msgs[0]!.reason).toMatch(/replaced/); expect((await fetch(`http://localhost:${srv!.port}/api/watch/${s.code}/state?token=${link(s.url)}`)).status).toBe(410); expect((await post('/api/share', { token: s.token })).status).toBe(403)
  await srv!.stop(); await boot({ secret: 's' }); const back = await post('/api/share', { token: n.token }); expect([back.code, back.url]).toEqual([n.code, n.url])
})

// ---- the auctioneer ----
it('room: the auctioneer has the host controls, no franchise, and only while the host allows it', async () => {
  await boot(); const { code, host } = await room(), { url } = await host.ask({ t: 'desk', do: 'link' }); expect(url).toMatch(new RegExp(`^https://auction.example.com/auctioneer/${code}\\?token=`))
  const guest = await post(`/api/rooms/${code}/join`, { name: 'Ravi' }), g = new C(guest.token); await until(() => g.view); expect((await g.ask({ t: 'desk', do: 'link' })).error).toMatch(/Only the host/)
  const j = await post(`/api/desk/${code}`, { invite: link(url), name: 'Meera' }), m = new C(j.token); await until(() => m.view); expect(m.msgs.find(x => x.t === 'init')!.you).toMatchObject({ role: 'auctioneer', team: null })
  await until(() => host.msgs.findLast(x => x.t === 'room')?.room.desk?.online); expect(host.msgs.findLast(x => x.t === 'room')!.room.desk).toEqual({ name: 'Meera', online: true, on: true })
  const act = (c: C, i: object) => c.ask({ t: 'intent', i: { nav: host.view!.core.nav, ...i } })
  expect((await act(m, { t: 'start' })).ok).toBe(true); await until(() => host.view!.lot); expect((await act(m, { t: 'pause' })).ok).toBe(true); await until(() => host.view!.core.paused); expect((await act(m, { t: 'resume' })).ok).toBe(true)
  for (const r of srv!.rooms.values()) r.auction.s.lot!.intro = 1; await until(() => !m.view!.core.intro)
  expect((await act(m, { t: 'bid', lot: 1, price: m.view!.core.next })).error).toMatch(/cannot bid/); expect((await m.ask({ t: 'claim', team: 'MI' })).error).toMatch(/cannot take a franchise/); const id = m.msgs.find(x => x.t === 'init')!.you.id; expect((await m.ask({ t: 'auctioneer', person: id })).error).toMatch(/Only the host/)
  for (const x of [{ t: 'desk', do: 'on' }, { t: 'desk', do: 'renew' }, { t: 'remove', person: 'x' }, { t: 'invite', team: 'MI' }, { t: 'assign', person: id, team: 'MI' }]) expect((await m.ask(x)).error).toMatch(/Only the host/)
  // Off: refused at once, and the auctioneer cannot turn it back on
  await host.ask({ t: 'desk', do: 'off' }); expect((await act(m, { t: 'pause' })).error).toMatch(/switched off/); await until(() => m.msgs.findLast(x => x.t === 'room')!.room.desk.on === false); expect((await act(host, { t: 'pause' })).ok).toBe(true); expect((await act(host, { t: 'resume' })).ok).toBe(true)
  await host.ask({ t: 'desk', do: 'on' }); expect((await act(m, { t: 'pause' })).ok).toBe(true)
  // The same link leads to the same seat; replacing it removes them
  const again = await post(`/api/desk/${code}`, { invite: link(url), name: 'Meera' }), m2 = new C(again.token); await until(() => m2.view && m.closed === 4001); await host.ask({ t: 'desk', do: 'renew' }); await until(() => m2.closed === 4003)
  expect((await post(`/api/desk/${code}`, { invite: link(url), name: 'x' })).status).toBe(403); const back = new C(again.token); await until(() => back.closed === 4003)
  expect(srv!.rooms.get(code)!.auction.s.audit.filter(x => x.actor === 'Auctioneer (Meera)').length).toBe(4)
})
it('single player: requests from the auctioneer reach the host and are answered, and nobody else can send them', async () => {
  await boot(); const key = 'abcdefghjkmnpqrstuvwxyz234', s = await post('/api/share', {}), h = new C(s.token), a = Auction.create(poolDef(null), { mode: 'single', wisher: false, pool: 'official', seconds: 30, speed: 1, seed: 5, allowDuplicate: false }, {}); await until(() => h.msgs.some(m => m.t === 'viewers'))
  expect((await post(`/api/desk/${s.code}`, { invite: key, name: 'Meera' })).status).toBe(404); h.send({ t: 'desk', key, on: true }); h.send({ t: 'full', view: makeView(a) }); const v = new C(link(s.url)); await until(() => v.view)
  expect((await post(`/api/desk/${s.code}`, { invite: key.slice(0, -1) + 'x', name: 'x' })).status).toBe(403); const j = await post(`/api/desk/${s.code}`, { invite: key, name: 'Meera' }), m = new C(j.token); await until(() => m.view); expect(m.msgs[0]).toMatchObject({ you: { role: 'auctioneer', team: null }, room: { mode: 'single', desk: { name: 'Meera', online: true, on: true } } })
  await until(() => h.msgs.some(x => x.t === 'desk' && x.online && x.name === 'Meera')); const ask = m.ask({ t: 'intent', i: { t: 'pause' } }); await until(() => h.msgs.some(x => x.t === 'desk-act')); const q = h.msgs.find(x => x.t === 'desk-act')!; expect(q.i).toEqual({ t: 'pause' }); h.send({ t: 'desk-ack', n: q.n, ok: false, error: 'Sure?', confirm: true }); expect(await ask).toMatchObject({ ok: false, error: 'Sure?', confirm: true })
  const n = h.msgs.filter(x => x.t === 'desk-act').length; expect((await v.ask({ t: 'intent', i: { t: 'pause' } })).error).toMatch(/not take part/); h.send({ t: 'desk', key, on: false }); await until(() => m.msgs.some(x => x.t === 'room' && !x.room.desk.on)); expect((await m.ask({ t: 'intent', i: { t: 'pause' } })).error).toMatch(/switched off/); expect(h.msgs.filter(x => x.t === 'desk-act').length).toBe(n); expect(JSON.stringify(v.msgs)).not.toContain(key)
  h.send({ t: 'desk', key: 'zzzzzzzzzzzzzzzzzzzzzzzz', on: true }); await until(() => m.closed === 4003); const old = new C(j.token); await until(() => old.closed === 4003)
})
it('room: takes 11 people, the host makes one the auctioneer from the people list, and can change their mind', async () => {
  await boot(); const { code, host } = await room({ wisher: false }), seats: { c: C; id: string }[] = [], teams = ['MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'], info = () => host.msgs.findLast(x => x.t === 'room')!.room, who = (id: string) => info().people.find((p: { id: string }) => p.id === id)!
  for (let i = 0; i < 10; i++) { const j = await post(`/api/rooms/${code}/join`, { name: 'P' + i }), c = new C(j.token); await until(() => c.view); seats.push({ c, id: c.msgs.find(x => x.t === 'init')!.you.id }) }
  await until(() => info().people.length === 11); expect(info().max).toBe(11); expect((await post(`/api/rooms/${code}/join`, { name: 'Late' })).error).toMatch(/full.*11 people/); expect((await post(`/api/rooms/${code}/join`, { name: 'Fan', spectator: true })).status).toBe(200)
  for (const [i, t] of teams.entries()) expect((await host.ask({ t: 'assign', person: seats[i]!.id, team: t })).ok).toBe(true)
  const last = seats[9]!, act = (c: C, i: object) => c.ask({ t: 'intent', i: { nav: host.view!.core.nav, ...i } }); expect((await act(last.c, { t: 'start' })).ok).toBe(false)
  const old = await host.ask({ t: 'desk', do: 'link' }); expect((await seats[0]!.c.ask({ t: 'auctioneer', person: last.id })).error).toMatch(/Only the host/); expect((await host.ask({ t: 'auctioneer', person: last.id })).ok).toBe(true)
  await until(() => last.c.msgs.findLast(x => x.t === 'room')!.you.role === 'auctioneer'); expect(info().desk).toEqual({ name: 'P9', online: true, on: true }); expect((await post(`/api/desk/${code}`, { invite: link(old.url), name: 'x' })).status).toBe(403)
  expect((await act(last.c, { t: 'start' })).ok).toBe(true); await until(() => host.view!.lot); expect((await act(last.c, { t: 'bid', lot: 1, price: host.view!.core.next })).error).toMatch(/cannot bid/); expect((await last.c.ask({ t: 'claim', team: 'MI' })).error).toMatch(/cannot take/)
  // Somebody else takes over, even with a franchise: the franchise goes back to the AI, and the first one is a player again
  expect((await host.ask({ t: 'auctioneer', person: seats[0]!.id })).ok).toBe(true); await until(() => who(seats[0]!.id).role === 'auctioneer'); expect(who(seats[0]!.id).team).toBeNull(); expect(who(last.id)).toMatchObject({ role: 'player', team: null }); expect(host.view!.teams.MI.controller).toBe('ai'); expect((await act(last.c, { t: 'pause' })).ok).toBe(false); expect((await act(seats[0]!.c, { t: 'pause' })).ok).toBe(true)
  // Given a franchise again, they lose the controls
  expect((await host.ask({ t: 'assign', person: seats[0]!.id, team: 'MI' })).ok).toBe(true); expect((await act(seats[0]!.c, { t: 'resume' })).ok).toBe(false); await until(() => info().desk?.name === ''); expect(who(seats[0]!.id)).toMatchObject({ role: 'player', team: 'MI' })
  const me = info().people.find((p: { role: string }) => p.role === 'host')!; expect((await host.ask({ t: 'auctioneer', person: me.id })).error).toMatch(/already have/); expect((await act(host, { t: 'resume' })).ok).toBe(true)
})
it('room: has no limit of 11 when franchises can be shared', async () => {
  await boot(); const { code } = await room({ allowDuplicate: true }); for (let i = 0; i < 13; i++) expect((await post(`/api/rooms/${code}/join`, { name: 'P' + i })).status).toBe(200)
})
it('single player: the auctioneer code leads to the same seat as the link, and guessing is held back', async () => {
  await boot(); const key = 'abcdefghjkmnpqrstuvwxyz234', s = await post('/api/share', {}), h = new C(s.token), a = Auction.create(poolDef(null), { mode: 'single', wisher: false, pool: 'official', seconds: 30, speed: 1, seed: 5, allowDuplicate: false }, {}); await until(() => h.msgs.some(m => m.t === 'viewers')); h.send({ t: 'desk', key, pin: 'ABCD2345', on: true }); h.send({ t: 'full', view: makeView(a) }); const v = new C(link(s.url)); await until(() => v.view)
  const r = await post('/api/desk-code', { pin: 'ABCD2345' }); expect(r).toMatchObject({ status: 200, code: s.code, key }); expect((await post(`/api/desk/${s.code}`, { invite: (r as unknown as { key: string }).key, name: 'Meera' })).status).toBe(200); expect(JSON.stringify(v.msgs)).not.toContain('ABCD2345')
  expect((await post('/api/desk-code', { pin: 'ABCD2346' })).status).toBe(404); expect((await post('/api/desk-code', { pin: s.code })).status).toBe(404); expect((await post('/api/desk-code', { pin: { a: 1 } })).status).toBe(404)
  h.send({ t: 'desk', key: 'zzzzzzzzzzzzzzzzzzzzzzzz', pin: 'WXYZ6789', on: true }); let old = 0; await until(async () => 1); for (let i = 0; i < 3; i++) { await new Promise(f => setTimeout(f, 60)); old = (await post('/api/desk-code', { pin: 'ABCD2345' })).status } expect(old).toBe(404); expect((await post('/api/desk-code', { pin: 'WXYZ6789' })).status).toBe(200)
  let last = 0; for (let i = 0; i < 14; i++) last = (await post('/api/desk-code', { pin: 'QQQQQQQ' + (2 + (i % 8)) })).status; expect(last).toBe(429)
})
