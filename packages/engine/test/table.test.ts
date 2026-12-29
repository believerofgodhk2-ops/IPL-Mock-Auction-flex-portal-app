import { describe, expect, it } from 'vitest'
import { Auction, makeView, TEAM_IDS, type TeamId } from '../src/index.ts'
import { openPlans, planFor } from '../src/ai.ts'
import { closing } from '../src/commentary.ts'
import { closingAt } from '../src/rules.ts'
import { spendCap, stance } from '../src/table.ts'
import { bid, cfg, data, host, pool, quiet } from './helpers.ts'
const start = (seed: number, o = {}) => { const a = Auction.create(pool, cfg({ seed, ...o }), {}, () => 0); a.act(host, { t: 'start' }); return a }
const over = (a: Auction) => a.s.phase === 'prep' || a.s.phase === 'ended'
const mid = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1]!

describe('franchise tables', () => {
  it('never spends money its other places need, last-second bids included, and never breaks squad limits', () => {
    for (const seed of [1, 2, 3, 4]) { const a = start(seed); let seen = 0, bids = 0, lot = 0, caps: Record<string, number> = {}
      while (!over(a)) { const l = a.s.lot, n = l?.bids.length ?? 0, now0 = l?.no ?? 0; if (now0 !== lot) { lot = now0; caps = Object.fromEntries(TEAM_IDS.map(t => [t, spendCap(a.s, a.scout, t)])) } a.advance(500); const now = a.s.lot
        if (now && l && now.no === l.no && now.bids.length > n) { const b = now.bids.at(-1)!; expect(b.price).toBeLessThanOrEqual(caps[b.team]!); bids++ }
        if (a.s.results.length > seen) { seen = a.s.results.length; for (const t of TEAM_IDS) { const x = a.s.teams[t]; expect(x.purse).toBeGreaterThanOrEqual(0); expect(x.slots).toBeGreaterThanOrEqual(0); expect(x.overseas).toBeGreaterThanOrEqual(0) } } }
      expect(bids).toBeGreaterThan(300) }
  }, 120_000)
  it('turns from attack to careful as the purse goes, and then pays less for the same player', () => {
    const a = start(5), p = data.players.find(x => x.name === 'Matheesha Pathirana')!, t = a.s.teams.DC; a.s.teams.DC.purse = 6000; expect(stance(a.s, a.scout, 'DC')).toBe('attack'); const rich = planFor(a.s, a.scout, 'DC', p).max
    t.purse = 900; expect(stance(a.s, a.scout, 'DC')).toBe('careful'); const poor = planFor(a.s, a.scout, 'DC', p).max; expect(poor).toBeLessThan(rich / 2); expect(poor).toBeLessThanOrEqual(spendCap(a.s, a.scout, 'DC'))
    t.purse = p.base + 10; t.slots = 6; expect(planFor(a.s, a.scout, 'DC', p)).toMatchObject({ max: 0, reason: 'Must keep money for its other places' })
  })
  it('uses the retained squad: an established first choice makes a signing cover', () => {
    const reasons = new Set<string>(); for (const seed of [1, 2, 3]) { const a = start(seed); for (const p of data.players) for (const t of TEAM_IDS) reasons.add(planFor(a.s, a.scout, t, p).reason) }
    expect([...reasons].some(r => /^Cover for /.test(r))).toBe(true); expect([...reasons].some(r => /^No first-choice .* in the retained squad$/.test(r))).toBe(true)
  })
  it('never prints a limit, and a bluff looks like any other bid', () => { const a = start(2); while (!over(a)) a.advance(1000); const text = a.s.log.map(l => l.text).join('\n'); expect(text).not.toMatch(/ceiling|its limit|bluff|rivals pay/i); expect(text).toMatch(/steps back at/) })
  it('settles into duels, takes longer near its limits, and each team has its own tempo', () => {
    let pairs = 0, duel = 0; const reply = Object.fromEntries(TEAM_IDS.map(t => [t, []])) as unknown as Record<TeamId, number[]>
    for (const seed of [1, 2, 3, 4, 5, 6]) { const a = start(seed); while (!over(a)) a.advance(500); for (const { bids: b } of a.s.results) for (let i = 1; i < b.length; i++) { if (i > 1) { pairs++; if (b[i]!.team === b[i - 2]!.team) { duel++; reply[b[i]!.team].push(b[i]!.at - b[i - 1]!.at) } } } }
    expect(duel / pairs).toBeGreaterThan(0.75); expect(mid(reply.CSK)).toBeGreaterThan(mid(reply.SRH) * 1.2)
    const all = Object.values(reply).flat(); expect(Math.min(...all)).toBeGreaterThanOrEqual(1600); expect(new Set(all.map(x => Math.round(x / 500))).size).toBeGreaterThan(20)
  }, 60_000)
  for (const seconds of [30, 20, 15, 10, 5] as const) it(`stops to talk on big calls and always answers before "going once", at ${seconds}s`, () => {
    let talks = 0, star = 0, went = 0, quit = 0
    for (const seed of [1, 2, 3]) { const a = start(seed, { seconds }); let who: TeamId | null = null, bids = 0
      while (!over(a)) { a.advance(50); const l = a.s.lot, t = a.thinking()
        if (l && t) { expect(t).not.toBe(l.leader); expect(l.passed).not.toContain(t); if (seconds > 5) expect(l.remaining).toBeGreaterThanOrEqual(closingAt(l.total)[0]) }
        if (l && who && (t !== who || l.bids.length !== bids)) { if (l.leader === who) went++; else if (l.passed.includes(who)) quit++ }
        if (t && (t !== who || l!.bids.length !== bids)) { talks++; if ((a.scout.pct[l!.pid] ?? 0) > 0.94 || l!.price > 400) star++ }
        who = t; bids = l?.bids.length ?? 0 } }
    expect(talks).toBeGreaterThan(30); expect(star / talks).toBeGreaterThan(0.5); expect(went).toBeGreaterThan(quit); expect(quit).toBeGreaterThan(0)
  }, 60_000)
  it('everyone sees who is thinking, nobody sees the limit, and the auctioneer turns to that team', () => {
    const a = quiet(); bid(a, 'MI'); bid(a, 'GT'); a.s.teams.MI.controller = 'ai'; a.s.plans.MI = { ...openPlans(a.s, a.scout, a.info(a.s.lot!.pid)).MI!, max: 900, out: false, bids: 1, huddle: true, nextAt: a.s.clock + 9000 }
    const v = makeView(a); expect(v.lot!.thinking).toBe('MI'); expect(JSON.stringify(v)).not.toMatch(/"max"|"huddle"|"lurk"/)
    const cast = { info: a.scout.info }; const asked = Array.from({ length: 24 }, () => closing(v, 'any', cast)!.text); for (const x of asked) expect(x).toContain('Mumbai'); expect(asked.join()).toMatch(/Mumbai is thinking/); expect(asked.join()).toContain('Coming back, Mumbai?'); expect(closing(v, 'hold', cast)!.text).toMatch(/Titans.*(Coming back|What do you say), Mumbai\?/)
    a.act(host, { t: 'pause' }); a.advance(20_000); expect(a.thinking()).toBe('MI'); a.act(host, { t: 'resume' }); a.advance(10_000); expect(a.thinking()).toBeNull()
  })
})
