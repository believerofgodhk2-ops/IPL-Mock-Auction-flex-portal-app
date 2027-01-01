import './lib/polyfills.ts'
import { Component, createContext, StrictMode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { OfficialData, TeamId } from '@auction/engine'
import '@fontsource/saira-condensed/latin-600.css'
import '@fontsource/saira-condensed/latin-700.css'
import '@fontsource/saira-condensed/latin-ext-700.css'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-ext-400.css'
import './style.css'
import './anniversary/anniversary.css'
import './anniversary/teams.css'
import './anniversary/backdrop.css'
import './anniversary/grand.css'
import './anniversary/kits.css'
import './anniversary/live.css'
import './anniversary/fit.css'
import './anniversary/blend.css'
import './anniversary/menu.css'
import './anniversary/finale.css'
import './anniversary/sounds.css'
import './anniversary/bar.css'
import './anniversary/device.css'
import { installKits } from './ui/jersey.ts'
import './anniversary/intro.js'
import { Btn, SessionCtx, UiProvider, useUi } from './ui/ui.tsx'
import { Menu } from './ui/menu.tsx'
import { Sounds, useQuietRoom } from './ui/sounds.tsx'
import { music } from './lib/music.ts'
import { api, EMBED, load, mobileApp, native, pref } from './lib/platform.ts'
import { kept, restoreScroll, useKept } from './lib/keep.ts'
import { loadOfficial, LocalSession, reopen, RemoteSession, type HistoryItem, type SavedLocal, type Session, type Snap } from './lib/session.ts'
import { DataStatus, Home, joinRoom } from './screens/home.tsx'
import { Setup, type LocalStart } from './screens/setup.tsx'
import { Lobby } from './screens/lobby.tsx'
import { Stage } from './screens/stage.tsx'
import { Install, type InstallEvent } from './screens/install.tsx'
import { appLink, canHand, useNewerApp } from './lib/inapp.ts'
import { Watch } from './screens/watch.tsx'
import { PollWatch } from './lib/pollwatch.ts'
import { RoomWatch } from './lib/roomwatch.ts'
import { hideAddress, useRoute, type Guard as Ask } from './lib/route.ts'
import { Results } from './screens/results.tsx'
import { Commentary } from './ui/commentary.tsx'

/** Where a running auction leaves its question for anyone who presses Home or Back. */
const WayOut = createContext<{ guard: MutableRefObject<Ask | null>; back: () => void }>(null!)
function Live({ s, d, go }: { s: Session; d: OfficialData; go: (p: string, st?: unknown) => void }) {
  const real = useSyncExternalStore(s.subscribe, () => s.snap) as Snap, ui = useUi(), [peek, setPeek] = useKept('peek', false), v = real.view
  // The host's own look at the spectator view: the same auction, with every control taken away.
  const value = useMemo(() => (peek ? { s: Object.create(s, { act: { value: async () => ({ ok: false, error: 'The spectator view cannot change the auction.' }) } }) as Session, snap: { ...real, me: { id: 'viewer', team: null, host: false, spectator: true } } } : { s, snap: real }), [s, real, peek]), snap = value.snap, watch = snap.me.spectator
  const out = snap.conn === 'closed', { guard, back } = useContext(WayOut), asking = useRef(false)
  // Home and Back leave a running auction only after a yes. For the host that ends it; anyone else leaves alone. Before the start and after the end they simply go.
  const ask: Ask = by => {
    if (peek && by === 'back') { setPeek(false); return Promise.resolve(false) }
    if (out || v.core.phase === 'lobby' || v.core.phase === 'ended') return null
    if (asking.current) return Promise.resolve(false)
    const host = real.me.host && !real.me.auctioneer; asking.current = true
    return (async () => {
      const yes = await ui.confirm(host ? `Are you sure you want to go to the home page? This ends the auction${s.kind === 'remote' ? ' for everyone in the room' : ''}. The results so far are saved, but no more players will be sold.` : 'Are you sure you want to leave the auction and go to the home page? It carries on for everyone else.', 'Yes, go home', 'No, stay', host ? 'End the auction?' : 'Leave the auction?')
      if (yes && host) { const r = await s.act({ t: 'quit', confirm: true }); if (!r.ok && s.snap?.view.core.phase !== 'ended') { ui.toast(r.error, 'bad'); return false } await s.settled?.() }
      return yes
    })().finally(() => { asking.current = false })
  }
  useEffect(() => { guard.current = ask; return () => { if (guard.current === ask) guard.current = null } })
  // The music plays on through the lobby and stops for the auction itself.
  const quiet = !out && v?.core.phase !== 'lobby'; useEffect(() => { music.hush(quiet); return () => music.hush(false) }, [quiet])
  const leave = async () => {
    if (peek) { if (await ui.confirm('Leave the spectator view? You go back to your own screen, and the auction carries on.', 'Leave')) setPeek(false); return }
    if (watch) { if (await ui.confirm('Leave this auction? You can come back with the same link while it is live.', 'Leave')) go('/'); return } if (await ui.confirm(s.kind === 'local' ? 'Leave this auction? It is saved, and you can resume it from the home screen.' : 'Leave the room? You can come back with the same link.', 'Leave')) go('/') }
  if (snap.conn === 'closed') return <main id="main"><h1>You are out of this room</h1><p>{snap.closed}</p><Btn kind="gold" onClick={() => go('/')}>Go home</Btn></main>
  const purses = Object.fromEntries(Object.entries(v.teams).map(([k, t]) => [k, t.purse])) as Record<TeamId, number>
  return <SessionCtx.Provider value={value}>
    {snap.conn === 'reconnecting' && <div className="offline" role="alert">Connection lost. Reconnecting. {watch ? 'The auction may have moved on.' : 'You cannot bid until this clears.'}</div>}
    {watch && v.core.phase !== 'ended' ? <Watch leave={() => void leave()} /> : v.core.phase === 'lobby' ? <Lobby back={back} preview={s.kind === 'local' ? () => setPeek(true) : undefined} /> : v.core.phase === 'ended' ? <><Commentary quiet /><Results closing={v.core.closing} load={() => s.records()} info={snap.info} teams={snap.teams} purses={purses} watch={watch} home={() => (watch ? void leave() : go('/'))} again={!watch && s.kind === 'local' ? seed => go('/play', { config: { ...v.config, seed, speed: 1 }, team: snap.me.team, name: pref.get('name') ?? '', custom: v.config.pool === 'custom' ? snap.players : null } satisfies LocalStart) : undefined} /></> : <Stage leave={() => void leave()} preview={s.kind === 'local' ? () => setPeek(true) : undefined} />}
    {v.config.pool === 'official' && v.core.phase === 'lobby' && <div className="pad"><DataStatus d={d} /></div>}
  </SessionCtx.Provider>
}
function Play({ d, state, go }: { d: OfficialData; state: unknown; go: (p: string, st?: unknown) => void }) {
  const { back } = useContext(WayOut)
  const [s, setS] = useState<LocalSession>()
  // With nothing handed over this is a refresh: the auction carries on by itself from the moment the page closed.
  useEffect(() => { let on = true, made: LocalSession | undefined; const mk = (x: LocalStart | SavedLocal | undefined, again = false) => { if (!on) return; if (!x) return back(); made = new LocalSession(d, structuredClone(x), again); setS(made) }; if (state) mk(state as LocalStart); else void reopen().then(x => mk(x, true)); return () => { on = false; made?.close() } }, [state, d])
  return s ? <Live key={String(s.snap?.view.config.seed)} s={s} d={d} go={go} /> : <main id="main"><p>Setting up the auction room.</p></main>
}
/** Opening the plain room link is a new start, so a team link opened earlier in the same window or app is forgotten. A refresh keeps it. */
{ const at = location.pathname.match(/^\/room\/([A-Za-z0-9]{6})\/?$/)?.[1]?.toUpperCase(); if (at && !/[?&]token=/.test(location.search) && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate') kept.set('invite:' + at, null) }
/** For a link that Android still opened in the browser: one press carries on in the app. */
const HandToApp = ({ path, query }: { path: string; query: Record<string, string> }) => canHand() ? <p className="row hand"><a className="btn gold" href={appLink(new URL(path + (Object.keys(query).length ? '?' + new URLSearchParams(query) : ''), location.origin))}>Open in the app</a><span className="muted">Or carry on here in the browser.</span></p> : null
function RoomGate({ d, code, query, go }: { d: OfficialData; code: string; query: URLSearchParams; go: (p: string) => void }) {
  const [token, setToken] = useState(() => (query.get('token') ? null : pref.get('seat:' + code))), [s, setS] = useState<RemoteSession>(), [, bump] = useState(0), [name, setName] = useState(pref.get('name') ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), asked = useRef(query.get('token') ? { token: query.get('token'), team: query.get('team') } : kept.json<{ token: string | null; team: string | null }>('invite:' + code)), invite = useRef(asked.current?.token ?? null), team = useRef(asked.current?.team ?? null)
  useLayoutEffect(() => { if (query.get('token')) { kept.set('invite:' + code, JSON.stringify(asked.current)); kept.set('path', '/room/' + code); hideAddress('/room/' + code) } }, []) // before anything shows, to keep the private link out of history and screenshots
  useEffect(() => { if (!token) return; const x = new RemoteSession(code, token); x.listeners = () => bump(n => n + 1); setS(x); return () => { x.close(); setS(undefined) } }, [token, code])
  const enter = async (spectator: boolean) => { setBusy(true); setErr(''); pref.set('name', name || null); try { const r = await joinRoom(code, { name, spectator, ...(invite.current && !spectator && { invite: invite.current, seat: pref.get('seat:' + code) ?? undefined }) }); setToken(r.token) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  if (token && s?.snap) return <Live s={s} d={d} go={go} />
  if (token && !s?.ended) return <main id="main"><h1>Room {code}</h1><p role="status">{s?.pendingConn === 'reconnecting' ? 'Trying to reach the room again.' : 'Entering the room.'}</p></main>
  return <main id="main" className="narrow"><h1>Join room {code}</h1>{invite.current && team.current && <p className="lead">You have been invited to run {d.teams[team.current as TeamId]?.name ?? 'a franchise'}.</p>}{(err || s?.ended) && <p className="bad" role="alert">{err || s?.ended}</p>}
    <HandToApp path={`/room/${code}`} query={invite.current ? { ...(team.current && { team: team.current }), token: invite.current } : {}} />
    <form className="fields" onSubmit={e => { e.preventDefault(); void enter(false) }}><label>Your name<input value={name} maxLength={24} required autoFocus onChange={e => setName(e.target.value)} /></label><div className="row"><Btn type="submit" kind="gold" busy={busy} disabled={!name.trim()}>Join room</Btn>{!invite.current && <Btn busy={busy} onClick={() => void enter(true)}>Watch only</Btn>}</div></form></main>
}
/** Opens a viewer link. There is nothing to fill in, and no seat is taken. */
function WatchGate({ d, code, query, go }: { d: OfficialData; code: string; query?: URLSearchParams; go: (p: string) => void }) {
  const [token] = useState(() => query?.get('token') ?? pref.get('watch:' + code)), [s, setS] = useState<RemoteSession | RoomWatch | PollWatch>(), [, bump] = useState(0), [hand, setHand] = useState(true)
  useLayoutEffect(() => { if (query?.get('token')) { pref.set('watch:' + code, token); kept.set('path', '/watch/' + code); hideAddress('/watch/' + code) } }, []) // before anything shows, to keep the token out of history and screenshots
  useEffect(() => { if (query && !token) return; let x: RemoteSession | RoomWatch | PollWatch, on = true; const use = (n: typeof x) => { x = n; n.listeners = () => { if (on) bump(k => k + 1) }; setS(n) }
    if (!query) use(new RoomWatch(d, code)); else { const r = new RemoteSession(code, token!, d); r.fallback = () => { r.close(); if (on) use(new PollWatch(code, token!, d)) }; use(r) }
    return () => { on = false; x.close(); setS(undefined) } }, [code, token])
  if (s?.snap) return <>{query && token && hand && canHand() && <div className="offline update hand">Have the app? <a className="btn" href={appLink(new URL(`/watch/${code}?token=${encodeURIComponent(token)}`, location.origin))}>Open in the app</a> <Btn kind="quiet" onClick={() => setHand(false)}>Stay here</Btn></div>}<Live s={s} d={d} go={go} /></>
  const over = s instanceof RemoteSession || s instanceof PollWatch ? s.ended : query && !token ? 'Open the full viewer link the host sent you.' : ''
  return <main id="main" className="narrow"><h1>{over ? 'This viewer link does not work' : 'Watching live'}</h1><p role="status" className="lead">{over || (s instanceof RoomWatch ? s.waiting : s?.pendingConn === 'reconnecting' ? 'Waiting for the host. The auction appears here as soon as they are live.' : 'Joining the auction.')}</p><Btn onClick={() => go('/')}>Go home</Btn></main>
}
/** Opens the auctioneer's link, for a room or a single-player auction. It asks for a name so the host can see who it is. */
function DeskGate({ d, code, query, secret, go }: { d: OfficialData; code: string; query?: URLSearchParams; /** Inside Claude, where the link carries the key itself. */ secret?: string; go: (p: string) => void }) {
  const invite = useRef(query?.get('token') ?? kept.get('deskinvite:' + code)), id = 'desk:' + code, [token, setToken] = useState(() => (secret ? kept.get(id) : query?.get('token') ? null : pref.get(id))), [s, setS] = useState<RemoteSession | RoomWatch>(), [, bump] = useState(0), [name, setName] = useState(pref.get('name') ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useLayoutEffect(() => { if (query?.get('token')) { kept.set('deskinvite:' + code, invite.current); kept.set('path', '/auctioneer/' + code); hideAddress('/auctioneer/' + code) } }, []) // keep the private link out of history and screenshots
  useEffect(() => { if (!token) return; const x = secret ? new RoomWatch(d, code, { key: secret, name: token }) : new RemoteSession(code, token, d); x.listeners = () => bump(n => n + 1); setS(x); return () => { x.close(); setS(undefined) } }, [token, code])
  const enter = async () => { const n = name.trim().slice(0, 24); setErr(''); pref.set('name', n); if (secret) { kept.set(id, n); return setToken(n) } setBusy(true); try { const r = await api<{ token: string }>('/api/desk/' + code, { invite: invite.current, name: n }); pref.set(id, r.token); setToken(r.token) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  if (s?.snap) return <Live s={s} d={d} go={go} />
  const over = s instanceof RemoteSession ? s.ended : ''
  if (token && !over) return <main id="main" className="narrow"><h1>Joining as auctioneer</h1><p role="status" className="lead">{s instanceof RoomWatch ? s.waiting : s?.pendingConn === 'reconnecting' ? 'Waiting for the host. The auction appears here as soon as they are live.' : 'Joining the auction.'}</p><Btn onClick={() => go('/')}>Go home</Btn></main>
  return <main id="main" className="narrow"><h1>Join as auctioneer</h1><p className="lead">You run the auction for the host: the next player, the next set, sold, unsold, pause and the rest. You cannot take a franchise or bid. The host can switch your controls off at any time.</p>{(err || over) && <p className="bad" role="alert">{err || over}</p>}
    {!secret && invite.current && <HandToApp path={`/auctioneer/${code}`} query={{ token: invite.current }} />}
    {secret || invite.current ? <form className="fields" onSubmit={e => { e.preventDefault(); void enter() }}><label>Your name<input value={name} maxLength={24} required autoFocus onChange={e => setName(e.target.value)} /></label><div className="row"><Btn type="submit" kind="gold" busy={busy} disabled={!name.trim()}>Join as auctioneer</Btn></div></form> : <><p>Open the full auctioneer link the host sent you.</p><Btn onClick={() => go('/')}>Go home</Btn></>}</main>
}
/** The white floodlight that stands on each side of the anniversary logo in the top bar. */
const Floodlight = () => <svg className="hl" viewBox="0 0 160 300" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs><radialGradient id="hlw"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor="#eef3ff" stopOpacity=".55" /><stop offset="1" stopColor="#cfdcff" stopOpacity="0" /></radialGradient><linearGradient id="hlf" x2="0" y2="1"><stop offset="0" stopColor="#2f4bc0" /><stop offset="1" stopColor="#101c60" /></linearGradient></defs>
  <path d="M71 96h18l12 210H59z" fill="#5f76d6" stroke="#0a1244" strokeWidth="3" /><path d="M70 100l22 30M90 100l-22 30l26 34M92 130l-26 34l30 38M94 164l-30 38l34 44M96 202l-34 44" fill="none" stroke="#cfdcff" strokeWidth="2.5" /><rect x="3" y="3" width="154" height="96" rx="10" fill="url(#hlf)" stroke="#dfe8ff" strokeWidth="4" />
  {[0, 1, 2].flatMap(r => [0, 1, 2, 3, 4].map(c => <g key={r * 5 + c} transform={`translate(${24 + c * 28} ${22 + r * 29})`}><circle r="22" fill="url(#hlw)" opacity=".75" /><circle r="10.5" fill="#fff" /></g>))}</svg>
function Shell() {
  const ui = useUi(), { path, state, go, back, guard } = useRoute(() => ui.confirm('Are you sure you want to quit the game?', 'Yes, quit', 'No, stay', 'Quit the game?'), () => ui.toast('Press Back once more to close the app.')), running = useQuietRoom(), way = useMemo(() => ({ guard, back }), []), [d, setD] = useState<OfficialData>(), [err, setErr] = useState(''), [inst, setInst] = useState<InstallEvent | null>(null), [upd, setUpd] = useState<ServiceWorker | null>(null), [net, setNet] = useState(navigator.onLine), newer = useNewerApp()
  useEffect(() => { if (d) restoreScroll() }, [d])
  useEffect(() => { loadOfficial().then(setD, () => setErr('The player data could not be loaded. Refresh to try again.')) }, [])
  useEffect(() => { const a = (e: Event) => { e.preventDefault(); setInst(e as InstallEvent) }, b = () => setInst(null), n = () => setNet(navigator.onLine); addEventListener('beforeinstallprompt', a); addEventListener('appinstalled', b); addEventListener('online', n); addEventListener('offline', n); return () => { removeEventListener('beforeinstallprompt', a); removeEventListener('appinstalled', b); removeEventListener('online', n); removeEventListener('offline', n) } }, [])
  useEffect(() => {
    if (EMBED || !import.meta.env.PROD || !('serviceWorker' in navigator) || native) return // the apps carry their own files
    navigator.serviceWorker.register('/sw.js').then(r => { const see = (w: ServiceWorker | null) => { if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) setUpd(w) }) }; if (r.waiting && navigator.serviceWorker.controller) setUpd(r.waiting); see(r.installing); r.addEventListener('updatefound', () => see(r.installing)) }).catch(() => {})
    let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true })
  }, [])
  const [p, qs] = path.split('?'), query = useMemo(() => new URLSearchParams(qs), [qs]), room = p!.match(/^\/room\/([A-Za-z0-9]{6})\/?$/)?.[1]?.toUpperCase(), seen = p!.match(/^\/watch\/([A-Z0-9]{6})\/?$/)?.[1], shared = p!.match(/^\/live\/([a-z2-9]{6})$/)?.[1], desk = p!.match(/^\/auctioneer\/([A-Za-z0-9]{6})\/?$/)?.[1]?.toUpperCase(), chair = p!.match(/^\/desk\/([a-z2-9]{6})\/([a-z0-9]{20,40})$/), live = !!desk || !!chair || p === '/play' || !!room || !!seen || !!shared
  return <><a className="skip" href="#main">Skip to content</a>
    <header className="top"><button className="brand" onClick={() => !live && go('/')} title="Go home"><svg viewBox="0 0 232 244" aria-hidden="true"><use href="#mark" /></svg><span><b>IPL 2027</b><i>Mock Auction</i></span><Floodlight /></button>
      <div className="anniv"><svg viewBox="0 0 240 216" aria-hidden="true"><use href="#em20" /></svg><span><b className="foil">IPL <em>20th</em> Anniversary</b><small>Twenty seasons, 2008 to 2027</small></span></div>
      <div className="status"><Floodlight />{live && running && <span className="live">Live</span>}{!net && <span className="tag warn">Offline: single player only</span>}</div><Sounds /><Menu d={d} live={live} home={async () => { const ask = guard.current?.('home'); if (!ask || (await ask)) go('/') }} install={inst && (() => void inst.prompt())} /></header>
    {upd && <div className="offline update" role="status">A new version is ready. <Btn onClick={() => upd.postMessage('skip')}>Update now</Btn></div>}
    {newer && <div className="offline update" role="status">A new version of the app is ready. <a className="btn" href={newer} target="_blank" rel="noopener">Update the app</a></div>}
    <WayOut.Provider value={way}><Guard>{err ? <main id="main"><p className="bad">{err}</p></main> : !d ? <main id="main" className="hero"><h1>IPL 2027 Mock Auction</h1></main>
      : room ? <RoomGate key={room} d={d} code={room} query={query} go={go} /> : seen ? <WatchGate key={seen} d={d} code={seen} query={query} go={go} /> : desk ? <DeskGate key={desk} d={d} code={desk} query={query} go={go} /> : chair ? <DeskGate key={chair[1]} d={d} code={chair[1]!} secret={chair[2]!} go={go} /> : shared ? <WatchGate key={shared} d={d} code={shared} go={go} /> : p === '/install' && !EMBED && !native ? <Install prompt={inst} go={go} /> : p === '/play' ? <Play d={d} state={state} go={go} /> : p === '/new/single' || p === '/new/host' ? <Setup key={path} d={d} kind={p === '/new/host' ? 'host' : 'single'} query={query} go={go} back={back} />
      : p!.startsWith('/history/') ? <History d={d} id={p!.slice(9)} go={go} /> : <Home d={d} go={go} />}</Guard></WayOut.Provider>{!live && <Ground />}</>
}
/** The pitch at the foot of every page outside the auction room. */
const Ground = () => <footer className="ground"><picture><source media="(max-width:720px)" srcSet="/art/ground_m.webp" /><img src="/art/ground.webp" width="2200" height="846" alt="" loading="lazy" decoding="async" /></picture>
  <p><b className="foil">IPL 20th Anniversary</b><span>IPL 2027 Mock Auction</span><span className="disclaimer">Unofficial fan project. Not connected with the BCCI, the IPL or any franchise.</span></p></footer>
function History({ d, id, go }: { d: OfficialData; id: string; go: (p: string) => void }) {
  const [h, setH] = useState<HistoryItem | null>()
  useEffect(() => { void load<HistoryItem[]>('history').then(x => setH(x?.find(y => y.id === id) ?? null)) }, [id])
  if (h === undefined) return <main id="main"><p>Loading the record.</p></main>
  if (!h) return <main id="main"><p>That auction is not saved on this device.</p><Btn onClick={() => go('/')}>Home</Btn></main>
  return <Results load={async () => h.records} info={Object.fromEntries((h.custom ?? d.players).map(p => [p.id, p]))} teams={d.teams} purses={h.purses} home={() => go('/')} />
}
class Guard extends Component<{ children: ReactNode }, { e: boolean }> { state = { e: false }; static getDerivedStateFromError() { return { e: true } } render() { return this.state.e ? <main id="main"><h1>This screen stopped working</h1><p>Your auction is saved. Reload to carry on.</p><button className="btn gold" onClick={() => location.reload()}>Reload</button></main> : this.props.children } }
installKits()
if (mobileApp) void import('./lib/mobile.ts').then(m => m.startMobile())
createRoot(document.getElementById('root')!).render(<StrictMode><UiProvider><Shell /></UiProvider></StrictMode>)
