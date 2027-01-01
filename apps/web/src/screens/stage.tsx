import { Fragment, useEffect, useRef, useState } from 'react'
import { introTime, money, ROLE_NAMES, TEAM_IDS, type PlayerInfo, type TeamId, type View } from '@auction/engine'
import { toTop, useKept } from '../lib/keep.ts'
import { sound } from '../lib/sound.ts'
import { holding, tension } from '../lib/tension.ts'
import { Btn, Crest, Dialog, roleClass, roleLabel, rolesText, secondary, useAct, useSession } from '../ui/ui.tsx'
import { Commentary, CommentaryToggle } from '../ui/commentary.tsx'
import { Finale } from '../ui/finale.tsx'
import { Credit, Portrait, usePhoto } from '../ui/portrait.tsx'
import { band, rim, Wash } from '../ui/wash.tsx'
import { HostPanel } from './host.tsx'
import { Nominate, Prep } from './accel.tsx'
import { Invites, TeamDetails } from './lobby.tsx'
import { AuctioneerButton, DeskStrip } from './desk.tsx'
import { inRoom, ViewAuction } from './share.tsx'

const C = 2 * Math.PI * 52
/** Only this component touches the DOM while the clock runs, and only with a dash offset and a number. */
function Ring() {
  const { s, snap } = useSession(), arc = useRef<SVGCircleElement>(null), num = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null), total = snap.view.lot?.total ?? 30_000, speed = snap.view.config.speed, whole = useRef(1); whole.current = introTime(snap.view.lot?.mark)
  useEffect(() => {
    let raf = 0, prev = -1
    const loop = () => {
      const wait = s.introLeft(), left = wait || s.remaining(), sec = Math.ceil(left / 1000), hot = !wait && left > 0 && left <= Math.min(5000, total / 2)
      if (arc.current) arc.current.style.strokeDashoffset = String(C * (wait ? wait / whole.current : 1 - left / total))
      box.current?.classList.toggle('waiting', wait > 0)
      if (sec !== prev) { if (num.current) num.current.textContent = String(sec); box.current?.classList.toggle('hot', hot); if (hot && speed === 1 && sec < prev) sound.tick(); prev = sec }
      raf = requestAnimationFrame(loop)
    }
    loop(); return () => cancelAnimationFrame(raf)
  }, [s, total, speed])
  return <div className="ring" ref={box} role="timer" aria-label="Seconds left"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" className="track" /><circle ref={arc} cx="60" cy="60" r="52" className="arc" strokeDasharray={C} /></svg><small aria-hidden="true">Opens in</small><span ref={num} /></div>
}
function Count({ value }: { value: number }) {
  const [v, setV] = useState(value), from = useRef(value)
  useEffect(() => {
    const a = from.current; if (a === value) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || value < a) { from.current = value; setV(value); return }
    let raf = 0; const t0 = performance.now()
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 260), x = Math.round(a + (value - a) * (1 - (1 - k) ** 3)); from.current = x; setV(x); if (k < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{money(v)}</>
}
export function Announcer() {
  const { s, snap } = useSession(), { lot, last } = snap.view, [polite, setP] = useState(''), [loud, setL] = useState(''), p = lot && snap.info[lot.pid]
  useEffect(() => { if (p) setL(`Lot ${lot!.no}. ${p.name}, ${roleLabel(p)}, ${p.country}. Base price ${money(p.base)}.`) }, [lot?.no])
  useEffect(() => { if (lot && !snap.view.core.intro && snap.view.core.phase === 'open' && !lot.bidCount) setP('Bidding is open.') }, [snap.view.core.intro, lot?.no])
  useEffect(() => { if (lot?.leader) { const t = setTimeout(() => setP(`${lot.leader} bids ${money(lot.price)}`), 250); return () => clearTimeout(t) } }, [lot?.bidCount])
  const pass = snap.view.log.findLast(l => l.kind === 'pass'), human = !!pass && snap.view.teams[pass.team!].controller === 'human'
  useEffect(() => { if (human && pass.lot === lot?.no) setP(`${snap.teams[pass.team!].name} passes`) }, [pass?.n])
  useEffect(() => { if (last) setL(last.outcome === 'SOLD' ? `Sold. ${last.name} to ${snap.teams[last.team!].name} for ${money(last.price)}.` : `Unsold. ${last.name}.`) }, [last?.lot, last?.outcome])
  useEffect(() => { let was = 99; const t = setInterval(() => { const x = Math.ceil(s.remaining() / 1000); for (const m of [10, 5]) if (was > m && x <= m && x > 0 && was < 99) setP(`${m} seconds left`); was = x || 99 }, 250); return () => clearInterval(t) }, [s])
  // The music for the pause while a franchise makes up its mind.
  const hold = holding(snap.view), bids = useRef({ no: 0, n: 0 })
  useEffect(() => { const was = bids.current, no = lot?.no ?? 0, n = lot?.bidCount ?? 0; bids.current = { no, n }; tension.follow(hold, no === was.no && n > was.n) }, [hold, lot?.no, lot?.bidCount, lot?.thinking])
  useEffect(() => { tension.ready() }, [lot?.no]); useEffect(() => () => tension.stop(), [])
  return <><div className="sr" aria-live="polite">{polite}</div><div className="sr" aria-live="assertive">{loud}</div></>
}

/** The hammer comes down on its block, and the tick or cross springs up out of the blow. All three share one centre, on every screen size. */
const Tick = ({ sold }: { sold?: boolean }) => <span className="struck" aria-hidden="true"><svg className="anvil" viewBox="0 0 520 300"><use href="#block" /></svg><i className="ring" /><svg viewBox="0 0 80 80" className="mark" aria-hidden="true"><circle cx="40" cy="40" r="35" pathLength="1" />{sold ? <path d="M23 41l12 12 23-26" pathLength="1" /> : <><path d="M26 26l28 28" pathLength="1" /><path d="M54 26 26 54" pathLength="1" /></>}</svg><i className="swing"><svg className="ghost" viewBox="0 0 900 520"><use href="#hammer" /></svg><svg className="ghost two" viewBox="0 0 900 520"><use href="#hammer" /></svg><svg className="strike" viewBox="0 0 900 520"><use href="#hammer" /></svg></i></span>
function Result({ last, p }: { last: NonNullable<View['last']>; p: PlayerInfo }) {
  const { snap } = useSession(), sold = last.outcome === 'SOLD', f = last.team ? snap.teams[last.team] : null
  // On small screens part of the card can be off the page, so it is brought into view for the announcement.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { const r = box.current!.getBoundingClientRect(), top = (document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0) + 8, by = Math.min(r.bottom + 10 - innerHeight, r.top - top); if (by > 0 && r.top < innerHeight) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [])
  return <div ref={box} className={`verdict ${sold ? 'sold' : 'unsold'}`} style={band(f?.color ?? '#ef4b4b', last.team)}>
    <Finale sold={sold} color={f?.color ?? '#ecbd52'} />
    {sold && f ? <div className="verdict-in" style={{ '--name': p.name.length, '--team': f.name.length } as React.CSSProperties}>
      <div className="v-top"><Tick sold /><strong className="stamp">SOLD</strong><span className="v-name">{p.name}</span>{last.manual && <span className="muted">Host decision</span>}</div>
      <div className="v-to" data-kit={last.team!}><b className="v-team">{f.name}</b><span className="v-kit"><Crest grand id={last.team!} team={f} size={300} /></span><b className="v-price">{money(last.price)}</b></div></div>
      : <div className="verdict-in"><Tick /><strong className="stamp">{last.outcome}</strong><span className="v-name">{p.name}</span><span className="muted">No sale{last.round === 'main' ? '. Can return in the acceleration round.' : '.'}</span>{last.manual && <span className="muted">Host decision</span>}</div>}</div>
}
export function MiniToast() {
  const { snap } = useSession(), { last } = snap.view, f = last?.team ? snap.teams[last.team] : null
  if (!last) return null
  return <div key={last.lot} className={`mini ${f ? 'good' : 'bad'}`} data-kit={last.team ?? undefined} style={f ? band(f.color, last.team) : undefined}>{f ? <><b>Sold</b><span>{last.name} to {last.team}, {money(last.price)}</span></> : `Unsold: ${last.name}`}</div>
}

/** Shown while the auctioneer opens the event. Her words are in the subtitles above. */
export function Welcome() {
  const { snap } = useSession(), { act, busy } = useAct(), w = snap.view.core.welcome!
  return <section className="lot welcome" aria-label="Opening welcome"><svg viewBox="0 0 240 216" aria-hidden="true"><use href="#em20" /></svg>
    <h1>Welcome to the IPL{'\u00a0'}2027 Mock{'\u00a0'}Auction</h1><p className="foil">Celebrating the 20th anniversary of the IPL</p>
    <div className="steps" role="img" aria-label={`Part ${w.part + 1} of ${w.picks.length}`}>{w.picks.map((_, i) => <i key={i} className={i < w.part ? 'done' : i === w.part ? 'now' : ''} />)}</div>
    <p className="muted">{snap.view.core.paused ? 'Paused. ' : ''}The first player comes up when the auctioneer has finished.</p>{snap.me.host && <Btn busy={busy === 'skipWelcome'} onClick={() => void act({ t: 'skipWelcome' })}>Skip welcome</Btn>}</section>
}

export function LotCard() {
  const { snap } = useSession(), { act, busy } = useAct(), { lot, last, core, teams, config } = snap.view, me = snap.me.team, [photo, fail] = usePhoto(lot ? snap.info[lot.pid] : undefined)
  if (!lot) return <div className="lot empty"><p>Bringing up the next player.</p></div>
  const p = snap.info[lot.pid]!, lead = lot.leader ? snap.teams[lot.leader] : null, t = me ? teams[me] : null, closed = core.phase !== 'open', mine = lot.leader === me && !!me
  const out = !!me && lot.passed.includes(me)
  const why = !me || !t ? '' : closed ? 'Bidding is closed' : core.intro ? 'Bidding opens when the introduction ends' : out ? 'You passed on this player. You can bid again on the next one.' : core.paused ? 'The auction is paused' : mine ? 'You hold the highest bid' : t.slots <= 0 ? 'Your squad is full' : p.overseas && t.overseas <= 0 ? 'No overseas slot left' : core.next > t.purse ? 'Above your remaining purse' : ''
  const sec = secondary(p), state = last ? (last.outcome === 'SOLD' ? ' is-sold' : ' is-unsold') : ''
  return <section className={'lot' + state} aria-label="Current lot" data-kit={lot.leader ?? undefined} style={{ ...band(lead?.color ?? '#33497f', lot.leader), ...(last?.team && { '--rim': rim(snap.teams[last.team].color, last.team) }) } as React.CSSProperties}><Wash inside />
    <div className="lot-top"><span>Lot {lot.no}{lot.round === 'accel' ? ', acceleration round' : `, set ${lot.set}`}</span><Credit photo={photo} />{core.paused && <span className="tag warn">{core.pauseReason || 'Paused'}</span>}</div>
    <div className="lot-main"><Portrait p={p} photo={photo} fail={fail} />
      <div className="who"><h1 style={{ '--name': p.name.length, '--word': Math.max(...p.name.split(/\s+/).map(w => w.length)) } as React.CSSProperties}><span>{p.name}</span></h1><p className="facts"><b className={`role ${roleClass(p)}`}>{roleLabel(p)}</b><span>{p.country}</span>{p.bats && <span>{p.bats === 'L' ? 'Left' : 'Right'}-handed bat</span>}{p.bowls && p.role !== 'WICKETKEEPER' && <span>{p.bowls}</span>}{p.age && <span>Age {p.age}</span>}<span>{p.capped ? 'Capped' : 'Uncapped'}</span>{p.overseas && <span>Overseas</span>}</p>
        <dl className="nums"><div><dt>Base price</dt><dd>{money(p.base)}</dd></div>{sec && <div><dt>{p.role === 'BATTER' ? 'Bats as' : 'Also'}</dt><dd>{sec}</dd></div>}</dl>
        {(p.notes || p.extra) && <p className="muted pnotes">{[p.notes, ...Object.entries(p.extra ?? {}).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('. ')}</p>}</div><Ring /></div>
    <div className="paddle"><div><span>{lead ? <b className="hb">Highest bid</b> : core.intro ? 'Base price' : 'Opening price'}</span><strong className="price"><Count value={lot.price} /></strong></div>{lead ? <div className="leader"><Crest id={lot.leader!} team={lead} size={84} /><span>{lead.name}{mine && <small>Your Team</small>}</span></div> : <div className="leader"><span>{core.intro ? 'Meet the player' : 'No bids yet'}</span></div>}</div>
    {me && <div className="bidbar"><Btn kind="gold" className="bidbtn" disabled={!!why} busy={busy === 'bid'} aria-keyshortcuts="b" onClick={() => void act({ t: 'bid', lot: lot.no, price: core.next })}>Bid {money(core.next)}<kbd>B</kbd></Btn><Btn className="passbtn" disabled={closed || mine || out} title="Final for this player" busy={busy === 'pass'} onClick={() => void act({ t: 'pass', lot: lot.no })}>{out ? 'Passed' : 'Pass'}</Btn><p className="muted">{why || `${money(t!.purse)} left, ${t!.slots} slots, ${t!.overseas} overseas. A pass is final for this player.`}</p></div>}
    {last && config.speed === 1 && <Result last={last} p={p} />}
  </section>
}

/** Who is in, leading or out on this player, and every bid and pass as it happens. The same for everyone in the room. */
export function LiveAction() {
  const { snap } = useSession(), { lot, log, teams, core } = snap.view, [see, setSee] = useKept<TeamId | null>('chip', null)
  if (!lot) return null
  const live = core.phase === 'open' && !core.intro, p = snap.info[lot.pid]!, acts = log.filter(l => l.lot === lot.no).reverse()
  const st = (id: TeamId): [string, string] => { const t = teams[id]; return lot.leader === id ? ['lead', core.phase === 'open' ? 'Leading' : 'Highest bid'] : lot.passed.includes(id) ? ['passed', 'Passed'] : t.controller === 'none' ? ['off', 'Not bidding'] : t.slots <= 0 || (p.overseas && t.overseas <= 0) || core.next > t.purse ? ['off', 'Cannot bid'] : live && lot.thinking === id ? ['in think', 'Thinking'] : ['in', 'In'] }
  return <section className="action" aria-label="Live action"><h2>Live action: {p.name}</h2><ul className="chips">{TEAM_IDS.map(id => { const [c, l] = st(id); return <Fragment key={id}><li data-kit={id} className={c} style={{ '--t': snap.teams[id].color } as React.CSSProperties}><button className="plaque" title="Show squad" aria-expanded={see === id} aria-controls={`about-${id}`} onClick={() => setSee(see === id ? null : id)}><Crest id={id} team={snap.teams[id]} size={34} /><span><b>{id}</b> <small>{l}</small></span></button></li>{see === id && <li className="about"><TeamDetails id={id} /></li>}</Fragment> })}</ul>
    <ol tabIndex={0} aria-label="Bids and passes on this player">{acts.map(l => <li key={l.n} className={'a-' + l.kind}><Crest id={l.team!} team={snap.teams[l.team!]} size={22} /><span>{l.text}</span></li>)}{!acts.length && <li className="muted">No bids or passes yet.</li>}</ol></section>
}

export function Scoreboard() {
  const { snap } = useSession(), [open, setOpen] = useKept<TeamId | null>('team', null), v = snap.view, order = [...TEAM_IDS].sort((a, b) => Number(b === snap.me.team) - Number(a === snap.me.team)), live = v.core.phase === 'open'
  return <section className="board" aria-label="Franchises"><header><svg viewBox="0 0 240 216" aria-hidden="true"><use href="#em20" /></svg><h2 className="foil">Franchises</h2></header><ul>{order.map(id => {
    const t = v.teams[id], f = snap.teams[id], on = open === id, lead = live && v.lot?.leader === id, out = live && !!v.lot?.passed.includes(id), think = live && v.lot?.thinking === id
    return <li key={id} id={`team-${id}`} data-kit={id} className={lead ? 'lead' : out ? 'out' : ''} style={{ '--t': f.color } as React.CSSProperties}><button className="plaque" aria-expanded={on} onClick={() => setOpen(on ? null : id)}><Crest grand id={id} team={f} size={82} />
      <span className="grow"><span className="line"><b>{id}</b><small className={`ctl ${t.controller}${think ? ' think' : ''}`}>{lead ? 'Leading' : out ? 'Passed' : think ? 'Thinking' : id === snap.me.team ? 'You' : { human: 'Human', ai: 'AI', none: 'Not bidding' }[t.controller]}</small><b className="p">{money(t.purse)}</b></span><span className="full one">{f.name}</span><i className="bar"><i style={{ width: `${Math.min(100, (t.purse / Math.max(1, t.startPurse)) * 100)}%` }} /></i><small className="one">{t.slots} slots, {t.overseas} overseas{t.gaps.length ? `. Gaps: ${rolesText(t.gaps.slice(0, 3))}` : '. No gaps'}</small></span></button>
      {on && <div className="signs">{t.signings.length ? <ul className="plain">{t.signings.map(g => <li key={g.pid}><span>{snap.info[g.pid]!.name}</span><b>{money(g.price)}</b></li>)}</ul> : <p className="muted">No signings yet.</p>}{t.gaps.length > 0 && <p className="muted">All gaps: {t.gaps.map(g => ROLE_NAMES[g].toLowerCase()).join(', ')}</p>}</div>}</li> })}</ul></section>
}
export function Log() {
  const { snap } = useSession(), { log } = snap.view, watch = snap.me.spectator, [f, setF] = useKept('log', 'all'), show = log.filter(l => watch && (l.kind === 'host' || l.kind === 'ai') ? false : f === 'all' || (f === 'ai' ? l.kind === 'ai' || l.kind === 'pass' || (l.kind === 'bid' && /\. /.test(l.text)) : f === 'res' ? l.kind === 'sold' || l.kind === 'unsold' : l.kind === 'host'))
  return <section className="log" aria-label="Activity"><header><h2>Activity</h2><label><span className="sr">Show</span><select value={f} onChange={e => setF(e.target.value)}><option value="all">Everything</option>{!watch && <option value="ai">AI reasoning</option>}<option value="res">Results</option>{!watch && <option value="host">Host actions</option>}</select></label></header><ol tabIndex={0} aria-label="Activity entries">{show.slice(-60).reverse().map(l => <li key={l.n} className={l.kind}>{l.text}</li>)}</ol></section>
}

export function Stage({ leave, preview }: { leave: () => void; preview?: () => void }) {
  const { snap } = useSession(), { act } = useAct(), v = snap.view, [snd, setSnd] = useState(sound.on), [dlg, setDlg] = useKept<'' | 'nom' | 'room'>('stage', ''), host = snap.me.host
  const go = useRef(() => {}); go.current = () => { const { lot, core, teams } = v, me = snap.me.team; if (me && lot && core.phase === 'open' && !core.intro && !core.paused && lot.leader !== me && !lot.passed.includes(me) && core.next <= teams[me].purse) void act({ t: 'bid', lot: lot.no, price: core.next }) }
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key.toLowerCase() !== 'b' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input,select,textarea')) return; e.preventDefault(); go.current() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  useEffect(() => { if (v.last && v.config.speed === 1) (v.last.outcome === 'SOLD' ? sound.sold() : sound.unsold()) }, [v.last?.lot, v.last?.outcome])
  useEffect(() => { toTop() }, [v.core.phase === 'prep', !!v.core.welcome])
  const left = Object.values(v.players).filter(p => p.status === 'pending' || p.status === 'skipped').length
  return <><Announcer /><Wash />
    <div className="bar2 stage-bar"><Btn kind="quiet" onClick={leave}>Leave</Btn><span className="grow muted where">{v.core.welcome ? 'Opening welcome' : v.core.phase === 'prep' ? 'Acceleration round preparation' : v.accel.stage === 'live' ? `Acceleration round, ${v.accel.list.length} players` : `Set ${v.core.set}, ${left} players to come`}</span>
      {host && v.config.mode === 'single' && v.core.phase !== 'prep' && <span className="seg" role="group" aria-label="Playback speed">{([1, 4, 15] as const).map(x => <button key={x} aria-pressed={v.config.speed === x} onClick={() => void act({ t: 'speed', speed: x })}>{x === 1 ? 'Real time' : x + 'x'}</button>)}</span>}
      {host && v.core.phase !== 'prep' && <Btn onClick={() => void act({ t: v.core.paused ? 'resume' : 'pause' })}>{v.core.paused ? 'Resume' : 'Pause'}</Btn>}
      {snap.me.team && v.core.phase !== 'prep' && v.accel.stage !== 'live' && <Btn onClick={() => setDlg('nom')}>Nominate player</Btn>}{inRoom(snap) && <Btn onClick={() => setDlg('room')}>Room</Btn>}<AuctioneerButton />
      {!snap.me.spectator && <ViewAuction preview={preview} />}<CommentaryToggle /><Btn aria-pressed={snd} onClick={() => { sound.set(!snd); setSnd(!snd) }}>{snd ? 'Sound on' : 'Sound off'}</Btn></div>
    <main id="main" className="stage"><div className="left"><Commentary /><DeskStrip />{v.core.phase === 'prep' ? <><Prep />{host && <HostPanel />}</> : v.core.welcome ? <><Welcome />{host && <HostPanel />}</> : <><LotCard />{host && <HostPanel />}<LiveAction /></>}</div><aside><Scoreboard /><Log /></aside></main>
    {v.config.speed > 1 && <MiniToast />}
    {dlg === 'nom' && <Dialog wide title="Nominate for the acceleration round" onClose={() => setDlg('')}><Nominate /></Dialog>}{dlg === 'room' && <Dialog wide title="Room" onClose={() => setDlg('')}><Invites /></Dialog>}</>
}
