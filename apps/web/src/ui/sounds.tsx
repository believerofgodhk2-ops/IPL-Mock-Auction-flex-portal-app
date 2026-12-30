import { useEffect, useState, useSyncExternalStore } from 'react'
import { music } from '../lib/music.ts'
import { taps } from '../lib/taps.ts'

/** Music and button sounds, each with its own switch at the top of every page before an auction. In the auction the button-sound switch is in the menu. */
export function Sounds() {
  const m = useSyncExternalStore(music.subscribe, () => music.on), t = useSyncExternalStore(taps.subscribe, () => taps.on), away = useSyncExternalStore(music.subscribe, () => music.hushed)
  const [down, setDown] = useState(false)
  useEffect(() => { let y = scrollY; const f = () => { if (scrollY < 40) setDown(false); else if (Math.abs(scrollY - y) > 6) setDown(scrollY > y); y = scrollY }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  if (away) return null
  return <div className={down ? 'sounds down' : 'sounds'} role="group" aria-label="Sound">
    <button type="button" aria-pressed={m} aria-label="Music" title={m ? 'Music on' : 'Music off'} onClick={() => music.set(!m)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2.4V15" /><circle cx="6.4" cy="18" r="2.7" /><circle cx="17.4" cy="15.2" r="2.7" />{!m && <path className="cut" d="M3 3l18 18" />}</svg></button>
    <button type="button" aria-pressed={t} aria-label="Button sounds" title={t ? 'Button sounds on' : 'Button sounds off'} onClick={() => taps.set(!t)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 12.5V5.6a1.7 1.7 0 0 1 3.4 0v5.6l4.6 1a2 2 0 0 1 1.6 2.3l-.8 4A3 3 0 0 1 15.9 21h-3a4 4 0 0 1-3.2-1.6L6 14.7a1.6 1.6 0 0 1 2.5-2z" /><path d="M6.3 7.5a5.5 5.5 0 0 1 10.8 0M3.5 6a8.7 8.7 0 0 1 2-3M20 6a8.7 8.7 0 0 0-2-3" />{!t && <path className="cut" d="M3 3l18 18" />}</svg></button>
  </div>
}
export function TapsItem() { const t = useSyncExternalStore(taps.subscribe, () => taps.on); return <li><button type="button" aria-pressed={t} onClick={() => taps.set(!t)}>{t ? 'Button sounds on' : 'Button sounds off'}</button></li> }
export const useQuietRoom = () => useSyncExternalStore(music.subscribe, () => music.hushed)
