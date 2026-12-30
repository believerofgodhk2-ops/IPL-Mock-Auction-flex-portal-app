import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { startServer } from '../src/app.ts'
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
