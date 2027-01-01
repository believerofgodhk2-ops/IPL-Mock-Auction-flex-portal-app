import { useCallback, useEffect, useRef, useState } from 'react'
import { kept, REFRESHED } from './keep.ts'
import { EMBED } from './platform.ts'
import { IN_CLAUDE } from './share.ts'

/**
 * The page someone is on, and the way back. Every page they open is a step in the browser's own history, so the browser's Back, a phone's
 * Back button or gesture, and the Back buttons on the pages all do the same thing: one page back, with the choices made there still in place.
 * The single-file and Claude versions have one address for everything, so there the page is remembered in the step itself.
 */
interface Step { i: number; path: string; /** The home page with the way out placed behind it. */ out?: true }
/** Asked before someone leaves a running auction. Null when they may simply go. Otherwise it settles to true when they should go home. */
export type Guard = (by: 'home' | 'back') => Promise<boolean> | null

const step = () => { const s = history.state as Step | null; return s && typeof s.i === 'number' && typeof s.path === 'string' ? s : null }
const bare = (path: string) => path.replace(/\?.*token=.*/, '')
const write = (how: 'pushState' | 'replaceState', s: Step, url: string) => { try { history[how](s, '', EMBED ? undefined : url) } catch { /* a frame that may not keep steps: the buttons on the pages still work */ } }
/** Changes the address without adding a step, to keep a private link out of history and screenshots. */
export const hideAddress = (path: string) => write('replaceState', { i: step()?.i ?? 0, path }, path)
/** Inside Claude only a plain #name reaches the page, so a viewer link there ends in #watch-code. */
const address = () => { const w = IN_CLAUDE && location.hash.match(/^#watch-([a-z2-9]{6})$/), k = IN_CLAUDE && location.hash.match(/^#desk-([a-z2-9]{6})-([a-z0-9]{20,40})$/); return k ? `/desk/${k[1]}/${k[2]}` : w ? '/live/' + w[1] : EMBED ? (REFRESHED && kept.get('path')) || '/' : location.pathname + location.search }
/** What sits behind a page that was opened directly, from a link or a bookmark. */
const above = (path: string) => (path === '/play' ? '/new/single' : '/')

/** The Android app's own window. Its Back button calls `appBack` below, and `quit` closes the app. */
declare global { interface Window { AppShell?: { quit(): void }; appBack?: () => void } }
/** Opened from the home screen of a phone or computer, without a browser around it. */
const INSTALLED = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
/**
 * In the installed web app, Back on the home page would close it at once. A step placed behind the home page catches that, so it can ask first.
 * Browsers skip steps that were added before the person touched the page, so it is placed on a tap.
 */
const layExit = () => { const s = step(); if (!INSTALLED || window.AppShell || !s || s.i > 0 || s.out) return; if (s.i === 0) write('replaceState', { i: -1, path: '/' }, '/'); write('pushState', { i: 0, path: '/', out: true }, '/') }

let first: string | undefined
/** Runs once as the page loads. A page opened directly gets the pages it hangs from placed behind it, so Back leads home and not out. */
function arrive() {
  if (first !== undefined) return first
  const path = first = address(), at = bare(path); if (!REFRESHED || kept.get('path') !== at) { kept.go(at); kept.set('live', null) }
  if (step()) return path
  const trail = path === '/' || self !== top ? [] : path === '/play' ? ['/', '/new/single'] : ['/']
  trail.forEach((p, i) => write(i ? 'pushState' : 'replaceState', { i, path: p }, p)); write(trail.length ? 'pushState' : 'replaceState', { i: trail.length, path: at }, path)
  kept.set('root', trail.length || path === '/' ? '1' : null)
  return path
}

/** `quit` asks whether to close the app and settles to the answer. `stuck` is called when only one more press of Back can close it. */
export function useRoute(quit: () => Promise<boolean>, stuck: () => void) {
  const [r, setR] = useState(() => ({ path: arrive(), state: undefined as unknown })), at = useRef(Math.max(0, step()?.i ?? 0)), asking = useRef(false), now = useRef(r.path), guard = useRef<Guard | null>(null), skip = useRef(false), moves = useRef(0)
  const show = useCallback((path: string, state?: unknown) => { now.current = path; setR({ path, state }) }, [])
  const go = useCallback((path: string, state?: unknown) => {
    if (path === now.current && path === '/') return scrollTo(0, 0)
    // Home is the first step, so going there steps back to it. Back on the home page then leaves the portal, or asks to, and never returns to an old auction.
    if (path === '/' && at.current > 0 && kept.get('root') && step()?.i === at.current) {
      kept.leave(at.current); const by = at.current; at.current = 0; skip.current = true; history.go(-by); setTimeout(() => { skip.current = false; if ((step()?.i ?? 0) > 0 && now.current === '/') write('replaceState', { i: 0, path: '/' }, '/') }, 800); kept.go('/'); show('/', state); return scrollTo(0, 0)
    }
    const same = path.split('?')[0] === now.current.split('?')[0]; if (!same) kept.leave(at.current++) // the same page again, such as another auction, takes its place
    write(same ? 'replaceState' : 'pushState', { i: at.current, path: bare(path) }, path); kept.go(bare(path)); show(path, state); scrollTo(0, 0)
  }, [])
  useEffect(() => {
    const f = () => {
      moves.current++
      const s = step(), i = s?.i ?? 0, by = i - at.current; if (skip.current) { skip.current = false; return }
      if (i < 0) { // the way out, behind the home page
        const stay = () => { skip.current = true; setTimeout(() => { skip.current = false }, 800); history.go(1) }
        if (now.current !== '/') { at.current = 0; kept.go('/'); show('/'); write('pushState', { i: 0, path: '/', out: true }, '/'); return }
        if (asking.current) return stay()
        asking.current = true; void quit().then(yes => { asking.current = false; if (!yes) return stay(); window.close(); setTimeout(stuck, 400) }); return
      }
      const ask = by ? guard.current?.('back') : null
      if (ask) { skip.current = true; setTimeout(() => { skip.current = false }, 800); history.go(-by); void ask.then(yes => { if (yes) go('/') }); return }
      const path = s?.path ?? address(); kept.leave(at.current); at.current = i; kept.go(path); const y = kept.back(i); show(path); setTimeout(() => scrollTo({ top: y, behavior: 'instant' }), 60)
    }
    const lay = () => { if (!asking.current) layExit() } // answering the question is not a new step
    addEventListener('popstate', f); for (const e of ['pointerup', 'keydown']) addEventListener(e, lay)
    // The Android app: an open window closes first, then one page back, and on the home page it asks before closing.
    window.appBack = () => {
      const open = [...document.querySelectorAll('dialog[open]')].at(-1), list = document.querySelector('.menub[aria-expanded=true]')
      if (open) open.dispatchEvent(new Event('cancel', { cancelable: true })); else if (list) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      else if (at.current > 0) history.back(); else if (now.current !== '/') go('/')
      else if (!asking.current) { asking.current = true; void quit().then(yes => { asking.current = false; if (yes) window.AppShell?.quit() }) }
    }
    if (IN_CLAUDE) addEventListener('hashchange', f); return () => { delete window.appBack; for (const e of ['pointerup', 'keydown']) removeEventListener(e, lay); removeEventListener('popstate', f); removeEventListener('hashchange', f) }
  }, [])
  const back = useCallback(() => {
    const up = above(now.current.split('?')[0]!), was = moves.current; if (at.current < 1 || step()?.i !== at.current) return go(up)
    history.back(); setTimeout(() => { if (moves.current === was) go(up) }, 700) // only if the browser did not move
  }, [])
  return { ...r, go, back, guard }
}
