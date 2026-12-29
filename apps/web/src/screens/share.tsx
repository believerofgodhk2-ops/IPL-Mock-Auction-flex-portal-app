import { useEffect, useState, useSyncExternalStore } from 'react'
import { CARRIER, type Share } from '../lib/share.ts'
import type { LocalSession, Snap } from '../lib/session.ts'
import { Btn, Dialog, useSession, useUi } from '../ui/ui.tsx'

export { Opener }
const people = (n: number, more?: boolean) => (n === 1 && !more ? '1 person watching' : `${n.toLocaleString('en-IN')}${more ? '+' : ''} people watching`)
/** The room code and the viewer link, side by side. Both modes use it, so they always look and work the same. */
function Invite({ code, url }: { code: string; url: string }) {
  const ui = useUi(), [hand, setHand] = useState('')
  const copy = async (what: string, name: string) => { try { await navigator.clipboard.writeText(what); ui.toast(`${name} copied.`, 'good') } catch { setHand(name.toLowerCase()) } }
  const share = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches ? () => void navigator.share({ title: 'IPL 2027 Mock Auction', text: `Watch the auction live. Room code: ${code}`, url }).catch(() => {}) : null
  return <><div className="invite"><div className="codebox"><h3 id="room-code">Room code</h3><output aria-labelledby="room-code">{code || '······'}</output><Btn disabled={!code} onClick={() => void copy(code, 'Room code')}>Copy code</Btn></div>
    <div className="linkpart"><h3>Viewer link</h3><div className="linkbox"><input readOnly value={url || 'Creating link'} aria-label="Viewer link" onFocus={e => e.target.select()} /><Btn kind="gold" disabled={!url} onClick={() => void copy(url, 'Viewer link')}>Copy viewer link</Btn>{share && <Btn disabled={!url} onClick={share}>Share</Btn>}</div></div></div>{hand && <p className="muted">Select the {hand} and copy it yourself.</p>}<p className="muted">To use the code, open the portal, choose Spectate and type it in. The link opens the auction directly.</p></>
}
const WARN = 'Replace the room code and viewer link? Everyone watching with the old ones is disconnected, and an auctioneer needs their new link too.'
const ROOM_WARN = 'Replace the viewer link? Everyone watching with the old one is disconnected. The room code stays the same, so anyone who has it can still watch.'
const WHAT = 'Anyone with this code or link can watch and listen, before the auction starts or while it is live. No name, seat or approval is needed, and there is no limit on how many can watch. They cannot bid or change anything.'

/** Multiplayer: the host creates the link by opening this, and from then on everyone taking part can share it. */
/** Whether this is a multiplayer room. Someone following a single-player auction has room details too, but no seats to manage. */
export const inRoom = (snap: Snap) => !!snap.room && snap.room.mode !== 'single'
function RoomShare() {
  const { s, snap } = useSession(), ui = useUi(), host = snap.me.host && !snap.me.auctioneer, open = !!snap.room?.open, [url, setUrl] = useState(''), [err, setErr] = useState('')
  useEffect(() => { if (snap.conn !== 'online' || (!host && !open)) return; let on = true; void s.ask({ t: 'viewer' }).then(r => { if (!on) return; if (r.ok) { setUrl(r.url ?? ''); setErr('') } else setErr(r.error) }); return () => { on = false } }, [s, snap.conn, host, open])
  const renew = async () => { if (!(await ui.confirm(ROOM_WARN, 'Replace link'))) return; const r = await s.ask({ t: 'viewer', renew: true }); if (r.ok) { setUrl(r.url ?? ''); ui.toast('New viewer link ready.', 'good') } else ui.toast(r.error, 'bad') }
  if (!host && !open) return <p>The host has not opened this auction to viewers yet. When they do, the room code and link appear here for you to share too.</p>
  return <div className="stack viewlink"><p>{WHAT}</p><Invite code={snap.room!.code} url={url} />{err && <p className="bad" role="alert">{err}</p>}<p role="status"><b>{people(snap.room?.viewers ?? 0, snap.room?.more)}.</b></p>{host ? <><p className="muted">Everyone taking part can share these too.{snap.room?.mode === 'open' && ' This is an open lobby, so the code also lets people join and take a free franchise. Send the link to people who should only watch.'}</p><Btn onClick={() => void renew()}>Replace link</Btn></> : null}</div>
}
/** Single player: the auction runs in this browser, and opening this starts sharing it. */
/** Starts sharing a single-player auction, which both viewers and the auctioneer need. */
function Opener({ share, label, open }: { share: Share; label: string; open: (pass?: string) => void }) {
  const [pass, setPass] = useState('')
  return <>{share.error && <p className="bad" role="alert">{share.error}</p>}{share.needPass && <label>Host passcode<input type="password" value={pass} autoComplete="off" onChange={e => setPass(e.target.value)} /></label>}<Btn kind="gold" busy={share.state === 'starting'} onClick={() => open(pass || undefined)}>{label}</Btn></>
}
function SingleShare({ share, preview }: { share: Share; preview?: () => void }) {
  useSyncExternalStore(share.subscribe, () => share.version)
  const ui = useUi(), on = share.state === 'live' || share.state === 'lost'
  useEffect(() => { if (CARRIER && share.state === 'off' && !share.needPass) void share.start() }, [])
  return <div className="stack viewlink">
    {CARRIER === null ? <p className="note">Room codes and viewer links need the portal running on its server, or opened inside Claude. This file has neither, so only the preview works here.</p> : <p>{CARRIER === 'claude' ? 'Anyone you give access to can watch and listen with this code or link, before the auction starts or while it is live. They cannot bid or change anything.' : WHAT}</p>}
    {CARRIER && !on && <><Opener share={share} label="Create room code and link" open={p => void share.start(p)} /></>}
    {on && <><Invite code={share.code} url={share.url} /><p role="status"><b>{share.state === 'lost' ? 'Connection lost. Reconnecting your viewers.' : `Live. ${people(share.viewers, share.more)}.`}</b></p>
      <p className="muted">{CARRIER === 'claude' ? 'Viewers must be signed in to Claude and able to open this portal. Give them access from the Share menu first. Keep this page open while they watch.' : 'Keep this page open while they watch. If you close it, they wait for you to come back.'}</p>
      <div className="row"><Btn onClick={async () => { if (await ui.confirm(WARN, 'Replace link')) void share.renew() }}>Replace link</Btn><Btn kind="danger" onClick={async () => { if (await ui.confirm('Stop sharing? Everyone watching is disconnected, and so is the auctioneer.', 'Stop sharing')) share.stop() }}>Stop sharing</Btn></div></>}
    {preview && <><h3>See what viewers see</h3><p className="muted">Shows the spectator view on this screen, which also suits a projector or TV. Your own team does not bid while it is open.</p><Btn onClick={preview}>Open spectator view</Btn></>}</div>
}
/** The one place to invite an audience. Everyone taking part has it; spectators do not. */
export function ViewAuction({ preview }: { preview?: () => void }) {
  const { s, snap } = useSession(), [open, setOpen] = useState(false), share = s.kind === 'local' ? (s as LocalSession).share : null
  if (!share && !inRoom(snap)) return null // the auctioneer of a single-player auction
  return <><Btn className="viewbtn" onClick={() => setOpen(true)}>View Auction</Btn>{open && <Dialog title="View Auction" onClose={() => setOpen(false)}>{share ? <SingleShare share={share} preview={preview && (() => { setOpen(false); preview() })} /> : snap.room && <RoomShare />}</Dialog>}</>
}
