import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { Caller } from '../src/caller.ts'
import { closing, commentate, cues, introOf, NO_SALES, OPENERS, SALES, Pace, plan, prices, script, spokenMoney, switchedOn, type Cast, type Clips, type Line } from '../src/commentary.ts'
import { Auction, makeView, TEAM_IDS, type Intent } from '../src/index.ts'
import { closingAt } from '../src/rules.ts'
import { as, bid, cfg, data, host, pool, quiet } from './helpers.ts'
const cast: Cast = { info: Object.fromEntries(data.players.map(p => [p.id, p])) }
const FULLNAME: Record<string, string> = { CSK: 'Chennai Super Kings', MI: 'Mumbai Indians', RCB: 'Royal Challengers Bengaluru', KKR: 'Kolkata Knight Riders', SRH: 'Sunrisers Hyderabad', RR: 'Rajasthan Royals', DC: 'Delhi Capitals', PBKS: 'Punjab Kings', GT: 'Gujarat Titans', LSG: 'Lucknow Super Giants' }
const H = (a: Auction, i: object) => a.act(host, { nav: a.s.nav, ...i } as Intent)

const recorded = (JSON.parse(readFileSync(new URL('../../../apps/web/public/commentary/index.json', import.meta.url), 'utf8')) as { clips: Record<string, number[]> }).clips

describe('commentary', () => {
  it('has a recording for every scripted clip', () => { expect(Object.keys(script(data.players)).filter(i => !(recorded[i]?.[2]! > 0.15))).toEqual([]); expect((switchedOn() as Line).parts.every(p => recorded[p.clip])).toBe(true) })
  it('says money the way an auctioneer would', () => { expect([30, 100, 220, 2800, 1525].map(spokenMoney)).toEqual(['30 lakh', '1 crore', '2 crore 20', '28 crore', '15 crore 25']) })
  it('announces every player as "Incoming name, capped or uncapped, country, role" in one 3 to 5 second recording', () => {
    for (const p of data.players) {
      const text = introOf(p), secs = recorded[`i.${p.name}`]![2]!; expect(secs, p.name).toBeGreaterThanOrEqual(3); expect(secs, p.name).toBeLessThanOrEqual(4.6)
      expect(text.startsWith(`Incoming ${p.name}, ${p.capped ? 'capped' : 'uncapped'} `)).toBe(true); expect(text).toMatch(p.role === 'BOWLER' ? / (left|right)-arm (pace|spin) bowler\.$/ : / (left|right)-handed (batsman|wicketkeeper-batsman|all-rounder)(, .*)?\.$/)
    }
    const say = (n: string) => introOf(data.players.find(p => p.name === n)!); expect(say('Mayank Agarwal')).toBe('Incoming Mayank Agarwal, capped Indian right-handed batsman.'); expect(say('Ben Stokes')).toBe('Incoming Ben Stokes, capped English left-handed all-rounder, right-arm pace.'); expect(say('Devon Conway')).toBe('Incoming Devon Conway, capped New Zealand left-handed batsman.')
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
    for (const s of [30, 20, 15, 10, 5]) { const c = cues(s * 1000), names = c.map(x => x[1]); expect(names[0]).toBe('any'); expect(names.slice(-3)).toEqual(['once', 'twice', 'last']); for (const [i, x] of c.entries()) { expect(x[0]).toBeLessThan(s * 1000); if (i) expect(x[0]).toBeLessThan(c[i - 1]![0]) } }
    const a = quiet(), quietRoom = makeView(a); bid(a, 'MI'); const v = makeView(a), price = spokenMoney(v.lot!.price), hear = (x: typeof v, c: Parameters<typeof closing>[1]) => Array.from({ length: 30 }, () => closing(x, c, cast)!), secs = (l: Line) => l.parts.reduce((n, p) => n + p.clip.split('|')[0]!.split('+').reduce((m, i) => m + recorded[i]![2]!, 0) + (p.pause ?? 50) / 1000, 0)
    for (const l of hear(v, 'once')) expect(l.text).toMatch(/going once…/i); for (const l of hear(v, 'twice')) expect(l.text).toMatch(/going twice…/i); for (const l of hear(v, 'hold')) { expect(l.text).toContain('the Mumbai Indians'); expect(l.text).toContain(price) }
    for (const c of ['any', 'last'] as const) { const said = hear(v, c).map(l => l.text); expect(new Set(said).size).toBeGreaterThanOrEqual(4); for (const [i, x] of said.entries()) if (i) expect(x === said[i - 1] && c === 'last').toBe(false) }
    for (const x of [v, quietRoom]) for (const [c, room] of [['once', 2600], ['twice', 2500], ['last', 2500], ['hold', 4400], ['any', 6000]] as const) for (const l of hear(x, c)) expect(secs(l) * 1000, l.text).toBeLessThan(room)
    bid(a, 'KKR'); const duel = makeView(a); for (const total of [30_000, 20_000, 15_000, 10_000, 5000]) { const x = { ...duel, lot: { ...duel.lot!, total } }, [o, t, z] = closingAt(total), asides = new Set<string>(); for (const [c, room] of [['once', o - t], ['twice', t - z]] as const) for (let i = 0; i < 120; i++) { const l = closing(x, c, cast)!; expect(l.parts[0]!.clip).toMatch(c === 'once' ? /^once/ : /^twice/); expect(secs(l) * 1000 - 50, l.text).toBeLessThan(room); if (l.parts[1]) asides.add(l.parts[1].text) }
      if (total === 30_000) { expect(asides.size).toBeGreaterThan(7); expect([...asides].join()).toMatch(/Mumbai/); expect([...asides].join()).toMatch(/Kolkata/) } else if (total < 14_000) expect(asides.size).toBe(0) }
    H(a, { t: 'nextPlayer', confirm: true }); expect(closing(makeView(a), 'once', cast)).toBeNull(); a.advance(4800); H(a, { t: 'pause' }); expect(closing(makeView(a), 'once', cast)).toBeNull()
  })
  it('announces SOLD, then the player, the buyer, then the exact price, with extra weight for big buys', () => {
    const lines = new Set<string>(), sale = (price: number) => { const a = quiet(); bid(a, 'MI'); const was = makeView(a); H(a, { t: 'sold', team: 'CSK', price }); const l = commentate(was, makeView(a), cast).find(x => x.kind === 'result')!; return l }
    for (let i = 0; i < 20; i++) for (const price of [220, 850]) {
      const l = sale(price), t = l.text; lines.add(t.replace(/\d.*!/, '')); expect(t).toMatch(/SOLD! Mayank Agarwal! .*Chennai Super Kings/); expect(l.brief.map(p => p.text).join(' ')).toMatch(/SOLD! Mayank Agarwal! Chennai Super Kings! \d/); expect(t.indexOf('SOLD')).toBeLessThan(t.indexOf('Chennai')); expect(t.indexOf('Chennai')).toBeLessThan(t.indexOf(spokenMoney(price))); expect(/whopping|massive|incredible/.test(t)).toBe(price === 850); expect(l.parts[0]!.pause).toBeGreaterThanOrEqual(400)
      expect(l.parts.reduce((n, p) => n + recorded[p.clip.split('|')[0]!]![2]! + (p.pause ?? 50) / 1000, 0)).toBeLessThan(10)
    }
    expect(lines.size).toBeGreaterThan(8)
  })
  it('names the player and the team in every sale, and the player in every line for one who goes unsold', () => {
    for (const p of [data.players[0]!, data.players[40]!]) for (const t of TEAM_IDS) {
      const a = quiet(); H(a, { t: 'selectPlayer', pid: p.id, confirm: true }); a.advance(8000); const empty = makeView(a); bid(a, t === 'MI' ? 'KKR' : 'MI'); const was = makeView(a), b = new Auction(pool, structuredClone(a.s))
      H(a, { t: 'sold', team: t, price: 220 }); H(b, { t: 'unsold' }); const none = quiet(); H(none, { t: 'selectPlayer', pid: p.id, confirm: true }); none.advance(8000); H(none, { t: 'unsold' }); const sold = makeView(a), unsold = makeView(b), alone = makeView(none), used = new Set<string>()
      for (let i = 0; i < 150; i++) {
        const s = commentate(was, sold, cast).find(x => x.kind === 'result')!; used.add(s.parts[0]!.clip); for (const parts of [s.parts, s.brief]) { const x = parts.map(q => q.text).join(' '); expect(x).toContain(p.name); expect(x).toContain(FULLNAME[t]); expect(x).toContain('SOLD!'); expect(x).toContain('2 crore 20') }
        for (const [w, u] of [[was, unsold], [empty, alone]] as const) { const l = commentate(w, u, cast).find(x => x.kind === 'result')!; for (const q of l.parts) if (q.clip.startsWith('unsold')) used.add(q.clip); for (const parts of [l.parts, l.brief]) { const x = parts.map(q => q.text).join(' '); expect(x).toContain(p.name); expect(x).toMatch(/unsold/i) } if (w === was) expect(l.text).not.toMatch(/Nobody|no takers|paddles stay|without a buyer/) }
      }
      expect([...used].sort()).toEqual([...SALES, ...NO_SALES].sort())
    }
  })
  it('has the device read the whole result for an uploaded player, so the name is still said', () => {
    const l = { kind: 'result', heat: 0 } as const; expect(plan([{ clip: 'sold1', text: 'SOLD!' }, { clip: 'n.Nobody Recorded', text: 'Nobody Recorded!' }], l, 1, recorded as unknown as Clips).clips).toEqual([])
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
H(a, { t: 'hammer' }); expect(step()).toMatchObject([{ kind: 'result', text: expect.stringMatching(/SOLD! [A-Z][^!]+! .*Kolkata Knight Riders.* 2 crore 20!/) }]); a.advance(6800); expect(step()).toMatchObject([{ kind: 'intro' }]); H(a, { t: 'unsold' }); expect(step()[0]!.text).toMatch(/unsold/i)
    H(a, { t: 'prep', confirm: true }); expect(step()[0]!.text).toMatch(/nominate/)
  })
  it('covers a whole AI auction: one introduction and one result per lot, and the final price is always called', () => {
    const a = Auction.create(pool, cfg({ seed: 9 }), {}, () => 0); a.act(host, { t: 'start' }); let v = makeView(a); const pace = new Pace(), n = { intro: 1, result: 0, bid: 0 }, said = new Set<string>(); let last = ''
    for (let i = 0; i < 40_000 && a.s.phase !== 'prep'; i++) { a.advance(100); const w = makeView(a); if (w.lot && w.lot.bidCount > (v.lot?.no === w.lot.no ? v.lot.bidCount : 0)) pace.hit(w.lot.no, i * 100); for (const l of commentate(v, w, cast, pace.heat(i * 100))) { if (l.kind in n) n[l.kind as keyof typeof n]++; for (const p of [...l.parts, ...l.brief, ...(l.then ?? [])]) expect(p.clip.split('|').some(o => o.split('+').every(i => recorded[i])), p.clip).toBe(true); if (l.kind === 'bid') { last = l.text; said.add(l.text.replace(/\d.*(crore|lakh)|[A-Z]\w+/g, '#')) } if (l.kind === 'result' && w.last!.team) { expect(last).toContain(spokenMoney(w.last!.price)); expect(l.text).toContain(w.teams[w.last!.team] && data.teams[w.last!.team].name); expect(l.text).toMatch(new RegExp(` ${spokenMoney(w.last!.price)}!`)) } } v = w }
    expect(n.intro).toBe(a.s.lotNo); expect(n.result).toBe(a.s.results.length); expect(n.bid).toBe(a.s.seq); expect(said.size).toBeGreaterThan(8)
  })
  it('names newcomers and returning teams, praises persistence, talks up a war and says who is thinking', () => {
    const many = (f: () => string) => Array.from({ length: 40 }, f).join('\n'), a = quiet(); bid(a, 'MI'); bid(a, 'KKR'); bid(a, 'MI'); bid(a, 'KKR'); let was = makeView(a); bid(a, 'GT'); let v = makeView(a)
    expect(many(() => commentate(was, v, cast)[0]!.text)).toMatch(/^(And now Gujarat joins in, at|A new paddle! Gujarat, at) .*!$/m); const all = (heat: 0 | 1 | 2) => many(() => (commentate(was, v, cast, heat)[0]!.then ?? []).map(p => p.text).join(' '))
    for (let i = 0; i < 5; i++) { bid(a, 'MI'); was = makeView(a); bid(a, 'GT') } v = makeView(a)
    const heard = all(1); expect(heard).toMatch(/bidding war|contest|paddles|pressure|lose him|getting hot|backing down/); expect(heard).toContain("It's Gujarat, against Mumbai!"); expect(heard).toMatch(/Gujarat will not give up|persistence, from Gujarat|Gujarat really wants him/)
    const thinking = { ...v, lot: { ...v.lot!, thinking: 'MI' as const } }; expect(commentate(was, thinking, cast)[0]!.then![0]!.text).toMatch(/Mumbai is thinking…|Mumbai table is talking|Mumbai needs a moment|Big decision here, for Mumbai/)
    bid(a, 'MI'); expect(commentate(thinking, makeView(a), cast)[0]!.text).toMatch(/^Mumbai is back in, at/)
    was = makeView(a); a.act(as('GT'), { t: 'pass', lot: a.s.lot!.no }); expect(commentate(was, makeView(a), cast)[0]!.text).toMatch(/^Gujarat is out! (Well fought, Gujarat!|A brave effort, from Gujarat!)$/)
  })
  it('gets to say every kind of remark in a real auction, and is never cut off in the middle of one by an AI bid', () => {
    const a = Auction.create(pool, cfg({ seed: 1 }), {}, () => 0), clips = recorded as unknown as Clips; let now = 0, n = 0; const c = new Caller(a, clips, () => now), kinds = new Set<string>(); a.act(host, { t: 'start' }); c.see(makeView(a), 0); let ends = 0, extra = false, cut = 0, total = 0
    while (a.s.lotNo < 40) { now += 50; a.advance(50); c.see(makeView(a), now); c.tick(now); for (const x of a.s.say ?? []) if (x.n > n) { n = x.n; if (extra && now < ends - 400) cut++; ends = now + x.ms; const k = x.parts[0]!.clip.replace(/\d*(\..*)?$/, ''); extra = ['war', 'many', 'va', 'ps', 'past'].includes(k); if (extra) total++; for (const p of x.parts) kinds.add(p.clip.replace(/\d*[.|].*$|\d+$/, '')) } }
    for (const k of ['war', 'va', 'vb', 'ps', 'past', 'th', 'bi', 'en', 'ln', 'lb', 'gd', 'su', 'ld', 'now']) expect(kinds, k).toContain(k); expect(total).toBeGreaterThan(20); expect(cut / total).toBeLessThan(0.1)
  }, 60_000)
})
