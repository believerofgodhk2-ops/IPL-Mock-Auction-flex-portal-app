import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Caller, type Say } from '../src/caller.ts'
import type { Clips } from '../src/commentary.ts'
import { Auction, BREATH, makeView, PASSAGES, WELCOME, welcomeClip, welcomeOk, type Intent } from '../src/index.ts'
import { as, cfg, host, pool } from './helpers.ts'
const clips = (JSON.parse(readFileSync(new URL('../../../apps/web/public/commentary/index.json', import.meta.url), 'utf8')) as { clips: Clips }).clips
const run = (o = {}) => {
  const a = Auction.create(pool, cfg({ seed: 9, ...o }), {}, () => 0); let now = 0, c = new Caller(a, clips, () => now); const said: Say[] = []; c.see(makeView(a), now)
  const look = () => { c.see(makeView(a), now); const n = said.at(-1)?.n ?? 0; said.push(...(a.s.say ?? []).filter(x => x.n > n)) }
  const go = (ms: number) => { for (let t = 0; t < ms; t += 50) { now += 50; a.advance(50 * a.s.config.speed); c.tick(now); look() } }
  const H = (i: object) => { const r = a.act(host, { nav: a.s.nav, ...i } as Intent); look(); return r }
  return { a, go, H, said, get now() { return now } }
}
const welcomes = (said: Say[]) => said.filter(x => x.kind === 'welcome')
describe('the opening welcome', () => {
  it('always lasts 30 to 40 seconds, whichever passages are chosen', () => {
    const secs = WELCOME.map((v, i) => v.map((_, n) => clips[welcomeClip(i, n)]![2])), pauses = (BREATH.between * (PASSAGES - 1)) / 1000
    const low = secs.reduce((n, v) => n + Math.min(...v), pauses), high = secs.reduce((n, v) => n + Math.max(...v), pauses)
    expect(low).toBeGreaterThanOrEqual(30); expect(high).toBeLessThanOrEqual(40)
  })
  it('always welcomes everyone to the IPL 2027 Mock Auction and marks the 20th anniversary', () => {
    for (const x of WELCOME[0]!) expect(x).toContain('IPL 2027 Mock Auction')
    for (const x of WELCOME[1]!) { expect(x).toContain('20th anniversary') }
    expect(new Set(WELCOME.flat()).size).toBe(25)
  })
  for (const speed of [1, 4, 15] as const) it(`is spoken in full, in order, before the first player, at ${speed}x`, () => {
    const r = run({ speed }), picks = [4, 3, 2, 1, 0]; expect(r.H({ t: 'start', welcome: picks }).ok).toBe(true); expect(r.a.s.phase).toBe('welcome'); expect(r.a.s.lot).toBeNull()
    while (r.a.s.phase === 'welcome' && r.now < 60_000) r.go(50)
    expect(r.now).toBeGreaterThan(30_000); expect(r.now).toBeLessThan(42_000)
    const w = welcomes(r.said); expect(w.map(x => x.text)).toEqual(picks.map((n, i) => WELCOME[i]![n])); for (const [i, x] of w.entries()) if (i) expect(x.at).toBeGreaterThanOrEqual(w[i - 1]!.at + w[i - 1]!.ms)
    expect(r.a.s.phase).toBe('open'); expect(r.said[5]).toMatchObject({ kind: 'intro' }); expect(r.said[5]!.text).toContain('Mayank Agarwal'); expect(r.said[5]!.at).toBeGreaterThanOrEqual(w[4]!.at + w[4]!.ms); expect(r.a.s.welcome).toBeUndefined()
  })
  it('can be skipped by the host only, which stops the voice at once', () => {
    const r = run(); r.H({ t: 'start', welcome: [0, 0, 0, 0, 0] }); r.go(9000); expect(r.a.act(as('MI'), { t: 'skipWelcome' }).ok).toBe(false)
    expect(r.H({ t: 'skipWelcome' }).ok).toBe(true); expect(r.a.s.phase).toBe('open'); expect(r.said.at(-1)).toMatchObject({ kind: 'intro', cut: true }); r.go(60_000); expect(welcomes(r.said).length).toBe(2); expect(r.H({ t: 'skipWelcome' }).ok).toBe(false)
  })
  it('stops for a pause and takes the same passage up again', () => {
    const r = run(); r.H({ t: 'start', welcome: [0, 1, 2, 3, 4] }); r.go(10_000); expect(r.H({ t: 'pause' }).ok).toBe(true); r.go(30_000); expect(r.a.s.welcome!.part).toBe(1); expect(r.said.length).toBe(2)
    expect(r.H({ t: 'resume' }).ok).toBe(true); r.go(40_000); expect(welcomes(r.said).map(x => x.text)).toEqual([0, 1, 1, 2, 3, 4].map(i => WELCOME[i]![i])); expect(r.a.s.phase).toBe('open')
  })
  it('lets the host finish or reset the auction during it', () => {
    const r = run(); r.H({ t: 'start', welcome: [0, 0, 0, 0, 0] }); r.go(3000); expect(r.H({ t: 'quit', confirm: true }).ok).toBe(true); expect(r.a.s.phase).toBe('ended'); r.go(60_000); expect(welcomes(r.said).length).toBe(1)
    const q = run(); q.H({ t: 'start', welcome: [0, 0, 0, 0, 0] }); q.go(3000); expect(q.H({ t: 'reset', scope: 'auction', confirm: true }).ok).toBe(true); expect(q.a.s.phase).toBe('lobby'); q.go(20_000); expect(welcomes(q.said).length).toBe(1)
  })
  it('does not change the auction that follows', () => {
    const play = (welcome?: number[]) => { const r = run({ speed: 15 }); r.H({ t: 'start', ...(welcome && { welcome }) }); if (welcome) r.H({ t: 'skipWelcome' }); r.a.advance(900_000); return r.a.s.results.map(x => [x.pid, x.team, x.price]) }
    expect(play([1, 1, 1, 1, 1])).toEqual(play())
  })
  it('refuses a choice that does not exist', () => { for (const x of [undefined, [], [0, 0, 0, 0], [0, 0, 0, 0, 5], [0, 0, 0, 0, -1], [0, 0, 0, 0, 0.5], 'x']) expect(welcomeOk(x)).toBe(false) })
})
