import { expect, it } from 'vitest'
import { Auction, makeView, TEAM_IDS, type Seconds } from '../src/index.ts'
import { commentate, script } from '../src/commentary.ts'
import { closingAt } from '../src/rules.ts'
import { bid, cfg, host, pool, quiet } from './helpers.ts'

const play = (seconds: Seconds, seed: number) => { const a = Auction.create(pool, cfg({ seconds, seed }), {}); a.act(host, { t: 'start' }); for (let i = 0; i < 400_000 && a.s.phase !== 'prep' && a.s.phase !== 'ended'; i++) a.advance(500); return a }
it.each([30, 20, 15, 10, 5] as Seconds[])('about 40%% of sales see a late bid with a %i second countdown', seconds => {
  let sold = 0, late = 0, carriedOn = 0
  for (let seed = 1; seed <= 6; seed++) for (const r of play(seconds, seed).s.results) { if (r.outcome !== 'SOLD') continue; sold++; const k = r.bids.findIndex(b => b.late); if (k >= 0) { late++; if (r.bids.length > k + 1) carriedOn++ } }
  expect(late / sold).toBeGreaterThan(0.33); expect(late / sold).toBeLessThan(0.48); expect(carriedOn / late).toBeGreaterThan(0.35)
}, 120_000)
it('a late bid restarts the countdown, beats the hammer and obeys purse, squad and pass rules', () => {
  const a = Auction.create(pool, cfg({ seed: 3 }), {}); a.act(host, { t: 'start' }); let seen = 0
  for (let i = 0; i < 400_000 && seen < 15 && a.s.phase !== 'prep'; i++) {
    const l = a.s.lot, was = l && { no: l.no, left: l.remaining, n: l.bids.length, passed: [...l.passed], leader: l.leader }; a.advance(50); const now = a.s.lot
    if (!was || a.s.phase !== 'open' || now?.no !== was.no || now.bids.length === was.n) continue
    const b = now.bids.at(-1)!; expect(!!b.late).toBe(!!was.leader && was.left - 50 <= closingAt(now.total)[0]); if (!b.late) continue
    seen++; expect(was.left).toBeGreaterThan(300); expect(now.remaining).toBe(now.total); expect(was.passed).not.toContain(b.team); expect(b.team).not.toBe(was.leader); expect(b.price).toBeLessThanOrEqual(a.s.teams[b.team].purse)
  }
  expect(seen).toBe(15)
})
it("marks a person's last-second bid as late too, and never holds back without AI teams", () => {
  const a = quiet(); bid(a, 'MI'); a.advance(20_000); bid(a, 'GT'); a.advance(27_000); bid(a, 'MI'); expect(a.s.lot!.bids.map(b => !!b.late)).toEqual([false, false, true]); expect(a.s.lot!.remaining).toBe(30_000); expect(TEAM_IDS.some(t => a.s.plans[t])).toBe(false)
})
it('the auctioneer reacts to a late bid first, then names the right team and price', () => {
  const a = quiet(); bid(a, 'MI'); a.advance(26_000); const was = makeView(a); bid(a, 'GT'); const v = makeView(a), [l] = commentate(was, v, { info: Object.fromEntries(pool.players.map(p => [p.id, p])) }), clips = script(pool.players)
  expect(l!.kind).toBe('bid'); expect(l!.parts[0]!.clip).toMatch(/^late[0-3]$/); expect(clips[l!.parts[0]!.clip]).toBe(l!.parts[0]!.text); expect(l!.parts[1]!.clip).toMatch(/^ln[01]\.GT$/); expect(l!.parts[2]!.clip).toContain(`h.${v.lot!.price}|`)
})
it('only the auctioneer mentions a late bid: she still does, and no log line or bid note does', () => {
  const words = Object.values(script(pool.players)); expect(words).toContain('Wait, wait! A late bid!'); expect(words).toContain('Gujarat comes in late, at')
  const a = play(30, 1); expect(a.s.results.some(r => r.bids.some(b => b.late))).toBe(true); const shown = [...a.s.log.map(l => l.text), ...a.s.results.flatMap(r => r.bids.map(b => b.reason ?? ''))].join('\n'); expect(shown).not.toMatch(/late bid|comes in late|before the hammer|last[- ](minute|second)/i)
})
