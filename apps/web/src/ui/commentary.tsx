import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { shuffle } from '@auction/engine/commentary'
import { voice } from '../lib/voice.ts'
import { pref } from '../lib/platform.ts'
import { LocalSession } from '../lib/session.ts'
import { Btn, useSession } from './ui.tsx'

shuffle(Date.now() % 1_000_000) // a different run of phrases each visit, for auctions run on this device
LocalSession.voice = { on: () => voice.on && voice.state === 'ready', busy: () => voice.hammering }
export const useVoice = () => { useSyncExternalStore(voice.subscribe, () => `${voice.on}${voice.state}${voice.volume}${voice.speaking?.text ?? ''}`); return voice }
/** The words and the voice switch on and off separately. Both start on, and both affect this device only. */
export const captions = { on: pref.get('subtitles') !== '0', fs: new Set<() => void>(), set(v: boolean) { this.on = v; pref.set('subtitles', v ? null : '0'); for (const f of this.fs) f() } }
const subs = (f: () => void) => { captions.fs.add(f); return () => { captions.fs.delete(f) } }
export const useCaptions = () => useSyncExternalStore(subs, () => captions.on)
export function CommentaryToggle() {
  const v = useVoice(), text = useCaptions()
  useEffect(() => { if (v.on) void v.load() }, [v, v.on])
  return <><Btn aria-pressed={v.on} onClick={() => v.set(!v.on)}>{v.on ? 'Commentary voice on' : 'Commentary voice off'}</Btn><Btn aria-pressed={text} onClick={() => captions.set(!text)}>{text ? 'Subtitles on' : 'Subtitles off'}</Btn></>
}
/** Plays and shows each line the auctioneer sends. The words are the same for everyone; the switches affect this device only. */
export function Commentary({ quiet }: { /** Sound only: the results page shows the closing message itself. */ quiet?: boolean }) {
  const { s, snap } = useSession(), v = useVoice(), text = useCaptions(), view = snap.view, seen = useRef(-1), timers = useRef(new Set<number>()), phase = useRef(view.core.phase), [line, setLine] = useState(''); phase.current = view.core.phase
  useEffect(() => {
    const first = seen.current < 0, last = seen.current, list = view.say; seen.current = Math.max(last, list.at(-1)?.n ?? 0)
    if (first) { // joining in the middle: pick up the line in progress
      const x = list.at(-1), gone = x ? s.now() - x.at : 0
      if (x && gone < x.ms - 400 && !view.core.paused) { setLine(x.text); v.hear({ ...x, cut: true }, Math.max(0, gone)) }
      return
    }
    for (const x of list) if (x.n > last) {
      const play = () => { setLine(x.text); v.hear(x) }
      if (!s.lag) { play(); continue }
      // Cached viewers get lines in batches, so each is played at its own moment, a fixed time behind the auction.
      const wait = x.at + s.lag - s.now(); if (wait < -1500) continue
      const t = window.setTimeout(() => { timers.current.delete(t); play() }, Math.max(0, wait)); timers.current.add(t)
    }
  }, [view.say])
  useEffect(() => { if (view.core.intro && view.lot) v.warm(view.lot.price, view.lot.set) }, [view.core.intro, view.lot?.no, v.state])
  useEffect(() => { if (view.core.paused) v.pause() }, [view.core.paused])
  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); if (quiet || phase.current !== 'ended') voice.stop() }, [])
  const note = !v.on ? '' : view.config.speed > 4 ? (text ? 'Text only at 15x.' : '') : { loading: 'Loading the voice.', tap: 'Click or tap anywhere to hear the commentary.', failed: 'The recorded voice could not be loaded. Check your connection, then turn commentary off and on.', ready: '' }[v.state]
  if (quiet || (!text && !note)) return null
  return <div className="caption" aria-label="Commentary" role="region">{text && <p>{(v.on && v.speaking?.text) || line || 'Subtitles are on.'}</p>}{note && <small>{note}</small>}</div>
}
/** Volume for the voice, shown to spectators. */
export function VoiceVolume() { const v = useVoice(); return <label className="vol"><span>Voice volume</span><input type="range" min="0" max="1" step="0.05" value={v.volume} disabled={!v.on} onChange={e => v.level(Number(e.target.value))} /></label> }
