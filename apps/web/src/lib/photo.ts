import type { PlayerInfo } from '@auction/engine'
import { detector, portrait, type Crop } from './face.ts'
import { EMBED, packed, PACKED, SERVER } from './platform.ts'

/**
 * The organiser's own picture of every player in the official list (scripts/photos), one sheet of squares for each set. Players on these
 * sheets never get a picture from anywhere else. Others, from an uploaded list, are looked up while the app runs. Any failure returns null
 * and the card shows initials.
 */
declare const __PHOTOS__: { side: number; gap: number; sheets: Record<string, [count: number, version: string]>; who: Record<string, [set: string, place: number]> }

export interface Photo { src: string; crop: Crop | null; w: number; h: number; credit?: { text: string; url: string } }
/** The player box is a square. */
export const RATIO = 1
const API = 'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&maxage=86400&smaxage=86400&', FILES = 'https://upload.wikimedia.org/'
const PEOPLE: Record<string, string> = { India: 'Indian', Australia: 'Australian', England: 'English', 'New Zealand': 'New Zealand', 'South Africa': 'South African', 'Sri Lanka': 'Sri Lankan', Afghanistan: 'Afghan', Bangladesh: 'Bangladeshi', 'West Indies': 'West Indian', Zimbabwe: 'Zimbabwean', Ireland: 'Irish', USA: 'American' }

/** The year a player of this age was born, with a year either side because ages are rounded and dated. */
const births = (p: PlayerInfo) => p.age ? [2024, 2025, 2026, 2027].map(y => y - p.age!) : []
export function titles(p: PlayerInfo): string[] {
  const n = p.name.replace(/[|#<>[\]{}]/g, ' ').replace(/\s+/g, ' ').trim(), dotted = n.replace(/\b([A-Z])(?= )/g, '$1.'), who = PEOPLE[p.country]
  return [...new Set([n, dotted, `${n} (cricketer)`, ...(who ? [`${n} (${who} cricketer)`] : []), ...births(p).map(y => `${n} (cricketer, born ${y})`)])]
}
interface Page { title: string; description?: string; pageimage?: string; thumbnail?: { source: string }; categories?: { title: string }[] }
/** The page must be about a cricketer of the right age (or, with no age given, the right country), so a namesake's face is never shown. */
export function match(pages: Page[], p: PlayerInfo): Page | undefined {
  return pages.find(g => {
    const cats = g.categories?.map(c => c.title) ?? [], born = cats.map(c => /^Category:(\d{4}) births$/.exec(c)?.[1]).find(Boolean), who = PEOPLE[p.country]
    if (!g.pageimage || !g.thumbnail?.source.startsWith(FILES) || !/\bcricketer\b/i.test(g.description ?? '')) return false
    return p.age ? !!born && births(p).includes(Number(born)) : !!who && g.description!.includes(who)
  })
}
export const slug = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const get = async (u: string) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(String(r.status)); return r }
const image = (src: string, cors: boolean) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(), t = setTimeout(() => { i.src = ''; bad(new Error('slow')) }, 10_000); if (cors) i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => { clearTimeout(t); ok(i) }; i.onerror = () => { clearTimeout(t); bad(new Error('image')) }; i.src = src })

let own: Promise<string | null> | undefined, find: Promise<ReturnType<typeof detector>> | undefined
/** An organiser's own headshot source, set with PHOTO_URL on the server. */
const template = () => own ??= EMBED ? Promise.resolve(null) : get(SERVER + '/api/config').then(r => r.json()).then(j => typeof j.photoUrl === 'string' ? j.photoUrl : null).catch(() => null)
const faces = () => find ??= Promise.resolve(packed('faces.bin') ?? get('/faces.bin').then(r => r.arrayBuffer())).then(detector).catch(e => { find = undefined; throw e })

async function wikipedia(p: PlayerInfo): Promise<Photo | null> {
  const q = await (await get(API + 'redirects=1&prop=pageimages|description|categories&clshow=!hidden&cllimit=max&piprop=name|thumbnail&pithumbsize=960&pilimit=50&pilicense=free&titles=' + encodeURIComponent(titles(p).join('|')))).json(), g = match(q.query?.pages ?? [], p)
  if (!g) return null
  const [info, img, detect] = await Promise.all([get(API + 'prop=imageinfo&iiprop=url|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&titles=' + encodeURIComponent('File:' + g.pageimage)).then(r => r.json()), image(g.thumbnail!.source, true), faces()])
  const m = info.query?.pages?.[0]?.imageinfo?.[0], by = new DOMParser().parseFromString(m?.extmetadata?.Artist?.value ?? '', 'text/html').body.textContent?.replace(/\s+/g, ' ').trim(), lic = m?.extmetadata?.LicenseShortName?.value
  if (!lic || !/^https:\/\/(commons\.wikimedia|en\.wikipedia)\.org\//.test(m.descriptionurl)) return null // free licences ask for a credit, so no credit means no photo
  const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, 640 / Math.max(w, h)), cw = Math.round(w * k), ch = Math.round(h * k), c = Object.assign(document.createElement('canvas'), { width: cw, height: ch }), x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0, cw, ch)
  const d = x.getImageData(0, 0, cw, ch).data, grey = new Uint8Array(cw * ch); for (let i = 0; i < grey.length; i++) grey[i] = (2 * d[4 * i]! + 7 * d[4 * i + 1]! + d[4 * i + 2]!) / 10
  const crop = portrait(detect(grey, cw, ch).map(f => ({ x: f.x / k, y: f.y / k, size: f.size / k, score: f.score })), w, h, RATIO)
  return crop && { src: g.thumbnail!.source, crop, w, h, credit: { text: `Photo: ${by || 'Wikimedia Commons'}, ${lic}, cropped`, url: m.descriptionurl } }
}
const sheets = new URL(EMBED ? 'photos/' : '/photos/', document.baseURI).href, unpacked = new Map<string, string>()
/** Where a set's sheet is. The standalone file carries them inside itself. */
function sheet(set: string): string {
  let u = unpacked.get(set); if (u) return u
  const raw = packed(set + '.webp'); u = raw ? URL.createObjectURL(new Blob([raw], { type: 'image/webp' })) : `${sheets}${set}.webp?v=${__PHOTOS__.sheets[set]![1]}`
  unpacked.set(set, u); return u
}
async function given([set, place]: [string, number]): Promise<Photo> {
  const src = sheet(set), i = await image(src, false), { side, gap } = __PHOTOS__
  return { src, crop: { x: place * (side + gap), y: 0, w: side, h: side }, w: i.naturalWidth, h: i.naturalHeight }
}
async function look(p: PlayerInfo): Promise<Photo | null> {
  const mine = __PHOTOS__.who[slug(p.name)]; if (mine) return given(mine)
  if (EMBED && !PACKED) return null // the preview page may not load anything from other sites
  const t = await template()
  if (t) try { const src = t.replaceAll('{slug}', slug(p.name)).replaceAll('{name}', encodeURIComponent(p.name)), i = await image(src, false); return { src, crop: null, w: i.naturalWidth, h: i.naturalHeight } } catch { /* not there: try Wikipedia */ }
  return wikipedia(p)
}
const seen = new Map<string, Promise<Photo | null>>()
/** One lookup per player per visit. A dropped connection is not remembered, so the next showing tries again. */
export function photoOf(p: PlayerInfo): Promise<Photo | null> {
  const k = [p.name, p.country, p.age].join('|'); let r = seen.get(k)
  if (!r) { r = look(p).catch(() => { seen.delete(k); return null }); seen.set(k, r) }
  return r
}
