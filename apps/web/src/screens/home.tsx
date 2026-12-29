import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { money, ROLE_CODES, TEAM_IDS, type OfficialData, type RoleCode, type TeamId } from '@auction/engine'
import { Auction } from '@auction/engine'
import heroArt from '../anniversary/hero.html?raw'
import { Btn, Crest, rolesText, useUi } from '../ui/ui.tsx'
import { api, load, MULTIPLAYER, pref } from '../lib/platform.ts'
import { useKept } from '../lib/keep.ts'
import { spacedPin } from '../lib/desk.ts'
import { readDesk } from '../lib/links.ts'
import { CARRIER, findDesk } from '../lib/share.ts'
import { officialPool, type HistoryItem, type SavedLocal } from '../lib/session.ts'

export function DataStatus({ d }: { d: OfficialData }) {
  const m = d.meta
  return <details className="data"><summary><b>Data as of {new Date(m.dataAsOf + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</b><span className="tag warn">Verification: {m.status.toLowerCase()}</span></summary>
    <p>{m.statusDetail}</p><ul>{m.caveats.map(c => <li key={c}>{c}</li>)}</ul><p>Withdrawn and removed: {m.withdrawn.join(', ')}.</p><p>Sources: {m.sources.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></span>)}</p></details>
}
const art = (x: ReactNode) => <svg className="mode-art" viewBox="0 0 360 130" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="360" height="130" fill="url(#shield)" /><path d="M0 104Q180 78 360 104V130H0z" fill="#12734d" />{x}</svg>
const ART: Record<string, ReactNode> = {
  single: art(<><use href="#lamps" x="8" y="14" width="52" height="108" /><use href="#lamps" x="300" y="14" width="52" height="108" /><use href="#wicket" x="152" y="10" width="56" height="112" /><use href="#gavel" x="196" y="14" width="96" height="96" /><use href="#ball" x="112" y="88" width="30" height="30" /></>),
  multi: art(<><use href="#lamps" x="8" y="14" width="52" height="108" /><use href="#lamps" x="300" y="14" width="52" height="108" /><use href="#bat" x="163" y="4" width="34" height="122" transform="rotate(38 180 66)" /><use href="#bat" x="163" y="4" width="34" height="122" transform="rotate(-38 180 66)" /><use href="#ball" x="157" y="78" width="46" height="46" /></>),
  watch: art(<><path d="M0 92Q180 52 360 92" fill="none" stroke="#7f95ee" strokeWidth="7" /><path d="M0 74Q180 34 360 74" fill="none" stroke="url(#g1)" strokeWidth="4" />{Array.from({ length: 60 }, (_, i) => <circle key={i} cx={(i * 61) % 360} cy={66 + ((i * 37) % 20) - 20 * Math.sin((((i * 61) % 360) / 360) * Math.PI)} r="2.200" fill={['#ffd977', '#fff', '#ff6f91', '#7fb6ff'][i % 4]} />)}<use href="#lamps" x="62" y="20" width="50" height="103" /><use href="#lamps" x="248" y="20" width="50" height="103" /><use href="#wicket" x="164" y="58" width="32" height="64" /></>),
}
const Hero = () => <div className="hero-art" dangerouslySetInnerHTML={{ __html: heroArt }} />

/** Team choice, shown only once a mode has been picked. */
export function TeamChoice({ d, onPick }: { d: OfficialData; onPick: (t: TeamId | null) => void }) {
  return <div className="pick">{TEAM_IDS.map(id => <button key={id} className="pickb team" data-kit={id} style={{ '--t': d.teams[id].color } as React.CSSProperties} onClick={() => onPick(id)}><Crest grand id={id} team={d.teams[id]} size={70} /><span><b>{d.teams[id].name}</b><small>{money(d.teams[id].purse)}, {d.teams[id].slots} slots</small></span></button>)}
    <button className="pickb" onClick={() => onPick(null)}><span><b>Auctioneer only</b><small>All ten franchises are played by the AI</small></span></button></div>
}
export function FranchiseCard({ d, id }: { d: OfficialData; id: TeamId }) {
  const [b] = useState(() => { const a = Auction.create(officialPool(d, null), { mode: 'single', wisher: false, pool: 'official', seconds: 30, speed: 1, seed: 1, allowDuplicate: false }, {}); return a.briefing(id) })
  const f = d.teams[id], weak = b.gaps.slice(0, 2), strong = [...ROLE_CODES].sort((x, y) => b.needs[x] - b.needs[y]).slice(0, 2) as RoleCode[]
  return <article className="fr" id={`fr-${id}`} data-kit={id} style={{ '--t': f.color } as React.CSSProperties}>
    <header><Crest id={id} team={f} size={76} /><h3>{f.name}</h3></header>
    <p className="fr-purse">{money(f.purse)}</p><p className="muted">{f.slots} open slots, {f.overseas} overseas</p>
    <dl><dt>Strength</dt><dd>{rolesText(strong)}</dd><dt>Weakness</dt><dd>{rolesText(weak) || 'none pressing'}</dd><dt>Plan</dt><dd>{b.allocation.slice(0, 2).map(x => `${money(x.lakh)} on ${rolesText([x.role])}`).join(', ')}</dd></dl>
    {f.refunds.map(r => <p className="note" key={r.player}>Includes {money(r.lakh)} back for {r.player}, who retired.</p>)}
  </article>
}

export function Home({ d, go }: { d: OfficialData; go: (p: string, s?: unknown) => void }) {
  const [cur, setCur] = useState<SavedLocal>(), [hist, setHist] = useState<HistoryItem[]>([]), [mode, setMode] = useKept('mode', ''), [pool, setPool] = useKept<'official' | 'custom'>('pool', 'official')
  useEffect(() => { void load<SavedLocal>('current').then(setCur); void load<HistoryItem[]>('history').then(h => setHist(h ?? [])) }, [])
  const q = pool === 'custom' ? 'pool=custom' : ''
  /** One mode is open at a time. Its options sit in a panel that stays hidden until the mode is selected. */
  const card = (id: string, title: string, text: string, options: ReactNode) => <Fragment key={id}>
    <article className={mode === id ? 'on' : ''}>{ART[id]}<h2 id={`mode-${id}`}>{title}</h2><p>{text}</p><Btn kind="gold" className="pickmode" aria-expanded={mode === id} aria-controls={`opts-${id}`} aria-label={`Select mode: ${title}`} onClick={() => setMode(mode === id ? '' : id)}><svg viewBox="0 0 100 100" aria-hidden="true"><use href="#ball" /></svg>Select mode<span className="chev" aria-hidden="true" /></Btn></article>
    <section className={`mode-opts ${id}`} id={`opts-${id}`} aria-labelledby={`mode-${id}`} hidden={mode !== id}>{options}</section></Fragment>
  /** Shown only inside a mode that starts an auction. Spectators follow someone else's, so they never see it. */
  const pools = (note: string) => <article className="wide poolpick"><h3>Player pools</h3><p>{note}</p><div className="pools" role="group" aria-label="Player pools">
    {([['official', 'Official Player Pool', `${d.players.length} players in ${d.sets.length} sets, in the order the IPL published them, including the late additions.`], ['custom', 'Custom Player Pool', 'Only the players in your own Excel or CSV file. You upload it on the next screen.']] as const).map(([id, name, text]) => <button key={id} className="pickb poolb" aria-pressed={pool === id} onClick={() => setPool(id)}><i className="dot" aria-hidden="true" /><span><b>{name}</b><small>{text}</small></span></button>)}</div></article>
  return <main id="main">
    <section className="hero"><div><p className="big20"><b className="foil">20th</b><span className="foil">Anniversary</span></p><h1>IPL 2027 Mock Auction</h1><p>Take a franchise into the auction room. {d.players.length} players, ten purses, thirty seconds on the clock after every bid.</p>
      {cur && <div className="row"><Btn kind="gold" onClick={() => go('/play', cur)}>Resume your auction</Btn></div>}
      <p className="fine disclaimer">Unofficial fan project. Not connected with the BCCI, the IPL or any franchise.</p></div><Hero /></section>
    <section className="modes" id="modes" aria-label="Ways to play">
      {card('single', 'Single player', 'You run one franchise, or just the hammer. The AI scouts, budgets and bids for the rest. Works offline.', <><article className="wide"><h3>Join as auctioneer</h3><p>Has someone asked you to run their auction? Paste the auctioneer code or the link they sent you. You run the auction and do not bid.</p><AuctioneerForm go={go} />{!CARRIER && <p className="fine">Needs the portal on its server or inside Claude.</p>}</article>{pools('Choose who goes under the hammer.')}<article className="wide"><h3>Choose your franchise</h3><TeamChoice d={d} onPick={t => go(`/new/single?team=${t ?? 'none'}${q && '&' + q}`)} /></article></>)}
      {card('multi', 'Multiplayer', 'Play live with friends, each running a franchise.', <>{pools('Choose who goes under the hammer in the room you host.')}
        <article><h3>Host a room</h3><p>Create a room and get a separate invite link for every team.</p><Btn onClick={() => go('/new/host' + (q && '?' + q))} disabled={!MULTIPLAYER}>Host a room</Btn>{!MULTIPLAYER && <p className="fine">Needs the deployed app and its server.</p>}</article>
        <article><h3>Join a room</h3><p>Enter the six-character code from your host, or open the team link they sent you.</p><CodeForm label="Join" go={go} /></article></>)}
      {card('watch', 'Spectate', 'Follow a live room without bidding.', <article><h3>Watch a room</h3><p>Enter a room code or paste a viewer link. You can look at every team, but not take one.</p><CodeForm label="Watch" spectator go={go} />{!CARRIER && <p className="fine">Needs the deployed app and its server. In single player, the View Auction button can still show the spectator view on this screen.</p>}</article>)}
    </section>
    <nav className="flags" aria-label="The ten franchises"><ul>{TEAM_IDS.map(id => <li key={id} data-kit={id} style={{ '--t': d.teams[id].color } as React.CSSProperties}><a href={`#fr-${id}`}><Crest id={id} team={d.teams[id]} size={84} /><span>{d.teams[id].name}</span></a></li>)}</ul></nav>
    <section id="franchises"><h2>Franchises on auction morning</h2><div className="frs">{TEAM_IDS.map(id => <FranchiseCard key={id} d={d} id={id} />)}</div></section>
    {hist.length > 0 && <section><h2>Finished auctions</h2><ul className="hist">{hist.map(h => <li key={h.id}><button className="link" onClick={() => go('/history/' + h.id, h)}>{new Date(h.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, {h.team ?? 'auctioneer'}, {h.pool.toLowerCase()}</button></li>)}</ul></section>}
    <DataStatus d={d} />
  </main>
}
export async function joinRoom(code: string, body: object) { const r = await api<{ code: string; token: string }>(`/api/rooms/${code}/join`, body); pref.set('seat:' + r.code, r.token); return r }
/** For the person asked to run somebody else's single-player auction. Takes the code or the link, typed or pasted. */
function AuctioneerForm({ go }: { go: (p: string) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), ui = useUi(), got = readDesk(text, CARRIER), why = got && 'why' in got ? got.why : ''
  const type = (v: string) => { if (/[/:#?]|desk-/i.test(v)) return setText(v); const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); setText(c.length > 4 ? spacedPin(c) : c) }
  const join = async () => { if (!got || 'why' in got) return; if ('path' in got) return go(got.path); setBusy(true); try { go(await findDesk(got.pin)) } catch (x) { ui.toast((x as Error).message, 'bad'); setBusy(false) } }
  return <><form className="code desk-join" onSubmit={e => { e.preventDefault(); void join() }}>
    <label htmlFor="code-auctioneer" className="sr">Auctioneer code or link</label><input id="code-auctioneer" value={text} onChange={e => type(e.target.value)} placeholder="Code or link" autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={!CARRIER} aria-invalid={!!why || undefined} aria-describedby="why-auctioneer" /><Btn type="submit" busy={busy} disabled={!CARRIER || !got || !!why}>Join</Btn></form><p id="why-auctioneer" className="bad" role="status" hidden={!why}>{why}</p></>
}
function CodeForm({ label, spectator, go }: { label: string; spectator?: boolean; go: (p: string) => void }) {
  const ok = spectator ? !!CARRIER : MULTIPLAYER, [code, setCode] = useState(''), link = spectator ? code.match(/\/watch\/([A-Z0-9]{6})\?token=[\w.-]+|#?watch-([a-z2-9]{6})$/) : null, [busy, setBusy] = useState(false), ui = useUi(), id = 'code-' + label
  return <form className="code" onSubmit={async e => { e.preventDefault(); if (link) return go(link[1] ? link[0] : '/live/' + link[2]); if (!spectator) return go('/room/' + code); if (CARRIER === 'claude') return go('/live/' + code.toLowerCase()); setBusy(true); try { const u = new URL((await api<{ url: string }>(`/api/rooms/${code}/watch`, {})).url); go(u.pathname + u.search) } catch (x) { ui.toast((x as Error).message, 'bad') } setBusy(false) }}>
    <label htmlFor={id} className="sr">{spectator ? 'Room code or viewer link' : 'Room code'}</label><input id={id} value={code} onChange={e => { const x = e.target.value.trim(); setCode(spectator && /watch[-/]/.test(x) ? x : x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)) }} placeholder={spectator ? 'Code or viewer link' : 'ABC123'} autoComplete="off" disabled={!ok} /><Btn type="submit" busy={busy} disabled={!ok || (!link && code.length !== 6)}>{label}</Btn></form>
}
