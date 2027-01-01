import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'

/** What a build says about itself. Vite writes it as build.json: `stamp` changes with the portal's code, `at` is when it was built. */
export interface Build { stamp: string; at: number }
const parse = (s: string): Build | null => { try { const b = JSON.parse(s) as Build; return typeof b.stamp === 'string' && Number.isFinite(b.at) ? { stamp: b.stamp, at: b.at } : null } catch { return null } }

/** One file out of a zip, which is what an Android app is. Reads only the list at the end and the file itself. */
export function fromZip(path: string, name: string): Buffer | null {
  const f = openSync(path, 'r')
  try {
    const size = fstatSync(f).size, at = (pos: number, n: number) => { const b = Buffer.alloc(n); return b.subarray(0, readSync(f, b, 0, n, pos)) }
    const tail = at(Math.max(0, size - 66_000), Math.min(size, 66_000)), end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (end < 0) return null
    const list = at(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12))
    for (let i = 0; i + 46 <= list.length && list.readUInt32LE(i) === 0x02014b50;) {
      const len = list.readUInt16LE(i + 28), next = i + 46 + len + list.readUInt16LE(i + 30) + list.readUInt16LE(i + 32)
      if (list.toString('utf8', i + 46, i + 46 + len) === name) {
        const pos = list.readUInt32LE(i + 42), head = at(pos, 30), data = at(pos + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), list.readUInt32LE(i + 20))
        return list.readUInt16LE(i + 10) ? inflateRawSync(data) : data
      }
      i = next
    }
    return null
  } catch { return null } finally { closeSync(f) }
}
export interface AppFile { size: number; /** The same portal as this website, so it is safe to offer. */ current: boolean; build: Build | null }
/** The Android app this website offers, and whether it is the same portal as the website. An older one is never offered. */
export function appFile(web: string | null): { web: Build | null; app: AppFile | null } {
  const own = web && join(web, 'build.json'), apk = web && join(web, 'download', 'IPL-2027-Mock-Auction.apk'), mine = own && existsSync(own) ? parse(readFileSync(own, 'utf8')) : null
  if (!apk || !existsSync(apk)) return { web: mine, app: null }
  const inside = fromZip(apk, 'assets/public/build.json'), build = inside && parse(inside.toString('utf8'))
  return { web: mine, app: { size: statSync(apk).size, current: !!build && build.stamp === mine?.stamp, build } }
}
