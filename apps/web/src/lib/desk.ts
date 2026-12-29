/** The auctioneer's part of the live room inside Claude, where there is no server to check who is asking. */
const enc = new TextEncoder(), hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
/** Unguessable, and safe in a link. The host's browser makes it. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(26)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
/** Eight characters to say aloud or type, in place of the link. It has no letters or digits that look alike. */
export const newPin = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')
export const spacedPin = (p: string) => p.slice(0, 4) + ' ' + p.slice(4)
/**
 * Inside Claude there is no server to look a code up. The host leaves the link's contents, locked with the code, in a room whose name
 * also comes from the code. Working both out is slow on purpose, so trying codes one after another gets nowhere.
 */
async function fromPin(pin: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']), b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('ipl-2027-auctioneer'), iterations: 300_000 }, k, 384)
  return { room: 'code-' + hex(b.slice(0, 16)), lock: await crypto.subtle.importKey('raw', b.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) }
}
const b64 = (b: ArrayBuffer | Uint8Array<ArrayBuffer>) => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
export async function lockUp(pin: string, code: string, key: string) { const { room, lock } = await fromPin(pin), iv = crypto.getRandomValues(new Uint8Array(12)); return { room, box: { iv: b64(iv), d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, enc.encode(code + ' ' + key))) } } }
export async function opener(pin: string) {
  const { room, lock } = await fromPin(pin)
  return { room, open: async (x: unknown) => { try { const o = x as { iv: string; d: string }, m = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(o.iv) }, lock, un64(o.d))).match(/^([a-z2-9]{6}) ([a-z0-9]{20,40})$/); return m && { code: m[1]!, key: m[2]! } } catch { return null } } }
}
/** Tells the auctioneer whether their link is still the current one, without giving the key away to viewers. */
export const tagOf = async (key: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode('tag|' + key))).slice(0, 16)
/** What an auctioneer shows the room. Everyone there can see it, so it is signed with the key and the key itself is never sent. */
export interface Card { id: string; at: number; name: string; /** Counts requests, so none is ever carried out twice. */ n: number; /** Counts repeats of one request, sent when no answer came. */ r: number; /** The request, as JSON. Empty when there is none. */ m: string; mac: string }
const words = (code: string, c: Omit<Card, 'mac'>) => enc.encode(JSON.stringify([code, c.id, c.at, c.name, c.n, c.r, c.m]))
const macKey = (key: string) => crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
export async function sign(key: string, code: string, c: Omit<Card, 'mac'>): Promise<Card> { return { ...c, mac: hex(await crypto.subtle.sign('HMAC', await macKey(key), words(code, c))) } }
export async function genuine(key: string, code: string, x: unknown): Promise<Card | null> {
  const c = x as Card
  if (!c || typeof c.id !== 'string' || c.id.length > 40 || !Number.isInteger(c.at) || typeof c.name !== 'string' || c.name.length > 24 || !Number.isInteger(c.n) || !Number.isInteger(c.r) || typeof c.m !== 'string' || typeof c.mac !== 'string' || !/^[0-9a-f]{64}$/.test(c.mac)) return null
  const mac = Uint8Array.from(c.mac.match(/../g)!, h => parseInt(h, 16)); return (await crypto.subtle.verify('HMAC', await macKey(key), mac, words(code, c))) ? c : null
}
