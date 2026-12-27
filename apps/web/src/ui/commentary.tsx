import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { closing, commentate, cues, Pace, shuffle, type Cast, type Line } from '@auction/engine/commentary'
import type { View } from '@auction/engine'
import { voice } from '../lib/voice.ts'
import { pref } from '../lib/platform.ts'
import { Btn, useSession } from './ui.tsx'

shuffle(Date.now() % 1_000_000) // a different run of phrases each visit
const useVoice = () => { useSyncExternalStore(voice.subscribe, () => `${voice.on}${voice.state}${voice.volume}${voice.speaking?.text ?? ''}`); return voice }
/** The words and the voice switch on and off separately. Both start on, and both affect this device only. */
export const captions = { on: pref.get('subtitles') !== '0', fs: new Set<() => void>(), set(v: boolean) { this.on = v; pref.set('subtitles', v ? null : '0'); for (const f of this.fs) f() } }
const subs = (f: () => void) => { captions.fs.add(f); return () => { captions.fs.delete(f) } }
export const useCaptions = () => useSyncExternalStore(subs, () => captions.on)
export function CommentaryToggle() {
  const v = useVoice(), text = useCaptions()
  useEffect(() => { if (v.on) void v.load() }, [v, v.on])
  return <><Btn aria-pressed={v.on} onClick={() => v.set(!v.on)}>{v.on ? 'Commentary voice on' : 'Commentary voice off'}</Btn><Btn aria-pressed={text} onClick={() => captions.set(!text)}>{text ? 'Subtitles on' : 'Subtitles off'}</Btn></>
}
/** Follows the auction, speaks each line and shows it as a caption. Affects this device only. */
export function Commentary() {
  const { s, snap } = useSession(), v = useVoice(), text = useCaptions(), follow = v.on || text, view = snap.view, prev = useRef<View | null>(null), live = useRef(view), cards = useRef<Cast>({ info: snap.info }), pace = useRef(new Pace()), [line, setLine] = useState<Line | null>(null); live.current = view
  const cast = useMemo<Cast>(() => ({ info: snap.info }), [snap.info])
  cards.current = cast; const tell = (l: Line[]) => { if (!l.length) return; setLine(l.at(-1)!); voice.say(l, live.current.config.speed) }
  useEffect(() => { if (!follow) { prev.current = null; setLine(null); return } const was = prev.current; prev.current = view; if (was === view) return; const l = view.lot, now = performance.now(); if (l && l.bidCount > (was?.lot?.no === l.no ? was.lot.bidCount : 0)) pace.current.hit(l.no, now); if (view.core.intro && l) voice.warm(l.price, l.set); tell(commentate(was, view, cast, pace.current.heat(now))) }, [view, follow])
  useEffect(() => {
    if (!follow) return
    let was = 0
    const t = setInterval(() => {
      const now = s.remaining(), { lot, config } = live.current, due = lot && config.speed <= 4 && now > 0 && now < was ? cues(lot.total, config.speed).findLast(([ms]) => was > ms && now <= ms) : undefined
      was = now; if (due) { const l = closing(live.current, due[1], cards.current); if (l) tell([l]) }
    }, 50)
    return () => clearInterval(t)
  }, [s, follow])
  useEffect(() => { if (view.core.paused) voice.stop() }, [view.core.paused])
  useEffect(() => () => { if (live.current.core.phase !== 'ended') voice.stop() }, [])
  const note = !v.on ? '' : view.config.speed > 4 ? (text ? 'Text only at 15x.' : '') : { loading: 'Loading the voice.', tap: 'Click or tap anywhere to hear the commentary.', failed: 'The recorded voice could not be loaded. Check your connection, then turn commentary off and on.', ready: '' }[v.state]
  if (!text && !note) return null
  return <div className="caption" aria-label="Commentary" role="region">{text && <p>{(v.on && v.speaking?.text) || line?.text || 'Subtitles are on.'}</p>}{note && <small>{note}</small>}</div>
}
/** Volume for the voice, shown to spectators. */
export function VoiceVolume() { const v = useVoice(); return <label className="vol"><span>Voice volume</span><input type="range" min="0" max="1" step="0.05" value={v.volume} disabled={!v.on} onChange={e => v.level(Number(e.target.value))} /></label> }
