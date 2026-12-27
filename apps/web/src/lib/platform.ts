export const EMBED = import.meta.env.MODE === 'single'
/** Files carried inside the page as data addresses. Only the standalone HTML file has them (scripts/standalone.mjs). */
/** Bytes packed into the standalone file. Unpacked here and not fetched: app previews block pages from fetching data: addresses. */
export function packed(name: string): ArrayBuffer | null { const d = PACKED?.[name]; if (!d) return null; const s = atob(d.slice(d.indexOf(',') + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer }
export const PACKED = (globalThis as { __PACKED?: Record<string, string> }).__PACKED
const cap = typeof window !== 'undefined' ? (window as unknown as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor : undefined
/** True inside the Android and iOS apps. */
export const mobileApp = !!cap?.isNativePlatform?.()
/** True in any packaged app, the desktop one included. */
export const native = mobileApp || (typeof window !== 'undefined' && location.protocol === 'app:')
/** Web builds talk to their own origin. Native builds need VITE_SERVER_URL at build time. */
export const SERVER = (import.meta.env.VITE_SERVER_URL as string | undefined)?.replace(/\/+$/, '') ?? ''
/** Where the Claude version of the portal lives, for its viewer links. */
export const ARTIFACT = (import.meta.env.VITE_ARTIFACT_URL as string | undefined) ?? ''
export const MULTIPLAYER = !EMBED && (!native || !!SERVER)
export const wsUrl = () => (SERVER || location.origin).replace(/^http/, 'ws') + '/ws'

const send = (path: string, body?: object) => fetch(SERVER + path, body ? { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) } : undefined)
/** A free server sleeps when nobody uses it, and can refuse the first calls while it starts. Waits up to about 40 seconds for it to answer. */
async function awake() {
  for (const wait of [1, 2, 4, 8, 12, 12]) {
    if (navigator.onLine === false) return false
    await new Promise(r => setTimeout(r, wait * 1000))
    if (await send('/api/health').then(r => r.ok, () => false)) return true
  }
  return false
}
export async function api<T>(path: string, body?: object): Promise<T> {
  let r: Response
  try { r = await send(path, body).catch(async e => { if (await awake()) return send(path, body); throw e }) } catch { throw new Error('The auction server could not be reached. Check your connection and try again.') }
  const j = await r.json().catch(() => ({ error: 'The auction server is not available here.' }))
  if (!r.ok) throw new Error(j.error ?? 'That did not work. Try again.')
  return j as T
}

/** IndexedDB key-value store for saved auctions; falls back to memory when storage is blocked. */
const mem = new Map<string, unknown>()
const db = () => new Promise<IDBDatabase>((ok, bad) => { const r = indexedDB.open('mock-auction', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error) })
export async function load<T>(k: string): Promise<T | undefined> {
  try { const d = await db(); return await new Promise((ok, bad) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result as T); r.onerror = () => bad(r.error) }) } catch { return mem.get(k) as T | undefined }
}
export async function save(k: string, v: unknown) {
  mem.set(k, v)
  try { const d = await db(); await new Promise<void>((ok, bad) => { const t = d.transaction('kv', 'readwrite'); if (v === undefined) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => bad(t.error) }) } catch { /* memory copy still works for this visit */ }
}
export const pref = { get(k: string) { try { return localStorage.getItem(k) } catch { return null } }, set(k: string, v: string | null) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* storage blocked */ } } }

export async function saveFile(name: string, data: Blob): Promise<void> {
  if (mobileApp) return (await import('./mobile.ts')).shareFile(name, data) // a phone app has no downloads bar, so offer Save, Drive, WhatsApp and so on
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
