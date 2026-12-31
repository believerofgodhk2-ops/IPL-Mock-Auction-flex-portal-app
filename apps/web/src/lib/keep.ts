import { useCallback, useState } from 'react'

/**
 * What a refresh must bring back. It lives in this tab only, so a new tab always starts at the beginning.
 * Small choices on a page (an open tab, a filter, half-filled setup) are kept until the person moves to another page.
 */
const K = 'auction:', store = () => { try { return sessionStorage } catch { return null } }
export const kept = {
  get(k: string) { try { return store()?.getItem(K + k) ?? null } catch { return null } },
  /** False when it did not fit or storage is blocked. */
  set(k: string, v: string | null) { try { const s = store(); if (!s) return false; if (v === null) s.removeItem(K + k); else s.setItem(K + k, v); return true } catch { return false } },
  json<T>(k: string): T | undefined { try { return JSON.parse(this.get(k) ?? '') as T } catch { return undefined } },
  /** Puts away a page's choices and scroll position as somebody moves on from it, for when they come back. */
  leave(i: number) { try { const s = store(); if (s) this.set('b:' + i, JSON.stringify({ y: Math.round(scrollY), k: Object.fromEntries(Object.keys(s).filter(k => k.startsWith(K + 'k:')).map(k => [k, s.getItem(k)])) })) } catch { /* blocked */ } },
  /** Brings them back and returns the scroll position. */
  back(i: number) { const b = this.json<{ y: number; k: Record<string, string> }>('b:' + i); try { for (const [k, v] of Object.entries(b?.k ?? {})) store()?.setItem(k, v) } catch { /* full */ } return b?.y ?? 0 },
  /** Moves to another page: its address is remembered and the last page's choices are dropped. */
  go(path: string) { settled = true; try { const s = store(); if (s) for (const k of Object.keys(s)) if (k.startsWith(K + 'k:')) s.removeItem(k) } catch { /* blocked */ } this.set('path', path) },
}
/**
 * This load is a refresh of a page that was already open in this tab, and not a link or address opened afresh. Inside a frame a refresh
 * of the outer page looks like a fresh visit, so there the stored page is enough.
 */
const fresh = () => self === top && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate'
export const REFRESHED = kept.get('path') !== null && !fresh()
let settled = !REFRESHED
/** Pages open at the top, except after a refresh, which goes back to where the person was. */
export const toTop = () => { if (settled) scrollTo(0, 0) }
export function restoreScroll() {
  const y = Number(kept.get('y') ?? 0), t0 = performance.now(); if (settled) return
  const stop = () => { settled = true; for (const e of ['wheel', 'touchstart', 'keydown']) removeEventListener(e, stop) }
  for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, stop, { passive: true })
  const step = () => { if (settled) return; if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: 'instant' }); if (performance.now() - t0 > 1500) return stop(); setTimeout(step, 60) }; step()
}
addEventListener('pagehide', () => { kept.set('y', String(Math.round(scrollY))); kept.set('left', String(Date.now())) })

/** useState that survives a refresh. */
export function useKept<T>(key: string, first: T | (() => T)): [T, (v: T | ((was: T) => T)) => void] {
  const [v, setV] = useState<T>(() => { const x = kept.json<{ v: T }>('k:' + key); return x ? x.v : typeof first === 'function' ? (first as () => T)() : first })
  const set = useCallback((n: T | ((was: T) => T)) => setV(was => { const x = typeof n === 'function' ? (n as (w: T) => T)(was) : n; kept.set('k:' + key, JSON.stringify({ v: x })); return x }), [key])
  return [v, set]
}
