import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { startServer } from '../src/app.ts'
import { fromZip } from '../src/appfile.ts'
import { readDesk } from '../../../apps/web/src/lib/links.ts'

const key = 'abcdefghjkmnpqrstuvwxyz234', root = new URL('../../../', import.meta.url)
describe('what is pasted to join as auctioneer', () => {
  it.each(['PQG8 KJDV', 'pqg8kjdv', ' PQG8-KJDV '])('takes the code: %s', t => expect(readDesk(t, 'server')).toEqual({ pin: 'PQG8KJDV' }))
  it('takes the link, alone or inside a message', () => {
    for (const t of ['https://a.example.com/auctioneer/ABC234?token=aa.b-c_d', 'Run my auction: https://a.example.com/auctioneer/ABC234?token=aa.b-c_d.\nThanks']) expect(readDesk(t, 'server')).toEqual({ path: '/auctioneer/ABC234?token=aa.b-c_d' })
    for (const t of [`https://claude.ai/artifact/x#desk-abc234-${key}`, `Here: https://claude.ai/artifact/x#desk-abc234-${key} ok?`]) expect(readDesk(t, 'claude')).toEqual({ path: `/desk/abc234/${key}` })
  })
  it('says what is wrong with any other link', () => {
    for (const [t, c] of [['https://a.example.com/watch/ABC234?token=x', 'server'], ['https://a.example.com/room/ABC234', 'server'], ['https://example.com/', 'server'], ['https://a.example.com/auctioneer/ABC234', 'server'], [`https://claude.ai/x#desk-abc234-${key}`, 'server'], ['https://a.example.com/auctioneer/ABC234?token=x', 'claude'], ['https://claude.ai/x#watch-abc234', 'claude']] as const) expect(readDesk(t, c), t).toHaveProperty('why')
    for (const t of ['', 'ABC', 'ABCDEFGHJ']) expect(readDesk(t, 'server')).toBeNull()
  })
})
/** A small zip, the way an Android app file is packed. */
const zip = (files: Record<string, string>) => {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(3, 28)
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(text.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(h, n, Buffer.alloc(3), d); list.push(c, n); at += 33 + n.length + d.length
  }
  const l = Buffer.concat(list), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt32LE(l.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, l, e])
}
describe('the Android app on the install page', () => {
  const offer = async (apk?: Buffer) => { const web = mkdtempSync(join(tmpdir(), 'web-')); mkdirSync(join(web, 'download')); writeFileSync(join(web, 'build.json'), '{"stamp":"new","at":20}'); if (apk) writeFileSync(join(web, 'download', 'IPL-2027-Mock-Auction.apk'), apk); const s = await startServer({ port: 0, publicUrl: 'https://auction.example.com', dbPath: ':memory:', webDir: web }), r = await (await fetch(`http://localhost:${s.port}/api/app`)).json() as { app: { current: boolean; build: unknown } | null }; await s.stop(); return r }
  it('is offered only when it is the same portal as the website', async () => {
    const same = zip({ 'classes.dex': 'x'.repeat(500), 'assets/public/build.json': '{"stamp":"new","at":25}' }); expect(await offer(same)).toEqual({ web: { stamp: 'new', at: 20 }, app: { size: same.length, current: true, build: { stamp: 'new', at: 25 } } })
    expect((await offer(zip({ 'assets/public/build.json': '{"stamp":"old","at":5}' }))).app).toMatchObject({ current: false, build: { stamp: 'old' } })
    expect((await offer(zip({ 'assets/public/index.html': 'an app from before builds had a note' }))).app).toMatchObject({ current: false, build: null }); expect((await offer(Buffer.from('not an app'))).app).toMatchObject({ current: false }); expect((await offer()).app).toBeNull()
  })
  it.skipIf(!existsSync(new URL('downloads/IPL-2027-Mock-Auction.apk', root)))('can be read from a real app file', () => expect(fromZip(new URL('downloads/IPL-2027-Mock-Auction.apk', root).pathname, 'assets/public/index.html')!.toString()).toContain('</html>'))
})
describe('links that open the Android app', () => {
  let srv: Awaited<ReturnType<typeof startServer>> | null = null; afterEach(async () => { await srv?.stop(); srv = null })
  const ask = async (androidCerts?: string[]) => { srv = await startServer({ port: 0, publicUrl: 'https://auction.example.com', dbPath: ':memory:', androidCerts }); return fetch(`http://localhost:${srv.port}/.well-known/assetlinks.json`, { redirect: 'error' }) }
  it('names the app and its key', async () => { const c = Array(32).fill('ab').join(':'), r = await ask([c, 'nonsense']); expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('application/json'); expect(await r.json()).toEqual([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.mockauction.app', sha256_cert_fingerprints: [c.toUpperCase()] } }]) })
  it('says nothing without a key', async () => expect((await ask()).status).toBe(404))
  it('covers every page, the home page included, in both kinds of app', () => {
    const x = readFileSync(new URL('apps/mobile/android/app/src/main/AndroidManifest.xml', root), 'utf8'), m = JSON.parse(readFileSync(new URL('apps/web/public/manifest.webmanifest', root), 'utf8'))
    expect(x).toContain('android:host="@string/link_host"'); expect(x, 'no page of the portal is left to the browser').not.toMatch(/android:path/); expect(x).toContain('android:autoVerify="true"'); expect(m.scope).toBe('/'); expect(m.display).toBe('standalone')
  })
})
