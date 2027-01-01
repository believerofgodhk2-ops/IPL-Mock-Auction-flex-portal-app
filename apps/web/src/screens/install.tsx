import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/platform.ts'
import { Btn, useUi } from '../ui/ui.tsx'

/** Chrome, Edge and Samsung Internet hand this over when the site can be installed with one press. */
export type InstallEvent = Event & { prompt(): Promise<void> }
/** True when the site is already running as an installed app. */
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

const APK = '/download/IPL-2027-Mock-Auction.apk'
type Device = 'android' | 'ios' | 'computer'
const NAMES: Record<Device, string> = { android: 'Android', ios: 'iPhone and iPad', computer: 'Computer' }
const guess = (): Device => { const u = navigator.userAgent; return /Android/.test(u) ? 'android' : /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'ios' : 'computer' } // an iPad says it is a Mac
const Steps = ({ children }: { children: ReactNode }) => <ol className="steps">{children}</ol>

export function Install({ prompt, go }: { prompt: InstallEvent | null; go: (p: string) => void }) {
  const [dev, setDev] = useState<Device>(guess), [apk, setApk] = useState(0), [late, setLate] = useState(false), [tag, setTag] = useState(''), ui = useUi()
  // The app file is offered only when it is the same portal as this website. An older one would bring back an old look and logo.
  useEffect(() => { void api<{ app: { size: number; current: boolean; build: { stamp: string } | null } | null }>('/api/app').then(({ app }) => { if (app?.current) { setTag(app.build!.stamp); setApk(app.size) } else setLate(!!app) }).catch(() => {}) }, []) // offline, or a server without the file
  const web = prompt && <Btn kind="gold" onClick={() => void prompt.prompt()}>Install from this browser</Btn>
  const copy = () => void navigator.clipboard.writeText(location.origin + '/install').then(() => ui.toast('Link copied.', 'good'), () => ui.toast('Copying is blocked here. The address is ' + location.origin + '/install', 'bad'))
  return <main id="main" className="install"><h1>Install the app</h1>
    <p className="lead">Play from your home screen, full screen, with single player working offline. It is free, and it also runs in any up-to-date browser without installing.</p>
    <div className="tabs" role="group" aria-label="Your device">{(Object.keys(NAMES) as Device[]).map(d => <button key={d} aria-pressed={dev === d} onClick={() => setDev(d)}>{NAMES[d]}</button>)}</div>

    {dev === 'android' && <section aria-label="Android">
      {apk > 0 && <article><h2>Android app</h2><p>For Android 7 or newer. Any phone or tablet.</p>
        <a className="btn gold" href={`${APK}?v=${tag}`} download>Download the Android app{apk > 1 && ` (${Math.round(apk / 1e6)} MB)`}</a>
        <Steps><li>Press the button above. If the browser warns about the file type, choose <b>Download anyway</b>.</li><li>Open the finished download from the notification, or from <b>Files</b>, then <b>Downloads</b>.</li><li>The first time, Android asks for permission. Press <b>Settings</b>, turn on <b>Allow from this source</b>, then go back.</li><li>Press <b>Install</b>, then <b>Open</b>.</li></Steps>
        <p className="fine">This app comes from this website and not from the Play Store, which is why Android asks. To update later, download it again and install it over the old one. Your saved auctions stay.</p></article>}
      <article><h2>{apk > 0 ? 'Or install from the browser' : 'Install from the browser'}</h2><p>{late ? 'This is the newest version, with the new logo. It updates by itself. The separate Android app file is being renewed, and appears here when it is ready.' : 'Smaller, and it updates by itself.'}</p>{web}
        <Steps><li>Open this page in <b>Chrome</b>.</li><li>Press the menu (three dots), then <b>Add to Home screen</b> or <b>Install app</b>.</li><li>Confirm with <b>Install</b>.</li></Steps></article></section>}

    {dev === 'ios' && <section aria-label="iPhone and iPad"><article><h2>Add to your Home Screen</h2><p>Best on iOS 16.4 or newer. It opens full screen with its own icon, like any other app.</p>
      <Steps><li>Open this page in <b>Safari</b>.</li><li>Press the <b>Share</b> button, a square with an arrow pointing up. If you cannot see it, press the <b>More</b> button (three dots) first.</li><li>Scroll down and press <b>Add to Home Screen</b>. It may be under <b>View More</b> or <b>More</b>.</li><li>If you see <b>Open as Web App</b>, leave it on. Press <b>Add</b>.</li></Steps>
      <p className="fine">The app is not in the App Store. Open it once while online, so it is ready to play offline.</p></article></section>}

    {dev === 'computer' && <section aria-label="Computer"><article><h2>Windows, Mac, Linux or Chromebook</h2>{web}
      <Steps><li>In <b>Chrome</b> or <b>Edge</b>, press the install icon at the right of the address bar, or open the menu and look for <b>Install</b>.</li><li>In <b>Safari</b> on a Mac, choose <b>File</b>, then <b>Add to Dock</b>.</li><li>In <b>Firefox</b>, play in the browser. A bookmark works well.</li></Steps></article>
      <article><h2>Send it to your phone</h2><p>Open this address on the phone.</p><p className="breakable"><b>{location.origin}/install</b></p><Btn onClick={copy}>Copy link</Btn></article></section>}

    <section aria-label="Help"><h2>If something goes wrong</h2>
      <details className="data"><summary><b>The page takes a minute to open</b></summary><p>The free server goes to sleep when nobody is using it. The first visit wakes it, which can take about a minute. An installed app opens at once, and only live rooms wait for the server.</p></details>
      <details className="data"><summary><b>Android says the app was not installed</b></summary><p>Check that the phone has at least 100 MB free and runs Android 7 or newer, then download the file again. If you see a message about an unverified developer, use <b>Install from the browser</b> instead.</p></details>
      <details className="data"><summary><b>The app asks me to update Android System WebView</b></summary><p>Open the Play Store, search for <b>Android System WebView</b> and <b>Chrome</b>, and press <b>Update</b> on both.</p></details>
      <details className="data"><summary><b>There is no sound</b></summary><p>Turn up the media volume. On an iPhone, also check the silent switch. In an auction, check that <b>Commentary voice on</b> is showing.</p></details>
      <details className="data"><summary><b>I see an old version</b></summary><p>Close every window of the app and open it again. When a new version is ready, a bar appears at the top with <b>Update now</b>.</p><p>If the app still has the old logo, download it again from this page and install it over the old one. If Android refuses, remove the old app first. Removing it also deletes the auctions saved in it, so export any you want to keep.</p></details></section>
    <p><Btn onClick={() => go('/')}>Go to the auction</Btn></p></main>
}
