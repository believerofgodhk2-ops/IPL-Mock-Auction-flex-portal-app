import { useEffect, useRef, useState } from 'react'
import { money, type OfficialData } from '@auction/engine'
import { useKept } from '../lib/keep.ts'
import { Btn, Dialog, roleLabel } from './ui.tsx'
import { TapsItem, useQuietRoom } from './sounds.tsx'
import { EMBED, native } from '../lib/platform.ts'
import { standalone } from '../screens/install.tsx'

type Panel = 'players' | 'install' | ''
/** The menu in the top bar. Its panels open over the page, so looking something up never leaves a running auction. */
export function Menu({ d, live, joining, go, install }: { d: OfficialData | undefined; live: boolean; /** On the page a link opens, before joining. */ joining: boolean; go: (p: string) => void; install: (() => void) | null }) {
  const [open, setOpen] = useState(false), [panel, setPanel] = useKept<Panel>('panel', ''), box = useRef<HTMLElement>(null), btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    addEventListener('pointerdown', out); addEventListener('focusin', out); addEventListener('keydown', esc); return () => { removeEventListener('pointerdown', out); removeEventListener('focusin', out); removeEventListener('keydown', esc) }
  }, [open])
  const room = useQuietRoom()
  const show = (p: Panel) => { setOpen(false); setPanel(p) }, close = () => { setPanel(''); setTimeout(() => btn.current?.focus()) } // once the dialog is gone, or the focus is refused
  const home = (id?: string) => { setOpen(false); go('/'); if (id) requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())) }
  return <><nav className="menu" ref={box} aria-label="Main menu">
    <button type="button" ref={btn} className="btn menub" aria-expanded={open} aria-controls="menu-list" onClick={() => setOpen(!open)}><i aria-hidden="true" /><span>Menu</span></button>
    <ul id="menu-list" hidden={!open}>
      {joining && <li><button type="button" onClick={() => home()}>Home</button></li>}
      {!live && <li><button type="button" onClick={() => home()}>Play</button></li>}
      {!live && <li><button type="button" onClick={() => home('franchises')}>Franchises</button></li>}
      <li><button type="button" disabled={!d} onClick={() => show('players')}>Player list</button></li>
      <li><button type="button" onClick={() => show('install')}>Installation guide</button></li>
      {room && <TapsItem />}
    </ul></nav>
    {panel === 'install' && <InstallGuide onClose={close} install={install} live={live} />}{panel === 'players' && d && <PlayerList d={d} onClose={close} />}</>
}
function InstallGuide({ onClose, install, live }: { onClose: () => void; install: (() => void) | null; live: boolean }) {
  return <Dialog title="Installation guide" onClose={onClose} wide><div className="guide">
    <p>You can play in your browser without installing anything. These are the ways to keep the portal on your own device or run it for friends.</p>
    {!EMBED && !native && !standalone() && <><h3>Android app, iPhone, iPad or computer</h3><p>The install page has the Android app to download, and steps for each device.</p><a className="btn gold" href="/install" target={live ? '_blank' : undefined} rel="noopener">Install on this device</a></>}
    <h3>Play from the single file</h3>
    <ol><li>Save <b>IPL-2027-Mock-Auction.html</b> on your computer.</li><li>Double-click it. It opens in your browser, ready for single player.</li></ol>
    <h3>Add it to your phone or computer</h3>
    <p>This works when the portal is hosted at its own web address.</p>
    {install && <Btn kind="gold" onClick={install}>Install app</Btn>}
    <ul><li><b>Chrome or Edge on a computer:</b> press the install icon in the address bar.</li><li><b>Android:</b> open the portal in Chrome, open the browser menu and choose Install app.</li><li><b>iPhone or iPad:</b> in Safari, tap Share, then Add to Home Screen.</li></ul>
    <p>After the first visit, single player also works offline.</p>
    <h3>Open links in the app on Android</h3>
    <p>Once the app is installed, tapping any link to the portal opens the app, whether it leads to the home page, a room, the viewer page or the auctioneer page. Without the app, the same link opens in the browser and you can play there.</p>
    <p>The Android app file is the surest way. A copy added from the browser can open the browser first.</p>
    <p>If a link still opens in the browser, hold the app icon, tap <b>App info</b>, then <b>Open by default</b> (some phones call it Set as default), and turn on <b>Open supported links</b>.</p>
    <h3>Run it for multiplayer</h3>
    <ol><li>Install Node.js 22.13 or newer.</li><li>Unzip <b>IPL-2027-Mock-Auction.zip</b> and open a terminal in its folder.</li><li>Run these three commands, one after another:<pre>{'npm install\nnpm run build\nnpm start'}</pre></li><li>Open <b>http://localhost:8787</b>.</li></ol>
    <p>For friends to join from their own homes, it has to run on a web server. The steps are in <b>docs/DEPLOYMENT.md</b> in the ZIP.</p>
  </div></Dialog>
}
/** Set order first. Inside a set, players stay in the sequence of the IPL's document. */
function PlayerList({ d, onClose }: { d: OfficialData; onClose: () => void }) {
  const [q, setQ] = useKept('find', ''), find = q.trim().toLowerCase(), sets = d.sets.map((s, i) => ({ s, no: i + 1, list: d.players.filter(p => p.set === s && (!find || p.name.toLowerCase().includes(find) || s.toLowerCase() === find)) })).filter(x => x.list.length)
  return <Dialog title="Player list" onClose={onClose} wide><div className="plist">
    <p>{d.players.length} players in {d.sets.length} sets, in the same order as the IPL's auction list.</p>
    <label>Find a player or set<input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Mayank Agarwal or BA1" /></label>
    {sets.map(x => <section key={x.s} aria-label={`Set ${x.no}, ${x.s}`}><h3>Set {x.no}: {x.s}</h3><ol>{x.list.map(p => <li key={p.id}><b>{p.name}</b><span>{roleLabel(p)}, {p.country}</span><span>{money(p.base)}</span></li>)}</ol></section>)}
    {!sets.length && <p role="status">No player or set matches “{q.trim()}”.</p>}
  </div></Dialog>
}
