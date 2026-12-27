import { closingAt, hash01, increment } from './rules.ts'
import { TEAM_IDS, type PlayerInfo, type TeamId } from './types.ts'
import type { View } from './view.ts'

/**
 * Turns what just changed in an auction into spoken lines. Each line is a list of parts, and each part names a recorded clip.
 * `clip` is "first|second+third": play the first if it exists, otherwise second then third.
 *
 * The delivery is modelled on how live auctioneers work, measured from reference recordings: about one call a second when teams
 * trade bids, long working pauses when they do not, wide pitch swings on prices, and energy that climbs from the calls to the
 * hammer. Wording and takes rotate, so neighbouring players never sound the same. Team and price always come from the auction state.
 * `then` is said only if the price has not moved. `pause` is silence after a part, in milliseconds.
 */
export type Heat = 0 | 1 | 2
export type LineKind = 'intro' | 'open' | 'bid' | 'pass' | 'warn' | 'result' | 'event'
export interface Part { clip: string; text: string; pause?: number }
export interface Line { kind: LineKind; heat: Heat; text: string; parts: Part[]; /** Shorter version for 4x playback. */ brief: Part[]; then?: Part[] }
/** Where each recording is, and how long it lasts. From commentary/index.json. */
export type Clips = Record<string, [file: string, start: number, seconds: number]>
export interface Plan { /** Recordings in order, with when each starts, in seconds. */ clips: { id: string; at: number }[]; rate: number; ms: number }
const find = (p: Part, clips: Clips): string[] | null => { for (const opt of p.clip.split('|')) { const ids = opt.split('+'); if (opt && ids.every(i => clips[i])) return ids } return null }
/**
 * Lays a line out as recordings on a timeline. The auction uses it to know how long a line takes and every device uses it to play the
 * line, so they always agree. Calls sit closer together as the bidding heats up. Speed barely changes, because it would move her pitch too.
 */
export function plan(parts: Part[], l: { kind: LineKind; heat: Heat }, speed: number, clips: Clips): Plan {
  const rate = [1, 1, 1.01][l.heat]! * (speed > 1 ? 1.12 : 1), gap = [0.05, 0.02, -0.02][l.heat]!, out: Plan['clips'] = []; let at = 0
  if (l.kind === 'intro' && !find(parts[0]!, clips)) return { clips: [], rate, ms: 600 + parts.reduce((n, p) => n + p.text.length, 0) * 65 } // an uploaded player: the device reads the name
  for (const p of parts) { const ids = find(p, clips); ids?.forEach((id, i) => { out.push({ id, at }); at += clips[id]![2] / rate + (i === ids.length - 1 && p.pause ? p.pause / 1000 / speed : gap) }) }
  return { clips: out, rate, ms: Math.round(at * 1000) }
}
export interface Cast { info: Record<string, PlayerInfo> }

/** Reads the speed of the bidding from when bids arrive, so the call quickens and settles with the room. */
export class Pace {
  private at: number[] = []; private lot = 0
  hit(lot: number, now: number) { if (lot !== this.lot) { this.lot = lot; this.at = [] } this.at = [...this.at.slice(-3), now] }
  heat(now: number): Heat {
    if (this.at.length < 2) return 0
    const n = this.at.length - 1, gap = Math.max((this.at[n]! - this.at[0]!) / n, now - this.at[n]!)
    return gap < 1700 ? 2 : gap < 3000 ? 1 : 0
  }
}

const SHORT: Record<TeamId, string> = { CSK: 'Chennai', MI: 'Mumbai', RCB: 'Bengaluru', KKR: 'Kolkata', SRH: 'Hyderabad', RR: 'Rajasthan', DC: 'Delhi', PBKS: 'Punjab', GT: 'Gujarat', LSG: 'Lucknow' }
const NICK: Record<TeamId, string> = { CSK: 'the Super Kings', MI: 'the Mumbai Indians', RCB: 'the Royal Challengers', KKR: 'the Knight Riders', SRH: 'the Sunrisers', RR: 'the Royals', DC: 'the Capitals', PBKS: 'the Punjab Kings', GT: 'the Titans', LSG: 'the Super Giants' }
const FULL: Record<TeamId, string> = { CSK: 'Chennai Super Kings', MI: 'Mumbai Indians', RCB: 'Royal Challengers Bengaluru', KKR: 'Kolkata Knight Riders', SRH: 'Sunrisers Hyderabad', RR: 'Rajasthan Royals', DC: 'Delhi Capitals', PBKS: 'Punjab Kings', GT: 'Gujarat Titans', LSG: 'Lucknow Super Giants' }
const FIXED: Record<string, string> = {
  on: 'Commentary on!', accel: 'The acceleration round is under way!', prep: 'The regular sets are paused. Franchises can now nominate players for the acceleration round.', end: 'And that brings the auction to a close!',
  late0: 'Hold on! A new bid!', late1: 'Wait, wait! A late bid!', late2: 'Oh! Just in time!', late3: 'Not done yet!',
  base0: "And let's open at", base1: 'Starting bid,', base2: 'Do we have an opening bid, at', base3: 'We start at',
  who0: "Who'll start me off?", who1: 'Would any team like to raise a paddle?', who2: 'Where shall we start?', who3: 'Looking around, to see if any team would like to jump in.', who4: 'Who wants him?',
  any0: 'Any other bids?', any1: 'Any other bids, anyone?', any2: 'Do we have any other team coming in?', any3: 'Looking around the room, making sure nobody else is coming in.', any4: 'Are we all through?', any5: 'Anybody else?',
  first0: 'Any bids?', first1: 'Any paddle going up?', first2: 'Any team coming in?', first3: 'Looking around the room, for an opening bid.', first4: 'No bids in the room at all?',
  more0: 'Anybody else?', more1: 'Come on, one more?', more2: 'Any advance?', more3: 'Do we have another bid?',
  once0: 'Going once…', once1: 'Going once…', once2: 'So, going once…', twice0: 'Going twice…', twice1: 'Going twice…', twice2: 'And, going twice…',
  last0: 'Going thrice…', last1: 'All done? All through?', last2: 'Last chance…', last3: 'We will sell, if everybody is sure…', lastu: 'No? Last chance…',
  sold0: 'And the player is SOLD!', sold1: 'SOLD!', sold2: 'And, SOLD!', sold3: 'The hammer comes down, SOLD!', unsold0: 'Unsold!', unsold1: 'And the player goes unsold.',
  whop0: 'At a whopping', whop1: 'For a massive', whop2: 'For an incredible', fin0: 'The final price,', fin1: 'At a price of', fin2: 'For', just: 'At the base price of',
  past500: 'We are past five crore!', past1000: 'Ten crore! We are past ten crore!', past1500: 'Past fifteen crore! Wow!', past2000: 'Twenty crore! This is incredible!', past2500: 'Past twenty-five crore! Unbelievable!', past3000: 'Past thirty crore! I have never seen anything like it!',
}
/** Lines that carry a team. Every team has a recording of each. */
const TEAM: Record<string, (t: TeamId) => string> = {
  at: t => `${SHORT[t]} at`, to: t => `to ${SHORT[t]}!`, wi: t => `with ${SHORT[t]}!`, nk: t => `${NICK[t]}!`, ty: t => `Thank you, ${SHORT[t]}!`, bk: t => `Coming back, ${SHORT[t]}?`,
  ah: t => `Anybody else coming in, ahead of ${SHORT[t]}?`, st: t => `It will stay with ${NICK[t]} so far, at`, hw: t => `with ${NICK[t]}, at`, out: t => `${SHORT[t]} is out!`,
  fa: t => `${FULL[t]}!`, fb: t => `To ${t === 'RCB' ? '' : 'the '}${FULL[t]}!`, cg: t => `Congratulations to ${t === 'RCB' ? '' : 'the '}${FULL[t]}!`,
  op0: t => `${SHORT[t]} is opening the bid!`, op1: t => `${SHORT[t]} takes the opening bid.`, op2: t => `We have an opening bid from ${SHORT[t]}!`, op3: t => `${NICK[t].replace('the', 'The')} open the bidding!`, op4: t => `And ${SHORT[t]} gets us started!`,
}
/** How the auctioneer says a price: 75 lakh, 1 crore, 8 crore 25. */
export const spokenMoney = (lakh: number) => { const cr = Math.floor(lakh / 100), l = lakh % 100; return !cr ? `${l} lakh` : l ? `${cr} crore ${l}` : `${cr} crore` }
/** Every price a lot can reach by the bidding steps. */
export const prices = (players: PlayerInfo[]) => { const out = new Set<number>(); for (const b of new Set(players.map(p => p.base))) for (let x = b; x <= 3000; x += increment(x)) out.add(x); return [...out].sort((x, y) => x - y) }

const arm = (p: PlayerInfo) => (p.bowls ? `${p.bowls.startsWith('L') ? 'left' : 'right'}-arm ${p.roles.includes('S') && !p.roles.includes('P') ? 'spin' : 'pace'}` : p.roles.includes('S') ? 'spin' : 'pace')
const hand = (p: PlayerInfo) => (p.bats ? `${p.bats === 'L' ? 'left' : 'right'}-handed ` : '')
/** Hand and main role, as the auctioneer says them. */
export const spokenRole = (p: PlayerInfo) => p.role === 'BOWLER' ? `${arm(p)} bowler` : p.role === 'WICKETKEEPER' ? `${hand(p)}wicketkeeper-batsman` : p.role === 'BATTER' ? `${hand(p)}batsman` : `${hand(p)}all-rounder${p.bowls ? `, ${arm(p)}` : ''}`
export const introOf = (p: PlayerInfo) => `${pick(p.name, 'Next up,', 'Here comes', 'On the block,', 'Now then,', 'Next player,')} ${p.name}! ${p.overseas ? 'Overseas' : 'Indian'} player, ${spokenRole(p)}!`

const pick = <T,>(key: string, ...o: T[]): T => o[Math.floor(hash01(key) * o.length)]!

/** Chooses wording at random but never repeats either of the last two choices from the same group. */
let turn = 0; const recent = new Map<string, unknown[]>()
export const shuffle = (seed: number) => { turn = seed; recent.clear() }
function vary<T>(group: string, options: T[]): T {
  const last = recent.get(group) ?? [], fresh = options.filter(o => !last.includes(o)), from = fresh.length ? fresh : options, x = from[Math.floor(hash01(`${group}${++turn}`) * from.length)]!
  recent.set(group, [...last, x].slice(-Math.min(2, options.length - 1) || options.length)); return x
}
const fix = (id: string, pause?: number): Part => ({ clip: id, text: FIXED[id]!, ...(pause && { pause }) })
const some = (group: string, ids: string[], pause?: number) => fix(vary(group, ids), pause)
const team = (how: string, t: TeamId, pause?: number): Part => ({ clip: `${how}.${t}`, text: TEAM[how]!(t), ...(pause && { pause }) })
const name = (p: PlayerInfo, pause?: number): Part => ({ clip: `n.${p.name}`, text: `${p.name},`, ...(pause && { pause }) })
const split = (l: number) => [l >= 100 && `cr.${Math.floor(l / 100)}`, l % 100 && `lk.${l % 100}`].filter(Boolean).join('+')
/** Three takes of every price: c measured, h excited, k rapid. */
type Take = 'c' | 'h' | 'k'
const amount = (l: number, take: Take = 'c', pause?: number): Part => ({ clip: `${take}.${l}|c.${l}|${split(l)}`, text: spokenMoney(l) + '!', ...(pause && { pause }) })
const line = (kind: LineKind, parts: Part[], o: Partial<Line> = {}): Line => ({ kind, parts, brief: parts, heat: 0, text: parts.map(p => p.text).join(' '), ...o })
export const switchedOn = () => line('event', [fix('on')])
/** Whether a lot has become a contest worth getting excited about. */
const big = (price: number, base: number, bids: number) => price >= 800 || bids >= 14 || (price >= 300 && price >= base * 4)

/** Every clip to record, as id and words. scripts/commentary uses this, so recordings and code cannot drift apart. */
export function script(players: PlayerInfo[]): Record<string, string> {
  const out: Record<string, string> = { ...FIXED }
  for (const t of TEAM_IDS) for (const k in TEAM) out[`${k}.${t}`] = TEAM[k]!(t)
  for (const l of prices(players)) out[`c.${l}`] = out[`h.${l}`] = out[`k.${l}`] = spokenMoney(l) + '!'
  for (let c = 1; c <= 40; c++) out[`cr.${c}`] = `${c} crore`
  for (let l = 5; l < 100; l += 5) out[`lk.${l}`] = `${l} lakh!`
  for (const p of players) { out[`i.${p.name}`] = introOf(p); out[`n.${p.name}`] = p.name + '!' }
  return out
}

function intro(v: View, c: Cast): Line { const p = c.info[v.lot!.pid]!; return line('intro', [{ clip: `i.${p.name}`, text: introOf(p) }], { brief: [name(p)] }) }
/** Said the moment bidding opens. The first bid cuts it short. */
function opening(v: View, c: Cast): Line {
  const l = v.lot!, base = amount(c.info[l.pid]!.base, 'c', 350)
  if (v.accel.stage === 'live' && v.accel.cursor === 1) return line('open', [fix('accel', 250), base], { brief: [base], heat: 1 })
  return line('open', [some('base', ['base0', 'base1', 'base2', 'base3']), base, some('who', ['who0', 'who1', 'who2', 'who3', 'who4'])], { brief: [base] })
}
/** The first bid on a player. Any team can get any of these, and neighbouring players never get the same one. */
export const OPENERS = ['op0', 'op1', 'op2', 'op3', 'op4']
const MARKS = [500, 1000, 1500, 2000, 2500, 3000]
function bid(prev: View, v: View, c: Cast, heat: Heat): Line {
  const l = v.lot!, t = l.leader!, hot = big(l.price, c.info[l.pid]!.base, l.bidCount), before = prev.lot?.no === l.no ? prev.lot.price : 0, mark = MARKS.findLast(m => before < m && l.price >= m)
  const rival = l.bids.findLast(b => b.team !== t)?.team, chase = rival && !l.passed.includes(rival) ? [team('bk', rival)] : []
  if (l.bidCount === 1) {
    const late = l.bids.at(-1)?.late, price = amount(l.price, late || hot ? 'h' : 'c'), first = [team(vary('opener', OPENERS), t, 120), price]
    return line('bid', [...(late ? [some('late', ['late0', 'late1', 'late2', 'late3'], 90)] : []), ...first], { heat: late || hot ? 1 : 0, brief: first, then: mark ? [fix(`past${mark}`)] : [some('more', ['more0', 'more1', 'more2', 'more3'])] })
  }
  // A bid during the closing calls stops the hammer, so the surprise comes first and then the team and price.
  if (l.bids.at(-1)?.late) return line('bid', [some('late', ['late0', 'late1', 'late2', 'late3'], 90), team('at', t), amount(l.price, 'h')], { heat: 1, brief: [team('at', t), amount(l.price, 'k')], then: mark ? [fix(`past${mark}`)] : undefined })
  // At full pace the call is shortest: "55 lakh, to Lucknow. 60 lakh, to Delhi."
  if (heat === 2) { const k = amount(l.price, 'k'); return line('bid', vary('rapid', [0, 1, 2, 3]) % 2 ? [team('at', t), k] : [k, team(vary('rt', ['to', 'nk', 'to', 'wi']), t)], { heat, then: mark ? [fix(`past${mark}`)] : undefined }) }
  const price = amount(l.price, hot ? 'h' : 'c'), shape = vary('shape', heat ? ['at', 'to', 'nk', 'wi'] : ['at', 'ty', 'wi', 'nk', 'to'])
  const then = mark ? [fix(`past${mark}`)] : vary('then', [1, 2, 3]) === 1 ? undefined : vary('chase', [true, false, false]) && chase.length ? chase : [some('more', ['more0', 'more1', 'more2', 'more3'])]
  return line('bid', shape === 'at' ? [team('at', t), price] : shape === 'ty' ? [team('ty', t, 120), price] : [price, team(shape, t)], { heat: heat || (hot ? 1 : 0), then })
}
/** Hammer, a beat of suspense, then the buyer and the exact price from the recorded sale. */
function result(prev: View | null, v: View, c: Cast): Line {
  const r = v.last!, p = c.info[r.pid]!
  if (r.outcome === 'UNSOLD' || !r.team) return line('result', [some('unsold', ['unsold0', 'unsold1'], 200), name(p)], { heat: 0 })
  const bids = prev?.lot?.no === r.lot ? prev.lot.bidCount : 0, hot = big(r.price, p.base, bids), price = amount(r.price, hot ? 'h' : 'c', 250), hammer = some('sold', ['sold0', 'sold1', 'sold0', 'sold2', 'sold3'], 420), cheer = !hot && (hammer.clip === 'sold1' || hammer.clip === 'sold2')
  const lead = hot ? some('whop', ['whop0', 'whop1', 'whop2', 'whop0']) : r.price === p.base ? fix('just') : some('fin', ['fin0', 'fin1', 'fin2'])
  return line('result', [hammer, team(vary('buyer', ['fa', 'fb']), r.team, 220), ...(cheer ? [] : [lead]), price, ...(cheer ? [team('cg', r.team)] : [])], { heat: hot ? 1 : 0, brief: [fix('sold1', 100), team('fa', r.team), price] })
}

/** Lines for the step from one view to the next. Several bids between two views become one line for the latest price. */
export function commentate(prev: View | null, v: View, c: Cast, heat: Heat = 0): Line[] {
  const out: Line[] = [], l = v.lot, fresh = !!l && prev?.lot?.no !== l.no
  if (v.core.phase === 'open' && l) {
    if (fresh && (v.core.intro || prev)) out.push(intro(v, c))
    else if (l.bidCount === 0 && prev?.core.intro && !v.core.intro) out.push(opening(v, c))
    if (l.leader && l.bidCount > (fresh ? 0 : prev!.lot!.bidCount)) out.push(bid(prev ?? v, v, c, heat))
    else if (!fresh) {
      const seen = prev!.log.at(-1)?.n ?? 0, bidders = new Set(v.log.filter(e => e.lot === l.no && e.kind === 'bid').map(e => e.team))
      // Teams that never bid leave quietly unless a person made the call.
      const gone = v.log.filter(e => e.n > seen && e.lot === l.no && e.kind === 'pass' && (bidders.has(e.team) || v.teams[e.team!].controller === 'human')).map(e => e.team!)
      if (gone.length) out.push(line('pass', gone.map(t => ({ clip: `out.${t}`, text: TEAM.out!(t) }))))
    }
  }
  if (v.last && (prev?.last?.lot !== v.last.lot || prev.last.outcome !== v.last.outcome)) out.push(result(prev, v, c))
  if (prev && prev.core.phase !== v.core.phase) {
    if (v.core.phase === 'prep') out.push(line('event', [fix('prep')]))
    if (v.core.phase === 'ended') out.push(line('event', [fix('end')]))
  }
  return out
}
export type Cue = 'any' | 'hold' | 'once' | 'twice' | 'last'
/**
 * What to say as the countdown runs, as milliseconds left. Every bid restarts the countdown, so reaching a cue means nobody has
 * bid since. The room is always asked for more bids first. The closing calls are spaced wide for suspense, and the last one ends
 * just as the hammer falls.
 */
export function cues(total: number, speed = 1): [number, Cue][] {
  const close = (a: number, b: number, c: number): [number, Cue][] => [[a, 'once'], [b, 'twice'], [c, 'last']]
  if (speed > 1) return total >= 25_000 ? [[18_500, 'any'], ...close(11_000, 7400, 3700)] : []
  const end = close(...closingAt(total))
  return total >= 25_000 ? [[24_000, 'any'], [18_000, 'any'], [12_000, 'hold'], ...end] : [[total >= 14_000 ? 11_000 : total >= 9000 ? 7000 : 4300, 'any'], ...end]
}
export function closing(v: View, cue: Cue, c: Cast): Line | null {
  const l = v.lot; if (!l || v.core.phase !== 'open' || v.core.paused || v.core.intro) return null
  const t = l.leader, p = c.info[l.pid]!, warn = (parts: Part[], heat: Heat = 0) => line('warn', parts, { heat, brief: parts.slice(-1) }), tight = l.total < 14_000
  if (!t) return warn(cue === 'once' ? [some('once', ['once0', 'once1'])] : cue === 'twice' ? [some('twice', ['twice0', 'twice1'])] : cue === 'last' ? [tight ? fix('last0') : some('lastu', ['lastu', 'last2', 'last0'])] : cue === 'hold' ? [name(p, 200), some('first', ['first0', 'first1', 'first2', 'first4'])] : [some('first', ['first0', 'first1', 'first2', ...(tight ? [] : ['first3', 'first4'])])])
  const price = amount(l.price, big(l.price, p.base, l.bidCount) ? 'h' : 'c', 200)
  if (cue === 'any') return warn([vary('ask', [0, 1, 2]) === 0 && !tight ? team('ah', t) : some('any', ['any0', 'any1', 'any5', 'any4', ...(tight ? [] : ['any2', 'any3'])])])
  if (cue === 'hold') return warn(vary('hold', [0, 1]) ? [team('st', t), price] : [name(p, 120), team('hw', t), price])
  if (cue === 'once') return warn([...(!tight && vary('op', [0, 1, 2]) === 0 ? [amount(l.price, 'c', 200)] : []), some('once', ['once0', 'once1', 'once2'])])
  if (cue === 'twice') return warn([some('twice', ['twice0', 'twice1', 'twice2'])])
  return warn([tight ? fix('last0') : some('last', ['last0', 'last1', 'last2', 'last3', 'last0'])])
}
