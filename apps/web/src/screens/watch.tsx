import { useEffect, useState } from 'react'
import { money, TEAM_IDS } from '@auction/engine'
import { toTop, useKept } from '../lib/keep.ts'
import { sound } from '../lib/sound.ts'
import { voice } from '../lib/voice.ts'
import { Commentary, CommentaryToggle, VoiceVolume } from '../ui/commentary.tsx'
import { Btn, Crest, Dialog, useSession } from '../ui/ui.tsx'
import { Wash } from '../ui/wash.tsx'
import { Prep } from './accel.tsx'
import { TeamViewer } from './lobby.tsx'
import { Announcer, LiveAction, Log, LotCard, MiniToast, Scoreboard, Welcome } from './stage.tsx'

/** Everything a spectator can touch: what they hear, what they read, a look at the teams, and the way out. */
function Bar({ leave }: { leave: () => void }) {
  const { snap } = useSession(), v = snap.view, [snd, setSnd] = useState(sound.on), [vol, setVol] = useState(sound.volume), [dlg, setDlg] = useKept<'' | 'teams' | 'audio'>('watch', '')
  const left = Object.values(v.players).filter(p => p.status === 'pending' || p.status === 'skipped').length
  return <div className="bar2 stage-bar"><span className="tag watchtag">Spectator view</span><span className="grow muted where">{{ lobby: 'Waiting for the host to start', welcome: 'Opening welcome', prep: 'Acceleration round preparation', ended: 'Auction complete', open: '', result: '' }[v.core.phase] || (v.accel.stage === 'live' ? `Acceleration round, ${v.accel.list.length} players` : `Set ${v.core.set}, ${left} players to come`)}</span>
    <Btn onClick={() => setDlg('teams')}>View teams</Btn><CommentaryToggle /><Btn aria-pressed={snd} onClick={() => { sound.set(!snd); setSnd(!snd) }}>{snd ? 'Sound effects on' : 'Sound effects off'}</Btn><Btn onClick={() => setDlg('audio')}>Volume</Btn><Btn kind="danger" onClick={leave}>Leave auction</Btn>
    {dlg === 'teams' && <Dialog wide title="Teams" onClose={() => setDlg('')}><TeamViewer /></Dialog>}
    {dlg === 'audio' && <Dialog title="Volume" onClose={() => setDlg('')}><div className="stack"><VoiceVolume /><label className="vol"><span>Sound effects volume</span><input type="range" min="0" max="1" step="0.05" value={vol} disabled={!snd} onChange={e => { const x = Number(e.target.value); sound.level(x); setVol(x) }} onPointerUp={() => sound.tick()} /></label><p className="muted">These only change what you hear on this device.</p></div></Dialog>}</div>
}
/** The read-only auction. It is built without any bidding, host or management control, and the auction refuses them from here anyway. */
export function Watch({ leave }: { leave: () => void }) {
  const { snap } = useSession(), v = snap.view
  useEffect(() => { if (v.last && v.config.speed === 1) (v.last.outcome === 'SOLD' ? sound.sold() : sound.unsold()) }, [v.last?.lot, v.last?.outcome])
  useEffect(() => { toTop() }, [v.core.phase === 'lobby', v.core.phase === 'prep'])
  useEffect(() => { if (v.core.phase !== 'lobby') return; const ready = () => voice.prepare(); ready(); return voice.subscribe(ready) }, [v.core.phase === 'lobby'])
  if (v.core.phase === 'lobby') return <><Bar leave={leave} /><main id="main" className="lobby"><div><h1>Lobby</h1><p className="lead">You are watching. The auction appears here when the host starts it.</p></div>
    <section className="panel"><h2>Purses</h2><ul className="wpurses">{TEAM_IDS.map(id => <li key={id}><Crest id={id} team={snap.teams[id]} size={46} /><span className="grow"><b>{snap.teams[id].name}</b><small className="muted">{v.teams[id].slots} slots, {v.teams[id].overseas} overseas</small></span><b className="p">{money(v.teams[id].purse)}</b></li>)}</ul></section>
    <section className="panel"><h2>Teams</h2><TeamViewer /></section></main></>
  return <><Announcer /><Wash /><Bar leave={leave} />
    <main id="main" className="stage"><div className="left"><Commentary />{v.core.phase === 'prep' ? <Prep /> : v.core.welcome ? <Welcome /> : <><LotCard /><LiveAction /></>}</div><aside><Scoreboard /><Log /></aside></main>{v.config.speed > 1 && <MiniToast />}</>
}
