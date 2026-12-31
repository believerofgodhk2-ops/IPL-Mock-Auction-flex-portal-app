import { useEffect, useMemo, useRef, useState } from 'react'
import { useKept } from '../lib/keep.ts'
import { money, requiredBid, TEAM_IDS, type Config, type PlayerInfo, type TeamId } from '@auction/engine'
import { Btn, Dialog, roleLabel, setTitle, useAct, useSession } from '../ui/ui.tsx'
import { pref } from '../lib/platform.ts'
import { PurseEditor } from './lobby.tsx'

export function HostPanel() {
  const { snap } = useSession(), { act, busy } = useAct(), v = snap.view, [dlg, setDlg] = useKept<'' | 'reset' | 'sold' | 'purse'>('host', ''), [menu, setMenu] = useKept('setMenu', false), open = v.core.phase === 'open', live = open || v.core.phase === 'result', accel = v.accel.stage === 'live', B = !!busy
  // Open by default, except on phones, where it would push the player and the Bid button off the screen. The auctioneer never bids.
  const [show, setShow] = useState(() => (pref.get('hostPanel') ?? (matchMedia('(max-width: 560px)').matches && !snap.me.auctioneer ? '0' : '1')) === '1'), flip = () => { pref.set('hostPanel', show ? '0' : '1'); setShow(!show) }
  return <section className="host" aria-label="Host controls"><header><h2>Host controls</h2><Btn kind="danger" className="finish" disabled={B} onClick={() => void act({ t: 'quit' })}>Finish auction</Btn><Btn kind="quiet" aria-expanded={show} aria-controls="host-groups" onClick={flip}>{show ? 'Hide' : 'Show'}<span className="chev" aria-hidden="true" /></Btn></header><div className="groups" id="host-groups" hidden={!show}>
    <fieldset><legend>Auction</legend><Btn kind="gold" disabled={!open || !v.lot?.leader || B} onClick={() => void act({ t: 'hammer' })}>Hammer</Btn><Btn disabled={(!live && v.core.phase !== 'welcome') || B} onClick={() => void act({ t: v.core.paused ? 'resume' : 'pause' })}>{v.core.paused ? 'Resume' : 'Pause'}</Btn><Btn disabled={B} onClick={() => setDlg('reset')}>Reset</Btn></fieldset>
    <fieldset><legend>Player status</legend><Btn disabled={!open || B} onClick={() => setDlg('sold')}>Sold</Btn><Btn disabled={!open || B} onClick={() => void act({ t: 'unsold' })}>Unsold</Btn></fieldset>
    <fieldset><legend>Navigation</legend><Btn disabled={!live || B} onClick={() => void act({ t: 'nextPlayer' })}>Next player</Btn><Btn disabled={!live || accel || B} onClick={() => void act({ t: 'nextSet' })}>Next set</Btn><Btn kind="gold" aria-expanded={menu} aria-controls="set-menu" onClick={() => setMenu(!menu)}>{accel ? 'Round list' : 'All sets'}<span className="chev" aria-hidden="true" /></Btn><Btn disabled={!live || accel || B} onClick={() => void act({ t: 'prep' })}>Go to acceleration round</Btn></fieldset>
    <fieldset><legend>Settings</legend><label className="inline">Countdown <select value={v.config.seconds} onChange={e => void act({ t: 'seconds', seconds: Number(e.target.value) as Config['seconds'] })}>{[30, 20, 15, 10, 5].map(x => <option key={x} value={x}>{x} s</option>)}</select></label><Btn onClick={() => setDlg('purse')}>Edit purses</Btn></fieldset></div>
    {show && !accel && !!v.core.up?.length && <UpNext />}
    {show && menu && <SetMenu onClose={() => setMenu(false)} />}
    {dlg === 'reset' && <Dialog title="Reset" onClose={() => setDlg('')}><p>What do you want to reset?</p><div className="stack"><Btn disabled={!live} onClick={() => { setDlg(''); void act({ t: 'reset', scope: 'lot' }) }}>This lot only</Btn><Btn kind="danger" onClick={() => { setDlg(''); void act({ t: 'reset', scope: 'auction' }) }}>The whole auction</Btn></div></Dialog>}
    {dlg === 'purse' && <Dialog title="Edit purses" onClose={() => setDlg('')}><PurseEditor /></Dialog>}
    {dlg === 'sold' && v.lot && <ManualSold key={v.lot.no} onClose={() => setDlg('')} />}
  </section>
}
function ManualSold({ onClose }: { onClose: () => void }) {
  const { snap } = useSession(), { act, busy } = useAct(), lot = snap.view.lot!, p = snap.info[lot.pid]!, [team, setTeam] = useState<TeamId>(lot.leader ?? snap.me.team ?? 'CSK'), [cr, setCr] = useState((lot.price / 100).toFixed(2)), n = Math.round(parseFloat(cr) * 100)
  return <Dialog title={`Sell ${p.name}`} onClose={onClose}><form className="fields" onSubmit={async e => { e.preventDefault(); if (await act({ t: 'sold', team, price: n })) onClose() }}>
    <label>Franchise<select value={team} onChange={e => setTeam(e.target.value as TeamId)}>{TEAM_IDS.map(t => <option key={t} value={t}>{t}, {money(snap.view.teams[t].purse)} left{t === lot.leader ? ' (highest bidder)' : ''}</option>)}</select></label>
    <label>Price in crore<input inputMode="decimal" value={cr} onChange={e => setCr(e.target.value)} /></label>
    <div className="row"><Btn onClick={() => setCr((lot.price / 100).toFixed(2))}>Current price</Btn><Btn onClick={() => setCr((p.base / 100).toFixed(2))}>Base price</Btn><Btn onClick={() => setCr((requiredBid(p.base, lot.price, !!lot.leader) / 100).toFixed(2))}>Next bid</Btn></div>
    <div className="row end"><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" kind="gold" busy={!!busy} disabled={!Number.isFinite(n)}>Mark sold</Btn></div></form></Dialog>
}
/** What the host has brought forward, soonest first. Each entry can be taken back. */
function UpNext() {
  const { snap } = useSession(), { act, busy } = useAct(), now = snap.view.lot
  return <div className="upnext" role="region" aria-label="Up next"><b>Up next</b><ol className="plain">{snap.view.core.up!.map(x => { const name = x.pid ? snap.info[x.pid]!.name : x.set!; return <li key={x.pid ?? 's-' + x.set}><span>{name}{x.set && <small>{x.on && now?.set === x.set ? 'under way, ' : ''}{x.left} to come</small>}</span><button type="button" aria-label={`Take ${name} off up next`} disabled={!!busy} onClick={() => void act({ t: 'takeBack', ...(x.pid ? { pid: x.pid } : { set: x.set! }) })}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg></button></li> })}</ol></div>
}
/** Ignores case and accents, so a plain keyboard finds every name. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/**
 * Every set in auction order. Each one opens to show its players and folds away again, and Go jumps straight to it. Jumping asks first,
 * drops an open lot without losing the player, and is recorded in the audit log by the engine. The search finds players and sets, and Bring up
 * puts either one next without disturbing the open lot; the auction then returns to the set it was in.
 */
function SetMenu({ onClose }: { onClose: () => void }) {
  const { snap } = useSession(), { act, busy } = useAct(), v = snap.view, accel = v.accel.stage === 'live', now = v.lot?.set ?? v.core.set, [open, setOpen] = useKept<string[]>('setsOpen', [now]), [q, setQ] = useState(''), [only, setOnly] = useState('')
  const by = useMemo(() => { const m: Record<string, PlayerInfo[]> = Object.fromEntries(snap.sets.map(c => [c, []])); for (const p of snap.players) m[p.set]?.push(p); return m }, [snap.sets, snap.players])
  const list = useRef<HTMLOListElement>(null); useEffect(() => { const l = list.current, x = l?.querySelector<HTMLElement>('.here'); if (l && x) l.scrollTop += x.getBoundingClientRect().top - l.getBoundingClientRect().top - 60 }, []) // opens at the current set
  const wait = (id: string) => ['pending', 'skipped'].includes(v.players[id]!.status), can = (id: string) => v.core.phase !== 'prep' && (accel ? !v.players[id]!.accelUsed && v.players[id]!.status !== 'live' : wait(id))
  const row = (p: PlayerInfo) => { const x = v.players[p.id]!; return <li key={p.id}><span className="grow"><b>{p.name}</b> <span className="muted">{roleLabel(p)}, {words.length ? `${p.set}, ` : ''}{money(p.base)}</span></span><span className={`st ${x.status}`}>{x.status === 'sold' ? `Sold to ${x.team}, ${money(x.price)}` : { pending: 'To come', skipped: 'Skipped', live: 'On the block', unsold: 'Unsold' }[x.status]}</span>{!accel && v.core.up?.some(u => u.pid === p.id) ? <span className="st next">Up next</span> : can(p.id) && <Btn kind="quiet" aria-label={`Bring up ${p.name}`} disabled={!!busy} onClick={async () => { if (accel) { if (await act({ t: 'selectPlayer', pid: p.id })) onClose() } else void act({ t: 'bringUp', pid: p.id }, `${p.name} is up next.`) }}>Bring up</Btn>}</li> }
  if (accel) return <div className="setmenu" id="set-menu" role="region" aria-label="Acceleration round list"><ul className="plain rows">{v.accel.list.map(id => row(snap.info[id]!))}</ul></div>
  const words = plain(q).split(/\s+/).filter(Boolean), hit = (t: string) => { const x = plain(t); return words.every(w => x.includes(w)) }, looking = words.length > 0
  const sets = snap.sets.filter(c => (!only || c === only) && (!looking || (!only && hit(`${c} ${setTitle(c)}`))))
  const rank = (p: PlayerInfo) => (can(p.id) ? 0 : 4) + (plain(p.name).startsWith(words[0] ?? '') ? 0 : plain(p.name).includes(words[0] ?? '') ? 1 : 2), found = looking ? (only ? by[only]! : snap.players).filter(p => hit(`${p.name} ${roleLabel(p)} ${p.country}`)).sort((a, b) => rank(a) - rank(b)) : []
  const queued = (c: string) => v.core.up?.find(u => u.set === c), set = (c: string) => {
    const all = by[c]!, left = all.filter(p => wait(p.id)).length, on = only === c || open.includes(c), here = c === now && v.core.phase !== 'prep', name = setTitle(c), u = queued(c)
    return <li key={c} className={here ? 'here' : ''}><div className="sethead"><button type="button" aria-expanded={on} aria-controls={`set-${c}`} onClick={() => { if (only === c) setOnly(''); setOpen(on ? open.filter(x => x !== c) : [...open, c]) }}><span className="chev" aria-hidden="true" /><span className="setname"><b>{c}</b>{name && <span>{name}</span>}</span><small>{here ? 'Current, ' : ''}{left ? `${left} of ${all.length} to come` : here ? 'last player' : 'done'}</small></button><Btn kind="gold" aria-label={`Go to ${c}`} disabled={!left || !!busy} onClick={async () => { if (await act({ t: 'selectSet', set: c })) onClose() }}>Go</Btn></div>
      {(on || looking) && left > 0 && !here && c !== v.core.set && <div className="setup"><span className="muted">{u ? 'This set is up next.' : 'Auction this whole set next, then return to the current one.'}</span>{!u && <Btn aria-label={`Bring up set ${c}`} disabled={!!busy || v.core.phase === 'prep'} onClick={() => void act({ t: 'bringUp', set: c }, `${c} is up next.`)}>Bring up set</Btn>}</div>}
      {on && <ul className="plain rows" id={`set-${c}`} aria-label={`Players in ${c}`}>{all.map(row)}</ul>}</li>
  }
  return <div className="setmenu" id="set-menu" role="region" aria-label="All sets">
    <div className="find" role="search"><label className="seek"><span className="sr">Search players and sets</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg><input type="search" value={q} placeholder="Search a player or a set" autoComplete="off" spellCheck={false} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') } }} /></label>
      <label><span className="sr">Show one set</span><select value={only} onChange={e => setOnly(e.target.value)}><option value="">Every set</option>{snap.sets.map(c => <option key={c} value={c}>{c}{setTitle(c) && `, ${setTitle(c)}`}</option>)}</select></label></div>
    <div className="row"><p className="muted grow">Bring up puts a player or a whole set next, and the auction then returns to the current set. Go moves the auction to a set, and it carries on down the list from there.</p>{!looking && !only && <Btn kind="quiet" onClick={() => setOpen(open.length < snap.sets.length ? [...snap.sets] : [])}>{open.length < snap.sets.length ? 'Expand all' : 'Minimise all'}</Btn>}</div>
    <p className="sr" role="status">{looking ? `${found.length} ${found.length === 1 ? 'player' : 'players'} and ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} found` : ''}</p>
    {looking && <ul className="plain rows found" aria-label="Players found">{found.slice(0, 60).map(row)}{found.length > 60 && <li className="muted">Showing 60 of {found.length}. Type more to narrow the list.</li>}{!found.length && !sets.length && <li className="muted">No player or set matches.</li>}</ul>}
    {(!looking || sets.length > 0) && !(looking && only) && <ol className="plain" ref={list}>{sets.map(set)}</ol>}</div>
}
