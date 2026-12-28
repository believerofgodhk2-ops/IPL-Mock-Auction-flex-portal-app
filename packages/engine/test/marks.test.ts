import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { CLOSINGS, ENDINGS } from '../src/closing.ts'
import { closingText, commentate, introOf, type Cast } from '../src/commentary.ts'
import { INTRO, introTime, LEAD } from '../src/engine.ts'
import { Auction, makeView, recordsOf, TEAM_IDS, type Intent, type PlayerInfo } from '../src/index.ts'
import { bid, cfg, data, host, allHuman, pool, quiet } from './helpers.ts'
const cast: Cast = { info: Object.fromEntries(data.players.map(p => [p.id, p])) }, H = (a: Auction, i: object) => a.act(host, { nav: a.s.nav, ...i } as Intent)
const clips = (JSON.parse(readFileSync(new URL('../../../apps/web/public/commentary/index.json', import.meta.url), 'utf8')) as { clips: Record<string, number[]> }).clips
const intro = (a: Auction) => { const v = makeView(a); return commentate(null, { ...v, core: { ...v.core, intro: true } }, cast)[0]! }, FIRST = /^(Now, in this set, he is the first player\.|Here comes the first player of the set!|A new set begins, and this is our first name\.|We open this set with our first player\.|First up, in this set\.) /, LAST = /^(And this is the last player of the set\.|Here comes the last name in this set!|We close this set with one more player\.|Just one left in this set, and here he is\.|Last one, for this set\.) /, FINAL = /final set|last set|one set remains/i
const sets = data.sets, last = sets.at(-1)!, sizes = (c: string) => data.players.filter(p => p.set === c).length
const unsold = (a: Auction) => { a.advance(a.s.lot!.intro ?? 0); H(a, { t: 'unsold' }); while (a.s.phase === 'result') a.advance(100) }

describe('set announcements', () => {
  it('marks the first and last player of every set and the move to the final set, always with the standard introduction', () => {
    const a = quiet(), seen: Record<string, string[]> = {}; let finals = 0
    for (; a.s.phase === 'open'; unsold(a)) {
      const l = a.s.lot!, { text } = intro(a), own = introOf(cast.info[l.pid]!), n = (seen[l.set] ??= []).push(l.pid); expect(text.endsWith(own)).toBe(true)
      const lead = text.slice(0, -own.length); if (FINAL.test(lead)) { finals++; expect(l.set).toBe(last); expect(n).toBe(1) }
      const rest = l.set === last && n === 1 ? lead.replace(/^.*?(final|last|one).*?[!.] /i, '') : lead
      if (n === 1) expect(rest).toMatch(FIRST); else if (n === sizes(l.set)) expect(rest).toMatch(LAST); else expect(lead).toBe('')
      if (l.no > 1) expect(l.intro).toBe(introTime(l.mark))
    }
    expect(finals).toBe(1); expect(Object.keys(seen)).toEqual(sets); expect(a.s.lotNo).toBe(data.players.length)
  })
  it('never announces the final set once the host has jumped to a set, but still marks first and last', () => {
    for (const jump of [last, 'AL1']) {
      const a = quiet(); H(a, { t: 'selectSet', set: jump, confirm: true }); expect(a.s.lot!.mark).toEqual({ first: true }); expect(intro(a).text).toMatch(FIRST); let n = 1
      for (; a.s.phase === 'open'; unsold(a), n++) { const { text } = intro(a), lead = text.slice(0, text.indexOf('Incoming')); expect(lead).not.toMatch(FINAL); expect(a.s.lot!.mark?.final).toBeUndefined(); if (n === sizes(jump)) expect(text).toMatch(LAST) }
    }
    const a = quiet(), far = data.players.find(p => p.set === 'FA3')!; H(a, { t: 'selectPlayer', pid: far.id, confirm: true }); expect(a.s.lot!.mark).toBeUndefined(); expect(a.s.jumped).toBe(true)
    H(a, { t: 'reset', scope: 'auction', confirm: true }); H(a, { t: 'start' }); expect(a.s.jumped).toBeFalsy(); expect(a.s.lot!.mark).toEqual({ first: true })
  })
  it('uses every wording, never the same twice running, and says it for a one-player set and after a lot reset', () => {
    const a = quiet(), said = Array.from({ length: 60 }, () => intro(a).text.replace(/ Incoming.*/, '')); expect(new Set(said).size).toBe(5); for (const [i, x] of said.entries()) if (i) expect(x).not.toBe(said[i - 1])
    H(a, { t: 'reset', scope: 'lot', confirm: true }); expect(a.s.lot!.mark).toEqual({ first: true })
    const own: PlayerInfo[] = [{ ...data.players[0]!, id: 'x1', set: 'ONE' }, { ...data.players[1]!, id: 'x2', set: 'TWO' }], b = Auction.create({ ...pool, players: own, sets: ['ONE', 'TWO'] }, cfg({ pool: 'custom' }), allHuman); H(b, { t: 'start' })
    expect(b.s.lot!.mark).toEqual({ first: true, last: true }); expect(commentate(null, makeView(b), { info: b.scout.info })[0]!.text).toMatch(/(one player|just one name|One player|single player).*Incoming/); unsold(b); expect(b.s.lot!.mark).toEqual({ first: true, last: true, final: true })
  })
  it('gives each announcement enough time before bidding opens', () => {
    const max = (k: RegExp) => Math.max(...Object.keys(clips).filter(i => k.test(i)).map(i => clips[i]![2]!)) * 1000; expect(max(/^s[flo]\d$/) + 200).toBeLessThan(LEAD.set); expect(max(/^sz\d$/) + 240).toBeLessThan(LEAD.final); expect(max(/^i\./)).toBeLessThan(INTRO)
  })
})

describe('the end', () => {
  const finish = (set: (a: Auction) => void) => { const a = quiet(); set(a); H(a, { t: 'quit', confirm: true }); return a }, full = (a: Auction) => { for (const t of TEAM_IDS) a.s.teams[t].slots = 0 }
  it('congratulates full squads, consoles teams that ran out of money, and thanks everyone when places are left open', () => {
    const f = finish(full).s.closing!; expect(f.kind).toBe('full'); expect(closingText(f)).toMatch(/(Congratulations|Well done|Brilliant).*IPL 2027/)
    const s = finish(a => { full(a); a.s.teams.MI.slots = 2; a.s.teams.MI.purse = 60 }).s.closing!; expect(s).toMatchObject({ kind: 'short', short: ['MI'] }); expect(closingText(s)).toMatch(/IPL 2027\. Hard luck, Mumbai\.$/)
    const many = finish(a => { for (const t of TEAM_IDS) a.s.teams[t].purse = 0 }).s.closing!; expect(many.short).toHaveLength(10); expect(closingText(many)).not.toContain('Hard luck, ')
    const o = finish(() => {}).s.closing!; expect(o).toMatchObject({ kind: 'open', short: [] }); expect(closingText(o)).not.toMatch(/Congratulations|purse|money/)
  })
  it('has six different scripts for each outcome and five openings, all recorded, and mixes them', () => {
    for (const k of ['full', 'short', 'open'] as const) { expect(new Set(CLOSINGS[k]).size).toBe(6); for (const [i, x] of CLOSINGS[k].entries()) { expect(x).toContain('IPL 2027'); expect(clips[`z${k}${i}`]![2]).toBeGreaterThan(3) } } expect(new Set(ENDINGS).size).toBe(5)
    const heard = new Set(Array.from({ length: 80 }, (_, i) => { const a = Auction.create(pool, cfg({ seed: i }), allHuman, () => i); H(a, { t: 'start' }); full(a); H(a, { t: 'quit', confirm: true }); return closingText(a.s.closing!) })); expect(heard.size).toBeGreaterThan(20)
  })
  it('lets only the host finish, at any stage, and says goodbye once', () => {
    for (const go of [(a: Auction) => a, (a: Auction) => (bid(a, 'MI'), a), (a: Auction) => (H(a, { t: 'pause' }), a), (a: Auction) => (bid(a, 'MI'), H(a, { t: 'hammer' }), a), (a: Auction) => (H(a, { t: 'prep', confirm: true }), a)]) {
      const a = go(quiet()); expect(a.act({ host: false, team: 'MI', name: 'x' }, { t: 'quit', confirm: true }).ok).toBe(false); const was = makeView(a); expect(H(a, { t: 'quit' })).toMatchObject({ confirm: true }); H(a, { t: 'quit', confirm: true }); expect(a.s).toMatchObject({ phase: 'ended', paused: false })
      const v = makeView(a), l = commentate(was, v, cast).filter(x => x.kind === 'event'); expect(l).toHaveLength(1); expect(l[0]!.text).toBe(closingText(v.core.closing!)); expect(l[0]!.always).toBe(true); expect(commentate(v, v, cast)).toEqual([]); expect(recordsOf(a).closing).toEqual(v.core.closing)
    }
  })
  it('still ends by itself when every squad is full, or the acceleration round is done', () => {
    const a = quiet(); full(a); a.s.teams.MI.slots = 1; bid(a, 'MI'); H(a, { t: 'hammer' }); while (a.s.phase === 'result') a.advance(1000); expect(a.s).toMatchObject({ phase: 'ended', quit: false }); expect(a.s.closing!.kind).toBe('full')
  })
})
