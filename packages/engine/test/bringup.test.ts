import { describe, expect, it } from 'vitest'
import { Auction, makeView, type Intent } from '../src/index.ts'
import { as, bid, data, host, quiet } from './helpers.ts'
const H = (a: Auction, i: object) => a.act(host, { nav: a.s.nav, ...i } as Intent), err = (o: unknown) => (o as { error?: string }).error ?? ''
const next = (a: Auction) => { a.advance(a.s.lot!.intro ?? 0); H(a, { t: 'unsold' }); while (a.s.phase === 'result') a.advance(100); return a.s.lot! }
const of = (c: string) => data.players.filter(p => p.set === c).map(p => p.id)

describe('bringing a player or a set forward', () => {
  it('auctions the player next without touching the open lot, then carries on with the current set', () => {
    const a = quiet(), home = of('BA1'), guest = of('FA3')[0]!; bid(a, 'MI'); const was = structuredClone(a.s.lot)
    expect(H(a, { t: 'bringUp', pid: guest }).ok).toBe(true); expect(a.s.lot).toEqual(was); expect(makeView(a).core.up).toEqual([{ pid: guest }])
    H(a, { t: 'hammer' }); while (a.s.phase === 'result') a.advance(100)
    expect(a.s.lot!.pid).toBe(guest); expect(a.s.lot!.mark).toBeUndefined(); expect(makeView(a).core.up).toBeUndefined()
    const l = next(a); expect(l.pid).toBe(home[1]); expect(l.mark?.first).toBeUndefined()
    const rest = of(data.sets[1]!)[0]!; while (a.s.lot!.set === 'BA1') next(a); expect(a.s.lot!.pid).toBe(rest); expect(a.s.lot!.mark).toEqual({ first: true })
  })
  it('auctions a whole set in the middle of another, announces it, and returns to where it was', () => {
    const a = quiet(), home = of('BA1'), all = of('SP1'); next(a); H(a, { t: 'bringUp', set: 'SP1' }); const seen: string[] = [], marks: unknown[] = []
    for (let l = next(a); l.set === 'SP1'; l = next(a)) { seen.push(l.pid); marks.push(l.mark) }
    expect(seen).toEqual(all); expect(marks[0]).toMatchObject({ first: true }); expect(marks.at(-1)).toMatchObject({ last: true }); expect(a.s.lot!.pid).toBe(home[2]); expect(a.s.lot!.mark?.first).toBeUndefined()
    while (a.s.phase === 'open') { next(a); if (a.s.phase !== 'open') break; expect(a.s.lot!.set).not.toBe('SP1') } // and it does not come round a second time
    expect(a.s.lotNo).toBe(data.players.length); expect(new Set(a.s.results.map(r => r.pid)).size).toBe(data.players.length)
  })
  it('lets a player or another set cut into a set that was brought forward, then finishes each in turn', () => {
    const a = quiet(); H(a, { t: 'bringUp', set: 'SP1' }); expect(next(a).set).toBe('SP1'); const guest = of('WK1')[0]!
    H(a, { t: 'bringUp', pid: guest }); H(a, { t: 'bringUp', set: 'AL1' }); expect(next(a).pid).toBe(guest); expect(next(a).set).toBe('AL1'); const order: string[] = []; for (let i = 0; i < 40; i++) { const c = next(a).set; if (order.at(-1) !== c) order.push(c) } expect(order.slice(0, 3)).toEqual(['AL1', 'SP1', 'BA1'])
  })
  it('works with Next player, Next set, Go and taking an entry back', () => {
    const a = quiet(), g = of('FA3')[0]!; H(a, { t: 'bringUp', pid: g }); H(a, { t: 'nextPlayer', confirm: true }); expect(a.s.lot!.pid).toBe(g)
    H(a, { t: 'bringUp', set: 'SP1' }); next(a); expect(a.s.lot!.set).toBe('SP1'); H(a, { t: 'nextSet', confirm: true }); expect(a.s.lot!.set).toBe('BA1'); expect(a.s.sets[a.s.setIdx]).toBe('BA1')
    H(a, { t: 'bringUp', set: 'SP1' }); expect(H(a, { t: 'takeBack', set: 'SP1' }).ok).toBe(true); expect(a.s.up).toBeUndefined(); expect(next(a).set).toBe('BA1')
    H(a, { t: 'bringUp', set: 'WK1' }); H(a, { t: 'selectSet', set: 'AL1', confirm: true }); expect(a.s.up).toBeUndefined(); expect(a.s.lot!.set).toBe('AL1'); expect(next(a).set).toBe('AL1')
  })
  it('refuses what cannot be brought up, and anyone but the host', () => {
    const a = quiet(), sold = a.s.lot!.pid; expect(err(H(a, { t: 'bringUp', pid: sold }))).toMatch(/already on the block/); next(a)
    expect(err(H(a, { t: 'bringUp', pid: sold }))).toMatch(/not available/); expect(err(H(a, { t: 'bringUp', set: 'BA1' }))).toMatch(/current set/); expect(err(H(a, { t: 'bringUp', pid: 'nobody' }))).toMatch(/Unknown/); expect(err(H(a, { t: 'bringUp' }))).toMatch(/Choose/)
    H(a, { t: 'bringUp', set: 'AL1' }); expect(err(H(a, { t: 'bringUp', set: 'AL1' }))).toMatch(/already up next/); expect(err(a.act(as('MI'), { t: 'bringUp', set: 'SP1' }))).toMatch(/Only the host/)
    H(a, { t: 'reset', scope: 'auction', confirm: true }); expect(a.s.up).toBeUndefined()
  })
})
