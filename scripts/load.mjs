// Measures how one auction behaves with a large audience. Usage: npm run build, then node scripts/load.mjs [viewers=5000]
import { spawn } from 'node:child_process'
import http from 'node:http'
import WebSocket from 'ws'
const N = Number(process.argv[2]) || 5000, PORT = 8797, api = `http://localhost:${PORT}`, sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['packages/server/dist/index.js'], { env: { ...process.env, PORT, DATABASE_PATH: ':memory:', LIVE_VIEWERS: String(N) }, stdio: 'ignore' })
const post = async (p, b) => (await fetch(api + p, { method: 'POST', body: JSON.stringify(b) })).json(), rss = () => Math.round(Number(process.platform === 'linux' ? (globalThis.fs ??= process.getBuiltinModule('node:fs')).readFileSync(`/proc/${srv.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1] : 0) / 1024)
const pct = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]
try {
  for (let i = 0; i < 50; i++) { await sleep(100); if (await fetch(api + '/api/health').then(r => r.ok, () => false)) break }
  const room = await post('/api/rooms', { mode: 'open', name: 'Host', team: 'CSK', wisher: true }), host = new WebSocket(`ws://localhost:${PORT}/ws`), acks = new Map(); let id = 0, view
  const ask = m => new Promise(ok => { acks.set(++id, ok); host.send(JSON.stringify({ ...m, id })) })
  host.on('message', d => { const m = JSON.parse(d); if (m.t === 'init') view = m.view; if (m.t === 'patch') view = { ...view, ...m.p }; if (m.t === 'ack') acks.get(m.id)?.(m) })
  await new Promise(r => host.on('open', r)); host.send(JSON.stringify({ t: 'hello', token: room.token })); while (!view) await sleep(10)
  const url = (await ask({ t: 'viewer' })).url, token = new URL(url).searchParams.get('token'), base = rss(); let inited = 0, lag = [], sentAt = 0, got = 0
  const t0 = performance.now(), vs = []
  for (let i = 0; i < N; i++) { const w = new WebSocket(`ws://localhost:${PORT}/ws`); vs.push(w); w.on('error', () => {}); w.on('open', () => w.send(JSON.stringify({ t: 'hello', token }))); w.on('message', d => { const s = d.toString('latin1', 0, 14); if (s.startsWith('{"t":"init"')) inited++; else if (sentAt && s.startsWith('{"t":"patch"')) { got++; lag.push(performance.now() - sentAt) } }); if (i % 200 === 199) await sleep(15) }
  while (inited < N && performance.now() - t0 < 120_000) await sleep(50)
  console.log(`${inited} of ${N} viewers joined in ${((performance.now() - t0) / 1000).toFixed(1)} s, server memory ${base} to ${rss()} MB`)
  const all = [], host_ = []
  for (const act of ['start', 'pause', 'resume', 'pause', 'resume', 'pause']) { lag = []; got = 0; sentAt = performance.now(); const a = performance.now(); await ask({ t: 'intent', i: { t: act } }); host_.push(performance.now() - a); for (let i = 0; i < 200 && got < N; i++) await sleep(20); all.push(...lag); if (got < N) console.log(`${act}: only ${got} reached`); sentAt = 0; await sleep(1200) }
  console.log(`updates reached every viewer: half within ${pct(all, .5).toFixed(0)} ms, 99% within ${pct(all, .99).toFixed(0)} ms, slowest ${pct(all, 1).toFixed(0)} ms. Host actions answered in ${pct(host_, .5).toFixed(0)} ms`)
  const agent = new http.Agent({ keepAlive: true, maxSockets: 100 }); let n = 0, bytes = 0, bad = 0; const until = performance.now() + 6000
  const one = () => new Promise(ok => http.get(`${api}/api/watch/${room.code}/state?token=${token}`, { agent, headers: { 'accept-encoding': 'gzip' } }, r => { r.on('data', d => (bytes += d.length)); r.on('end', () => { r.statusCode === 200 ? n++ : bad++; ok() }) }).on('error', () => { bad++; ok() }))
  await Promise.all(Array.from({ length: 100 }, async () => { while (performance.now() < until) await one() }))
  console.log(`cached feed: ${Math.round(n / 6)} answers a second from this one server, ${(bytes / n / 1024).toFixed(1)} KB each, ${bad} failed`)
  for (const w of vs) w.terminate(); host.terminate()
} finally { srv.kill() }
process.exit(0)
