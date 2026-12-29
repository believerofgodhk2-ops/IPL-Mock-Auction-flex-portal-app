import { useEffect, useState, useSyncExternalStore } from 'react'
import { kept } from '../lib/keep.ts'
import type { LocalSession } from '../lib/session.ts'
import { spacedPin } from '../lib/desk.ts'
import { CARRIER, type Share } from '../lib/share.ts'
import { Btn, Dialog, useSession, useUi } from '../ui/ui.tsx'
import { Opener } from './share.tsx'

const WHAT = 'The auctioneer runs the auction for you from their own phone or computer. They get your auction controls, such as next player, next set, sold, unsold, pause and finish. They cannot take a franchise or bid. You keep every control, and only you can switch theirs on or off. The commentary voice carries on as usual.'
/** Set by the setup page when the host wants somebody else to be the auctioneer, so their link is offered straight away. */
export const ASK = 'askdesk'
const NONE = () => () => {}
/** The host's side of the auctioneer, the same for both modes. Null for everyone else. */
function useDesk() {
  const { s, snap } = useSession(), ui = useUi(), share: Share | null = s.kind === 'local' && snap.me.host ? (s as LocalSession).share : null
  useSyncExternalStore(share?.subscribe ?? NONE, () => share?.version ?? 0)
  if (!snap.me.host || snap.me.auctioneer) return null
  const desk = share ? share.desk : snap.room?.desk, ask = async (x: 'link' | 'renew' | 'on' | 'off') => { const r = await s.ask({ t: 'desk', do: x }); if (!r.ok) ui.toast(r.error, 'bad'); return r }
  return { share, name: desk?.name ?? '', online: !!desk?.online, on: desk?.on ?? true, ask, set: (on: boolean) => (share ? share.controls(on) : void ask(on ? 'on' : 'off')) }
}
type Desk = NonNullable<ReturnType<typeof useDesk>>
function DeskDialog({ x }: { x: Desk }) {
  const { snap } = useSession(), ui = useUi(), { share } = x, [link, setLink] = useState(''), [hand, setHand] = useState(false), live = !share || share.state === 'live' || share.state === 'lost', url = share ? share.deskUrl : link
  useEffect(() => { let on = true; if (share) { if (CARRIER && !share.needPass) void share.openDesk() } else if (snap.conn === 'online') void x.ask('link').then(r => { if (on && r.ok) setLink(r.url ?? '') }); return () => { on = false } }, [snap.conn])
  const copy = async () => { try { await navigator.clipboard.writeText(url); ui.toast('Auctioneer link copied.', 'good') } catch { setHand(true) } }
  const copyPin = async () => { try { await navigator.clipboard.writeText(share!.desk.pin); ui.toast('Auctioneer code copied.', 'good') } catch { ui.toast('Select the code and copy it yourself.', 'bad') } }
  const renew = async () => { if (!(await ui.confirm(x.name ? `Remove ${x.name} as auctioneer? ${share ? 'Their code and link stop' : 'Their link stops'} working, and you get a new one.` : share ? 'Make a new auctioneer code and link? The old ones stop working.' : 'Make a new auctioneer link? The old one stops working.', x.name ? 'Remove' : 'New link'))) return; if (share) share.replaceDesk(); else { const r = await x.ask('renew'); if (r.ok) setLink(r.url ?? '') } ui.toast(share ? 'New auctioneer code and link ready.' : 'New auctioneer link ready.', 'good') }
  return <div className="stack viewlink"><p>{WHAT}</p>
    {CARRIER === null && share ? <p className="note">An auctioneer joins from another device, which needs the portal running on its server, or opened inside Claude. This file has neither.</p> : !live ? <Opener share={share!} label="Create auctioneer code and link" open={p => void share!.openDesk(p)} /> : <>
      {share && <div className="codebox desk-code"><h3 id="desk-code">Auctioneer code</h3><output aria-labelledby="desk-code">{spacedPin(share.desk.pin)}</output><Btn onClick={() => void copyPin()}>Copy code</Btn><p className="muted">They paste it under Single player, Join as auctioneer, on the home page. The link works there too.</p></div>}
      <div className="linkpart"><h3>Auctioneer link</h3><p className="muted">{share ? 'The code and the link do the same thing. Give them to one person only, because whoever has either can run your auction.' : 'Send this to one person only. Whoever opens it can run your auction.'}</p><div className="linkbox"><input readOnly value={url || 'Creating link'} aria-label="Auctioneer link" onFocus={e => e.target.select()} /><Btn kind="gold" disabled={!url} onClick={() => void copy()}>Copy auctioneer link</Btn></div>{hand && <p className="muted">Select the link and copy it yourself.</p>}</div>
      <p role="status"><b>{x.name ? `${x.name} is ${x.online ? 'connected' : 'disconnected'}.` : 'Nobody has joined as auctioneer yet.'}</b> Their controls are {x.on ? 'on' : 'off'}.</p>
      {!share && <p className="muted">You can also choose somebody who has already joined: pick Auctioneer beside their name in the room.</p>}
      {share && <p className="muted">{CARRIER === 'claude' ? 'They must be signed in to Claude and able to open this portal. Give them access from the Share menu first. Keep this page open while they work.' : 'Keep this page open while they work, because the auction runs here.'}</p>}
      <div className="row"><Btn kind={x.on ? 'danger' : 'gold'} onClick={() => x.set(!x.on)}>{x.on ? 'Switch controls off' : 'Switch controls on'}</Btn><Btn onClick={() => void renew()}>{x.name ? 'Remove auctioneer' : share ? 'New code and link' : 'New link'}</Btn></div></>}</div>
}
/** The host's way to bring in an auctioneer. */
export function AuctioneerButton() {
  const x = useDesk(), [open, setOpen] = useState(() => kept.get(ASK) === '1')
  useEffect(() => { kept.set(ASK, null) }, [])
  if (!x) return null
  return <><Btn onClick={() => setOpen(true)}>Auctioneer</Btn>{open && <Dialog title="Auctioneer" onClose={() => setOpen(false)}><DeskDialog x={x} /></Dialog>}</>
}
/** Always in the host's sight once somebody has joined: who they are, what they just did, and one button to stop them. */
export function DeskStrip() {
  const { snap } = useSession(), x = useDesk(), acts = snap.view.log.filter(l => l.kind === 'host' && l.text.startsWith('Auctioneer (')), last = acts.at(-1)?.text.replace(/^Auctioneer \(.*?\)\. /, '')
  if (snap.me.auctioneer) return <section className={`desk${snap.me.host ? '' : ' off'}`} aria-label="Auctioneer"><p role="status"><b>You are the auctioneer.</b> {snap.me.host ? 'You have the host controls. You cannot bid.' : 'The host has switched off your controls. You can keep watching.'}</p></section>
  if (!x?.name) return null
  return <section className={`desk${x.on ? '' : ' off'}`} aria-label="Auctioneer"><p role="status"><b>Auctioneer: {x.name}</b> <span>{x.online ? 'Connected' : 'Disconnected'}, controls {x.on ? 'on' : 'off'}.</span>{last && <small>Last action: {last}</small>}</p><Btn kind={x.on ? 'danger' : 'gold'} onClick={() => x.set(!x.on)}>{x.on ? 'Switch controls off' : 'Switch controls on'}</Btn></section>
}
