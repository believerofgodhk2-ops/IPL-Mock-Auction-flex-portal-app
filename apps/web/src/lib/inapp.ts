import { useEffect, useState } from 'react'
import { api, EMBED, mobileApp, native, SERVER } from './platform.ts'

/** The Android app's own name, the same as applicationId in build.gradle. */
const ID = 'com.mockauction.app'
/** An address that hands the page to the installed Android app. Without the app, the browser goes to the install page. */
export const appLink = (url: URL) => `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=${ID};S.browser_fallback_url=${encodeURIComponent(url.origin + '/install')};end`
/** Android's browser, showing the website and not an installed copy of it. Only there can a page be handed to the app. */
export const canHand = () => !EMBED && !native && isSecureContext && /Android/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

interface Offer { web: { stamp: string; at: number } | null; app: { current: boolean; build: { stamp: string; at: number } | null } | null }
/** Inside the Android app: the page to update from, once the website offers a newer app than this one. */
export function useNewerApp() {
  const [at, setAt] = useState('')
  useEffect(() => {
    if (!mobileApp || !/Android/.test(navigator.userAgent)) return
    void Promise.all([fetch('/build.json').then(r => r.json() as Promise<{ at: number; stamp: string }>), api<Offer>('/api/app')]).then(([own, { app }]) => { if (app?.current && app.build && app.build.stamp !== own.stamp && app.build.at > own.at) setAt(SERVER + '/install') }).catch(() => {}) // offline: it asks again next time
  }, [])
  return at
}
