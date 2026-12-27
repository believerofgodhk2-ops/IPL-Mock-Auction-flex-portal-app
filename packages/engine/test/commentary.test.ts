import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { closing, commentate, cues, introOf, OPENERS, Pace, prices, script, spokenMoney, switchedOn, type Cast, type Line } from '../src/commentary.ts'
import { Auction, makeView, TEAM_IDS, type Intent } from '../src/index.ts'
import { as, bid, cfg, data, host, pool, quiet } from './helpers.ts'
const cast: Cast = { info: Object.fromEntries(data.players.map(p => [p.id, p])) }
const H = (a: Auction, i: object) => a.act(host, { nav: a.s.nav, ...i } as Intent)

const recorded = (JSON.parse(readFileSync(new URL('../../../apps/web/public/commentary/index.json', import.meta.url), 'utf8')) as { clips: Record<string, number[]> }).clips

describe('commentary', () => {
  it('has a recording for every scripted clip', () => { expect(Object.keys(script(data.players)).filter(i => !(recorded[i]?.[2]! > 0.15))).toEqual([]); expect((switchedOn() as Line).parts.every(p => recorded[p.clip])).toBe(true) })
  it('says money the way an auctioneer would', () => { expect([30, 100, 220, 2800, 1525].map(spokenMoney)).toEqual(['30 lakh', '1 crore', '2 crore 20', '28 crore', '15 crore 25']) })
  it('introduces every player in one 3 to 5 second recording: name, Indian or overseas, hand and role', () => {
    for (const p of data.players) {
      const text = introOf(p), secs = recorded[`i.${p.name}`]![2]!; expect(secs, p.name).toBeGreaterThanOrEqual(3); expect(secs, p.name).toBeLessThanOrEqual(4.6)
      expect(text).toContain(p.name); expect(text).toContain(p.country === 'India' ? 'Indian player' : 'Overseas player'); expect(text).toMatch(p.role === 'BOWLER' ? /(left|right)-arm (pace|spin) bowler/ : /(left|right)-handed (batsman|wicketkeeper-batsman|all-rounder)/)
    }
    expect(introOf(data.players.find(p => p.name === 'Ben Stokes')!)).toMatch(/Ben Stokes! Overseas player, left-handed all-rounder, right-arm pace!$/)
    const a = quiet(); H(a, { t: 'nextPlayer', confirm: true }); const v = makeView(a), [l] = commentate(null, v, cast); expect(l).toMatchObject({ kind: 'intro', text: introOf(cast.info[a.s.lot!.pid]!) })
    a.advance(4800); const [o] = commentate(v, makeView(a), cast); expect(o!.kind).toBe('open'); expect(o!.text).toContain(spokenMoney(a.info(a.s.lot!.pid).base))
  })
  it('reads the pace of the bidding, and settles again when it slows', () => {
    const p = new Pace(); p.hit(1, 0); expect(p.heat(0)).toBe(0); p.hit(1, 5000); expect(p.heat(5000)).toBe(0); for (const t of [7400, 9800, 12_000]) p.hit(1, t); expect(p.heat(12_000)).toBe(1)
    for (const t of [13_000, 14_000, 15_000]) p.hit(1, t); expect(p.heat(15_000)).toBe(2); expect(p.heat(19_000)).toBe(0); p.hit(2, 19_100); expect(p.heat(19_100)).toBe(0)
  })
  it('calls team and price for every bid, shorter and faster when bidding is rapid', () => {
    const a = quiet(); bid(a, 'MI'); const was = makeView(a); bid(a, 'KKR'); const now = makeView(a), price = a.s.lot!.price, takes = new Set<string>(), words = new Set<string>()
    for (let i = 0; i < 40; i++) for (const heat of [0, 1, 2] as const) { const l = commentate(was, now, cast, heat)[0]!; expect(l.text).toMatch(/Kolkata|Knight Riders/); expect(l.text).toContain(spokenMoney(price)); words.add(l.text); const c = l.parts.map(p => p.clip.split('|')[0]!).find(x => /^[chk]\./.test(x))!; takes.add(heat + c[0]!); if (heat === 2) expect(c).toBe(`k.${price}`) }
    expect(words.size).toBeGreaterThanOrEqual(5); expect(takes).toEqual(new Set(['0c', '1c', '2k'])); expect([75, 100, 220, 305, 825, 1525].map(spokenMoney)).toEqual(['75 lakh', '1 crore', '2 crore 20', '3 crore 5', '8 crore 25', '15 crore 25'])
    const len = (k: string) => prices(data.players).reduce((n, x) => n + recorded[`${k}.${x}`]![2]!, 0); expect(len('k')).toBeLessThan(len('c') * 0.92)
  })
  it('asks for other bids before closing, then builds to the hammer with changing words', () => {
    for (const s of [30, 15, 10, 5]) { const c = cues(s * 1000), names = c.map(x => x[1]); expect(names[0]).toBe('any'); expect(names.slice(-3)).toEqual(['once', 'twice', 'last']); for (const [i, x] of c.entries()) { expect(x[0]).toBeLessThan(s * 1000); if (i) expect(x[0]).toBeLessThan(c[i - 1]![0]) } }
    const a = quiet(), quietRoom = makeView(a); bid(a, 'MI'); const v = makeView(a), price = spokenMoney(v.lot!.price), hear = (x: typeof v, c: Parameters<typeof closing>[1]) => Array.from({ length: 30 }, () => closing(x, c, cast)!), secs = (l: Line) => l.parts.reduce((n, p) => n + p.clip.split('|')[0]!.split('+').reduce((m, i) => m + recorded[i]![2]!, 0) + (p.pause ?? 50) / 1000, 0)
    for (const l of hear(v, 'once')) expect(l.text).toMatch(/going once…/i); for (const l of hear(v, 'twice')) expect(l.text).toMatch(/going twice…/i); for (const l of hear(v, 'hold')) { expect(l.text).toContain('the Mumbai Indians'); expect(l.text).toContain(price) }
    for (const c of ['any', 'last'] as const) { const said = hear(v, c).map(l => l.text); expect(new Set(said).size).toBeGreaterThanOrEqual(4); for (const [i, x] of said.entries()) if (i) expect(x === said[i - 1] && c === 'last').toBe(false) }
    for (const x of [v, quietRoom]) for (const [c, room] of [['once', 2600], ['twice', 2500], ['last', 2500], ['hold', 4400], ['any', 6000]] as const) for (const l of hear(x, c)) expect(secs(l) * 1000, l.text).toBeLessThan(room)
    H(a, { t: 'nextPlayer', confirm: true }); expect(closing(makeView(a), 'once', cast)).toBeNull(); a.advance(4800); H(a, { t: 'pause' }); expect(closing(makeView(a), 'once', cast)).toBeNull()
  })
  it('announces SOLD, then the buyer, then the exact price, with extra weight for big buys', () => {
    const lines = new Set<string>(), sale = (price: number) => { const a = quiet(); bid(a, 'MI'); const was = makeView(a); H(a, { t: 'sold', team: 'CSK', price }); const l = commentate(was, makeView(a), cast).find(x => x.kind === 'result')!; return l }
    for (let i = 0; i < 20; i++) for (const price of [220, 850]) {
      const l = sale(price), t = l.text; lines.add(t.replace(/\d.*!/, '')); expect(t).toMatch(/SOLD! (To the )?Chennai Super Kings!/); expect(t.indexOf('SOLD')).toBeLessThan(t.indexOf('Chennai')); expect(t.indexOf('Chennai')).toBeLessThan(t.indexOf(spokenMoney(price))); expect(/whopping|massive|incredible/.test(t)).toBe(price === 850); expect(l.parts[0]!.pause).toBeGreaterThanOrEqual(400)
      expect(l.parts.reduce((n, p) => n + recorded[p.clip.split('|')[0]!]![2]! + (p.pause ?? 50) / 1000, 0)).toBeLessThan(6.75)
    }
    expect(lines.size).toBeGreaterThan(8)
  })
  it('opens with one of five lines picked at random, for every team, never the same line twice running', () => {
    for (const t of TEAM_IDS) {
      const a = quiet(), was = makeView(a); bid(a, t); const now = makeView(a), said = Array.from({ length: 60 }, () => commentate(was, now, cast)[0]!), first = said.map(l => l.parts[0]!)
      expect(new Set(first.map(p => p.clip))).toEqual(new Set(OPENERS.map(o => `${o}.${t}`))); expect(new Set(first.map(p => p.text)).size).toBe(5)
      for (const [i, p] of first.entries()) { if (i) expect(p.clip).not.toBe(first[i - 1]!.clip); expect(p.clip.endsWith('.' + t)).toBe(true); expect(recorded[p.clip]![2]!).toBeLessThan(2.6) }
      for (const l of said) { expect(l.text).not.toContain('Thank you'); expect(l.text).toContain(spokenMoney(now.lot!.price)) }
    }
  })
  it('follows bids, withdrawals and the sale', () => {
    const a = quiet(); H(a, { t: 'selectSet', set: 'AL1', confirm: true }); a.advance(4800); let v = makeView(a); const step = () => { const n = makeView(a), l = commentate(v, n, cast); v = n; return l }
    bid(a, 'MI'); expect(step()).toMatchObject([{ kind: 'bid', text: expect.stringMatching(/open.*Mumbai|Mumbai.*(open|started).*2 crore!$/) }]); expect(step()).toEqual([])
    bid(a, 'KKR'); expect(step()[0]!.text).toMatch(/(?=.*(Kolkata|Knight Riders)).*2 crore 20!/); a.act(as('MI'), { t: 'pass', lot: a.s.lot!.no }); expect(step()).toMatchObject([{ kind: 'pass', text: expect.stringMatching(/^Mumbai /) }])
H(a, { t: 'hammer' }); expect(step()).toMatchObject([{ kind: 'result', text: expect.stringMatching(/SOLD! (To the )?Kolkata Knight Riders! .*2 crore 20!/) }]); a.advance(6800); expect(step()).toMatchObject([{ kind: 'intro' }]); H(a, { t: 'unsold' }); expect(step()[0]!.text).toMatch(/unsold/i)
    H(a, { t: 'prep', confirm: true }); expect(step()[0]!.text).toMatch(/nominate/)
  })
  it('covers a whole AI auction: one introduction and one result per lot, and the final price is always called', () => {
    const a = Auction.create(pool, cfg({ seed: 9 }), {}, () => 0); a.act(host, { t: 'start' }); let v = makeView(a); const pace = new Pace(), n = { intro: 1, result: 0, bid: 0 }, said = new Set<string>(); let last = ''
    for (let i = 0; i < 40_000 && a.s.phase !== 'prep'; i++) { a.advance(100); const w = makeView(a); if (w.lot && w.lot.bidCount > (v.lot?.no === w.lot.no ? v.lot.bidCount : 0)) pace.hit(w.lot.no, i * 100); for (const l of commentate(v, w, cast, pace.heat(i * 100))) { if (l.kind in n) n[l.kind as keyof typeof n]++; for (const p of [...l.parts, ...l.brief, ...(l.then ?? [])]) expect(p.clip.split('|').some(o => o.split('+').every(i => recorded[i])), p.clip).toBe(true); if (l.kind === 'bid') { last = l.text; said.add(l.text.replace(/\d.*(crore|lakh)|[A-Z]\w+/g, '#')) } if (l.kind === 'result' && w.last!.team) { expect(last).toContain(spokenMoney(w.last!.price)); expect(l.text).toContain(w.teams[w.last!.team] && data.teams[w.last!.team].name); expect(l.text).toMatch(new RegExp(` ${spokenMoney(w.last!.price)}!`)) } } v = w }
    expect(n.intro).toBe(a.s.lotNo); expect(n.result).toBe(a.s.results.length); expect(n.bid).toBe(a.s.seq); expect(said.size).toBeGreaterThan(8)
  })
})
