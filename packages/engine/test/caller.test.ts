import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Caller, type Say } from '../src/caller.ts'
import { plan, spokenMoney, type Clips } from '../src/commentary.ts'
import { applyPatch, Auction, diff, makeView, type Intent, type View } from '../src/index.ts'
import { as, cfg, host, pool } from './helpers.ts'
const clips = (JSON.parse(readFileSync(new URL('../../../apps/web/public/commentary/index.json', import.meta.url), 'utf8')) as { clips: Clips }).clips

/** Runs an auction and its auctioneer on a pretend clock, and follows it from the other end of a connection. */
const run = (o = {}, speaks = true) => {
  const a = Auction.create(pool, cfg({ seed: 9, ...o }), {}, () => 0); let now = 0; const c = new Caller(a, clips, () => now); c.listening = () => speaks
  let view = makeView(a), far: View = structuredClone(view); const said: Say[] = [], heard: Say[] = [], phases: { at: number; phase: string; lot: number }[] = []
  c.see(view, now)
  const look = () => {
    const next = makeView(a); c.see(next, now); next.say = structuredClone(a.s.say ?? [])
    const p = diff(view, next); if (p) { const n = far.say.at(-1)?.n ?? 0; far = applyPatch(far, JSON.parse(JSON.stringify(p))); heard.push(...far.say.filter(x => x.n > n)) }
    const n = said.at(-1)?.n ?? 0; said.push(...next.say.filter(x => x.n > n)); view = next
    if (phases.at(-1)?.phase !== a.s.phase || phases.at(-1)?.lot !== a.s.lotNo) phases.push({ at: now, phase: a.s.phase, lot: a.s.lotNo })
  }
  const go = (ms: number) => { for (let t = 0; t < ms; t += 50) { now += 50; a.advance(50 * a.s.config.speed); c.tick(now); look() } }
  const H = (i: object) => { const r = a.act(host, { nav: a.s.nav, ...i } as Intent); look(); return r }
  return { a, c, go, H, look, said, heard, phases, get now() { return now } }
}
describe('the auctioneer', () => {
  it('sends the same lines, word for word and clip for clip, to whoever follows the auction', () => {
    const r = run(); r.H({ t: 'start' }); r.go(240_000)
    expect(r.said.length).toBeGreaterThan(40); expect(r.heard).toEqual(r.said); expect(r.said.map(x => x.n)).toEqual(r.said.map((_, i) => i + 1))
    for (const x of r.said) { expect(x.text).toBe(x.parts.map(p => p.text).join(' ')); expect(x.ms).toBe(plan(x.parts, x, x.speed, clips).ms) }
  })
  for (const speed of [1, 4] as const) it(`never brings up the next player before the hammer call has finished, at ${speed}x`, () => {
    const r = run({ speed }); r.H({ t: 'start' }); r.go(speed === 1 ? 1_000_000 : 400_000); const calls = r.said.filter(x => x.kind === 'result'); let checked = 0, long = 0
    for (const x of calls) { const next = r.phases.find(p => p.phase === 'open' && p.at > x.at); if (!next) continue; checked++; expect(next.at).toBeGreaterThanOrEqual(x.at + x.ms); if (speed === 1) { expect(next.at - x.at).toBeGreaterThanOrEqual(6700); expect(next.at - x.at - x.ms).toBeLessThan(6800); if (x.ms > 5600) long++ } }
    expect(checked).toBeGreaterThanOrEqual(8); if (speed === 1) expect(long).toBeGreaterThan(0)
    // and nothing cuts a hammer call off
    for (const [i, x] of r.said.entries()) if (x.kind === 'result' && r.said[i + 1]) expect(r.said[i + 1]!.at).toBeGreaterThanOrEqual(x.at + x.ms)
  })
  it('does not slow fast playback when the voice is off', () => { const r = run({ speed: 4 }, false); r.H({ t: 'start' }); r.go(120_000); for (const x of r.said.filter(y => y.kind === 'result')) { const n = r.phases.find(p => p.phase === 'open' && p.at > x.at); if (n) expect(n.at - x.at).toBeLessThan(2000) } })
  it('lines never overlap unless the newer one says it cuts in, and the price said is the price', () => {
    const r = run(); r.H({ t: 'start' }); r.go(400_000); for (const [i, x] of r.said.entries()) { const n = r.said[i + 1]; if (n && !n.cut) expect(n.at).toBeGreaterThanOrEqual(x.at + x.ms - 50) }
    const bids = r.a.s.results.flatMap(x => x.bids), prices = new Set(bids.map(b => spokenMoney(b.price))); for (const x of r.said) if (x.kind === 'result' && /SOLD/.test(x.text)) expect([...prices].some(p => x.text.includes(p + '!'))).toBe(true)
  })
  it('a host who moves on at once is not kept waiting, and the line for the next player cuts in', () => {
    const r = run(); r.H({ t: 'start' }); r.go(8000); r.a.act(as('MI'), { t: 'bid', lot: r.a.s.lot!.no, price: r.a.nextPrice() }); r.look(); if (r.a.s.lot!.leader) r.H({ t: 'hammer' }); r.go(1000); r.H({ t: 'nextPlayer' }); expect(r.said.at(-1)).toMatchObject({ kind: 'intro', cut: true })
  })
  it('says an interrupted line again after a reload', () => {
    const r = run(); r.H({ t: 'start' }); r.go(1000); const x = r.said.at(-1)!, b = new Auction(pool, structuredClone(r.a.s)), c = new Caller(b, clips, () => 99); c.see(makeView(b), 0); c.resume(r.now, 0); expect(b.s.say!.at(-1)).toMatchObject({ kind: x.kind, text: x.text, n: x.n + 1 })
  })
})
