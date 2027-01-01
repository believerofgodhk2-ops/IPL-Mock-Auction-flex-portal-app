import { Fragment, useEffect, useRef, useState } from 'react'
import { money, TEAM_IDS, type TeamId } from '@auction/engine'
import { useKept } from '../lib/keep.ts'
import { brief } from '../lib/session.ts'
import { nextWelcome } from '../lib/welcome.ts'
import { CommentaryToggle, useVoice } from '../ui/commentary.tsx'
import { AuctioneerButton, DeskStrip } from './desk.tsx'
import { inRoom, ViewAuction } from './share.tsx'
import { Btn, Crest, Money, roleLabel, rolesText, useAct, useSession, useUi } from '../ui/ui.tsx'

export function Briefing({ team }: { team: TeamId }) {
  const { snap } = useSession(), b = brief(snap, team), f = snap.teams[team], t = snap.view.teams[team]
  return <section className="brief" data-kit={team} style={{ '--t': f.color } as React.CSSProperties}><header><Crest id={team} team={f} size={52} /><div><h2>{f.name} briefing</h2><p className="muted">{f.style}. {money(t.purse)}, {t.slots} slots, {t.overseas} overseas.</p></div></header>
    <div className="cols"><div><h3>Priority gaps</h3>{b.allocation.length ? <ol className="alloc">{b.allocation.slice(0, 5).map(a => <li key={a.role}><span>{rolesText([a.role])}</span><i style={{ width: `${Math.max(4, b.needs[a.role] * 100)}%` }} /><b>{money(a.lakh)}</b></li>)}</ol> : <p>Every role is covered. Buy for depth.</p>}<p className="muted">Covered: {rolesText(b.strengths) || 'nothing fully'}</p></div>
      <div><h3>Scouting shortlist</h3><ul className="plain">{b.targets.map(id => { const p = snap.info[id]!; return <li key={id}><b>{p.name}</b> <span className="muted">{roleLabel(p).toLowerCase()}, base {money(p.base)}</span></li> })}</ul></div>
      <div><h3>Retained squad ({f.retained.length})</h3><p className="squad">{f.retained.map(r => r.name + (r.overseas ? ' ✈' : '')).join(', ')}</p></div></div></section>
}
export function PurseEditor() {
  const { snap } = useSession(), { act } = useAct(), [all, setAll] = useState(5000), pre = snap.view.core.phase === 'lobby'
  return <div className="purses"><ul>{TEAM_IDS.map(id => { const f = snap.teams[id], t = snap.view.teams[id]; return <li key={id}><Crest id={id} team={f} size={26} /><span className="grow"><b>{id}</b>{f.refunds.map(r => { const without = f.purse - r.lakh; return <small key={r.player}>{t.startPurse === without ? 'Without' : 'Includes'} the {money(r.lakh)} refund for {r.player}{snap.me.host && pre && (t.purse === f.purse || t.purse === without) && <button className="link" onClick={() => void act({ t: 'purse', team: id, lakh: t.purse === f.purse ? without : f.purse })}>{t.purse === f.purse ? 'Remove it' : 'Add it back'}</button>}</small> })}</span><Money label={`${id} purse`} value={t.purse} disabled={!snap.me.host} onSave={lakh => void act({ t: 'purse', team: id, lakh })} /></li> })}</ul>
    {snap.me.host && <div className="row"><Money label="Purse for every franchise" value={all} onSave={setAll} /><Btn onClick={() => void act({ t: 'purseAll', lakh: all }, 'All purses updated.')}>Set every purse</Btn></div>}</div>
}
export function Invites() {
  const { s, snap } = useSession(), ui = useUi(), room = snap.room!, [link, setLink] = useState(''), [links, setLinks] = useState<Partial<Record<TeamId, string>>>({}), host = snap.me.host && !snap.me.auctioneer, seats = room.people.map(p => p.id + p.team).join()
  // Every team's link is ready as soon as the room opens, and is refreshed when seats change because that can retire a link.
  // People often join together, so it waits for the seats to settle and asks once: the server drops messages that come too fast.
  const asked = useRef(false)
  useEffect(() => { if (!host || snap.conn !== 'online') return; let on = true
    const get = async (teams: readonly TeamId[], tries: number) => { asked.current = true; const r = await Promise.all(teams.map(async t => [t, await s.ask({ t: 'invite', team: t })] as const)); if (!on) return; setLinks(l => ({ ...l, ...Object.fromEntries(r.flatMap(([t, x]) => (x.ok && x.url ? [[t, x.url]] : []))) })); const left = r.filter(([, x]) => !x.ok).map(([t]) => t); if (left.length && tries) { await new Promise(ok => setTimeout(ok, 2000)); if (on) void get(left, tries - 1) } }
    const wait = setTimeout(() => void get(TEAM_IDS, 3), asked.current ? 700 : 0); return () => { on = false; clearTimeout(wait) } }, [host, seats, snap.conn, s])
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); ui.toast('Link copied.', 'good') } catch { setLink(t) } }
  const renew = async (team: TeamId) => { const r = await s.ask({ t: 'invite', team, renew: true }); if (r.ok) { setLinks(l => ({ ...l, [team]: r.url! })); ui.toast(room.people.some(p => p.team === team) ? `New ${team} link ready. Whoever opens it takes the team over.` : `New ${team} link ready. The old one no longer works.`, 'good') } else ui.toast(r.error, 'bad') }
  const run = async (m: Parameters<typeof s.ask>[0]) => { const r = await s.ask(m); if (!r.ok) ui.toast(r.error, 'bad') }
  // The host hands out franchises and the auctioneer's part from the same list.
  const give = async (person: string, name: string, to: string) => {
    const had = to && to !== 'AUCTIONEER' && !snap.view.config.allowDuplicate ? room.people.find(p => p.team === to && p.id !== person) : undefined
    if (had && had.role !== 'host' && lobby && !(await ui.confirm(`${had.name} has ${to}. Give it to ${name} instead? ${had.name} stays in the room without a franchise.`, `Give ${to} to ${name}`))) return
    if (to !== 'AUCTIONEER') return run({ t: 'assign', person, team: (to || null) as TeamId | null })
    const now = room.people.find(p => p.role === 'auctioneer'); if (now && !(await ui.confirm(`Make ${name} the auctioneer in place of ${now.name}? ${now.name} stays in the room without a franchise.`, 'Change auctioneer'))) return
    void run({ t: 'auctioneer', person })
  }
  const taking = room.people.filter(p => p.role !== 'spectator').length, chair = room.people.find(p => p.role === 'auctioneer'), url = `${room.publicUrl}/room/${room.code}`, lobby = snap.view.core.phase === 'lobby', chosen = !!room.people.find(p => p.id === snap.me.id)?.set
  return <section className="panel"><h2>Room {room.code}</h2>
    <div className="row"><Btn onClick={() => void copy(url)}>Copy room link</Btn><span className="muted breakable">{url}</span></div>
    {link && <p className="breakable"><b>Copy this link:</b> {link}</p>}
    <h3>People{room.max ? ` (${taking} of ${room.max})` : ''}</h3>{host && <p className="muted">{room.max ? 'One person for each franchise, and one auctioneer. ' : ''}Choose a franchise or <b>Auctioneer</b> beside each name. {chair ? `${chair.name} runs the auction for you, and cannot bid.` : 'Nobody is the auctioneer yet, so you run the auction yourself, even if you also play a franchise.'}</p>}<ul className="people">{room.people.map(p => <li key={p.id}><i className={p.online ? 'dot on' : 'dot'} /><span className="grow"><b>{p.name}</b> <span className="muted">{p.role === 'host' ? 'host, ' : ''}{p.role === 'spectator' ? 'spectator' : p.role === 'auctioneer' ? 'auctioneer' : (p.team ?? 'no franchise yet')}, {p.online ? 'connected' : 'disconnected'}</span></span>
      {host && p.role !== 'spectator' && <label className="sr-label"><span className="sr">Franchise for {p.name}</span><select value={p.role === 'auctioneer' ? 'AUCTIONEER' : p.team ?? ''} onChange={e => void give(p.id, p.name, e.target.value)}><option value="">No franchise</option>{p.role !== 'host' && <option value="AUCTIONEER">Auctioneer</option>}{TEAM_IDS.map(t => <option key={t}>{t}</option>)}</select></label>}
      {host && p.role !== 'host' && <Btn kind="quiet" onClick={async () => { if (await ui.confirm(`Remove ${p.name} from the room? Their link stops working.`, 'Remove')) void run({ t: 'remove', person: p.id }) }}>Remove</Btn>}</li>)}</ul>
    {host && <><h3>Team invite links</h3><p className="muted">Each link is for one person. Once somebody has joined with it, it stays shut for everyone else. To let that person in on another phone, or to hand the team to somebody else, press <b>New link</b> and send the new one.</p><div className="row"><Btn kind="gold" disabled={!Object.keys(links).length} onClick={() => void copy(TEAM_IDS.filter(t => t !== snap.me.team && links[t]).map(t => `${snap.teams[t].name}: ${links[t]}`).join('\n'))}>Copy all links</Btn></div>
      <ul className="links">{TEAM_IDS.filter(t => t !== snap.me.team).map(t => { const by = room.people.filter(p => p.team === t); return <li key={t}><Crest id={t} team={snap.teams[t]} size={28} /><span className="grow"><b>{t}</b> <small className="muted">{by.length ? `${by.map(p => p.name).join(', ')} joined` : 'Not joined yet'}</small><input readOnly value={links[t] ?? 'Creating link'} aria-label={`Invite link for ${t}`} onFocus={e => e.target.select()} /></span><Btn disabled={!links[t]} onClick={() => void copy(links[t]!)}>Copy link</Btn><Btn kind="quiet" onClick={() => void renew(t)}>New link</Btn></li> })}</ul></>}
    {!host && !snap.me.auctioneer && !snap.me.spectator && room.mode === 'open' && lobby && <><h3>{chosen ? 'Your franchise' : 'Pick your franchise'}</h3><p className="muted">{chosen ? `The host chose ${snap.teams[snap.me.team!].name} for you. Only the host can change it.` : 'The host has the last word, and can change this before the start.'}</p><div className="pick">{TEAM_IDS.map(t => { const by = room.people.find(p => p.team === t), mine = snap.me.team === t; return <button key={t} data-kit={t} className="pickb team" style={{ '--t': snap.teams[t].color } as React.CSSProperties} aria-pressed={mine} disabled={chosen || (!!by && !mine && !snap.view.config.allowDuplicate)} onClick={() => void run({ t: 'claim', team: mine ? null : t })}><Crest id={t} team={snap.teams[t]} size={34} /><span><b>{snap.teams[t].name}</b><small>{mine ? 'Yours' : by ? `Taken by ${by.name}` : 'Free'}</small></span></button> })}</div></>}
  </section>
}
/** One team's details, opened in place directly under the team that was tapped. */
export function TeamDetails({ id, by }: { id: TeamId; by?: string }) {
  const { snap } = useSession(), f = snap.teams[id], t = snap.view.teams[id], box = useRef<HTMLElement>(null)
  useEffect(() => { box.current!.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [])
  return <section ref={box} id={`about-${id}`} className="brief about-team" data-kit={id} aria-label={`${f.name} details`} style={{ '--t': f.color } as React.CSSProperties}><header><Crest id={id} team={f} size={48} /><div><h2>{f.name}</h2><p className="muted">{by !== undefined && `${by ? `Run by ${by}` : 'Unassigned, view only'}. `}{money(t.purse)} left, {t.slots} slots, {t.overseas} overseas.</p></div></header>
    <div className="cols"><div><h3>Signings ({t.signings.length})</h3>{t.signings.length ? <ul className="plain">{t.signings.map(g => <li key={g.pid}><b>{snap.info[g.pid]!.name}</b> {money(g.price)}</li>)}</ul> : <p className="muted">None yet.</p>}</div><div><h3>Role gaps</h3><p>{rolesText(t.gaps) || 'None'}</p></div><div><h3>Retained squad ({f.retained.length})</h3><p className="squad">{f.retained.map(r => r.name + (r.overseas ? ' ✈' : '')).join(', ')}</p></div></div></section>
}
/** Read-only look at every team. There is nothing here to claim or change, and the server refuses it anyway. */
export function TeamViewer() {
  const { snap } = useSession(), held = (t: TeamId) => { const n = snap.room?.people.filter(p => p.team === t).map(p => p.name) ?? []; return n.length || snap.view.teams[t].controller !== 'human' ? n : ['the host'] }, free = TEAM_IDS.filter(t => !held(t).length), taken = TEAM_IDS.filter(t => held(t).length), [sel, setSel] = useKept<TeamId | null>('viewteam', null)
  const group = (title: string, ids: TeamId[]) => ids.length > 0 && <><h3>{title}</h3><div className="pick">{ids.map(id => <Fragment key={id}><button data-kit={id} className="pickb team" style={{ '--t': snap.teams[id].color } as React.CSSProperties} aria-expanded={sel === id} aria-controls={`about-${id}`} onClick={() => setSel(sel === id ? null : id)}><Crest id={id} team={snap.teams[id]} size={30} /><span><b>{snap.teams[id].name}</b><small>{held(id).join(', ') || (snap.view.teams[id].controller === 'ai' ? 'View only, played by the AI' : 'View only, not bidding')}</small></span></button>{sel === id && <TeamDetails id={id} by={held(id).join(', ')} />}</Fragment>)}</div></>
  return <div className="viewer">{group(`Unassigned teams (${free.length})`, free)}{group(`Assigned teams (${taken.length})`, taken)}</div>
}
export function Lobby({ back, preview }: { back: () => void; preview?: () => void }) {
  const { snap } = useSession(), { act, busy } = useAct(), c = snap.view.config, team = snap.me.team, [see, setSee] = useKept<TeamId>('see', team ?? 'CSK'), shown = team ?? see, voice = useVoice()
  useEffect(() => { voice.prepare() }, [voice.state])
  return <main id="main" className="lobby">
    <div className="lobby-top"><div><h1>{inRoom(snap) ? 'Lobby' : 'Before the auction'}</h1><p className="muted">{snap.players.length} players, {c.seconds} second countdown{c.wisher ? ', wisher mode' : ''}{c.mode === 'assigned' ? ', host-assigned' : ''}.</p></div><div className="row"><Btn onClick={back}>Back</Btn><AuctioneerButton />{!snap.me.spectator && <ViewAuction preview={preview} />}<CommentaryToggle />{snap.me.host ? <Btn kind="gold" className="big" busy={busy === 'start'} onClick={() => void act({ t: 'start', welcome: nextWelcome() })}>Start the auction</Btn> : <p className="muted">{snap.me.auctioneer ? 'You are the auctioneer. ' : team ? `You have ${team}. ` : snap.room?.mode === 'assigned' ? 'The host will assign your franchise. ' : ''}Waiting for the host to start.</p>}</div></div>
    <DeskStrip />
    {inRoom(snap) && <Invites />}
    {!team && <label className="fields">Briefing for<select value={see} onChange={e => setSee(e.target.value as TeamId)}>{TEAM_IDS.map(t => <option key={t} value={t}>{snap.teams[t].name}</option>)}</select></label>}
    <Briefing key={shown} team={shown} /><section className="panel"><h2>Purses</h2><PurseEditor /></section></main>
}
