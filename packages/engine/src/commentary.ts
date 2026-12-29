import { breath, closingAt, hash01, increment, MARKS } from './rules.ts'
import { CLOSINGS, ENDINGS, hardLuck, namedShort, type Closing } from './closing.ts'
import { WELCOME, welcomeClip } from './welcome.ts'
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
export type LineKind = 'intro' | 'open' | 'bid' | 'pass' | 'warn' | 'result' | 'event' | 'welcome'
export interface Part { clip: string; text: string; pause?: number }
export interface Line { kind: LineKind; heat: Heat; text: string; parts: Part[]; /** Shorter version for 4x playback. */ brief: Part[]; then?: Part[]; /** `then` follows straight on, because the room is drawing breath. */ soon?: boolean; /** Spoken in full at any playback speed. */ always?: boolean }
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
  if ((l.kind === 'intro' || l.kind === 'result') && parts.some(p => !find(p, clips))) return { clips: [], rate, ms: 600 + parts.reduce((n, p) => n + p.text.length, 0) * 65 } // an uploaded player: the device reads the name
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
const the = (t: TeamId) => (t === 'RCB' ? '' : 'the ') + FULL[t]
const FIXED: Record<string, string> = {
  on: 'Commentary on!', accel: 'The acceleration round is under way!', prep: 'The regular sets are paused. Franchises can now nominate players for the acceleration round.',
  // Where a player comes in his set, said before the introduction.
  sf0: 'Now, in this set, he is the first player.', sf1: 'Here comes the first player of the set!', sf2: 'A new set begins, and this is our first name.', sf3: 'We open this set with our first player.', sf4: 'First up, in this set.',
  sl0: 'And this is the last player of the set.', sl1: 'Here comes the last name in this set!', sl2: 'We close this set with one more player.', sl3: 'Just one left in this set, and here he is.', sl4: 'Last one, for this set.',
  so0: 'Only one player in this set, and here he is.', so1: 'A set with just one name.', so2: 'One player makes up this whole set.', so3: 'This set has a single player.',
  sz0: 'We now move to the final set of the auction!', sz1: 'Here it is, the final set!', sz2: 'Only one set remains, and it starts now!', sz3: 'We have reached the last set of the auction!', sz4: 'One last set to go, everyone!',
  ...Object.fromEntries(WELCOME.flatMap((v, i) => v.map((x, n) => [welcomeClip(i, n), x]))),
  ...Object.fromEntries(ENDINGS.map((x, i) => [`end${i}`, x])), ...Object.fromEntries((['full', 'short', 'open'] as const).flatMap(k => CLOSINGS[k].map((x, i) => [`z${k}${i}`, x]))),
  late0: 'Hold on! A new bid!', late1: 'Wait, wait! A late bid!', late2: 'Oh! Just in time!', late3: 'Not done yet!',
  base0: "And let's open at", base1: 'Starting bid,', base2: 'Do we have an opening bid, at', base3: 'We start at',
  who0: "Who'll start me off?", who1: 'Would any team like to raise a paddle?', who2: 'Where shall we start?', who3: 'Looking around, to see if any team would like to jump in.', who4: 'Who wants him?',
  any0: 'Any other bids?', any1: 'Any other bids, anyone?', any2: 'Do we have any other team coming in?', any3: 'Looking around the room, making sure nobody else is coming in.', any4: 'Are we all through?', any5: 'Anybody else?',
  first0: 'Any bids?', first1: 'Any paddle going up?', first2: 'Any team coming in?', first3: 'Looking around the room, for an opening bid.', first4: 'No bids in the room at all?',
  more0: 'Anybody else?', more1: 'Come on, one more?', more2: 'Any advance?', more3: 'Do we have another bid?',
  once0: 'Going once…', once1: 'Going once…', once2: 'So, going once…', twice0: 'Going twice…', twice1: 'Going twice…', twice2: 'And, going twice…',
  last0: 'Going thrice…', last1: 'All done? All through?', last2: 'Last chance…', last3: 'We will sell, if everybody is sure…', lastu: 'No? Last chance…',
  sold0: 'And the player is SOLD!', sold1: 'SOLD!', sold2: 'And, SOLD!', sold3: 'The hammer comes down, SOLD!',
  sold4: 'Bang goes the hammer, and he is SOLD!', sold5: 'That is the final call, and he is SOLD!', sold6: 'No more bids, the deal is done! SOLD!', sold7: 'We have a winner! SOLD!', sold8: 'The wait is over, and he is SOLD!',
  unsold0: 'Unsold!', unsold1: 'And the player goes unsold.', unsold2: 'The paddles stay down, and he goes unsold.', unsold3: 'Not today, I am afraid. He remains unsold.', unsold4: 'Nobody comes in for him, so he goes unsold.', unsold5: 'We have no takers this time. Unsold!', unsold6: 'The hammer falls without a buyer. He is unsold.',
  whop0: 'At a whopping', whop1: 'For a massive', whop2: 'For an incredible', fin0: 'The final price,', fin1: 'At a price of', fin2: 'For', just: 'At the base price of',
  war0: 'This is a bidding war!', war1: 'What a contest!', war2: 'Neither side is backing down!', war3: 'The paddles are flying!', war4: 'The pressure is on!', war5: 'Nobody wants to lose him!', war6: 'It is getting hot in here!', many0: 'So many teams in for him!', many1: 'Everybody wants him!',
  now0: 'Now or never!', now1: 'Speak now!', now2: 'Final chance!', now3: 'Any regrets?', none0: 'Nobody for him?', none1: 'No takers?', none2: 'Surely, somebody?',
  past500: 'We are past five crore!', past1000: 'Ten crore! We are past ten crore!', past1500: 'Past fifteen crore! Wow!', past2000: 'Twenty crore! This is incredible!', past2500: 'Past twenty-five crore! Unbelievable!', past3000: 'Past thirty crore! I have never seen anything like it!',
}
/** Lines that carry a team. Every team has a recording of each. */
const TEAM: Record<string, (t: TeamId) => string> = {
  at: t => `${SHORT[t]} at`, to: t => `to ${SHORT[t]}!`, wi: t => `with ${SHORT[t]}!`, nk: t => `${NICK[t]}!`, ty: t => `Thank you, ${SHORT[t]}!`, bk: t => `Coming back, ${SHORT[t]}?`,
  ah: t => `Anybody else coming in, ahead of ${SHORT[t]}?`, st: t => `It will stay with ${NICK[t]} so far, at`, hw: t => `with ${NICK[t]}, at`, out: t => `${SHORT[t]} is out!`,
  fa: t => `${FULL[t]}!`, fb: t => `To ${t === 'RCB' ? '' : 'the '}${FULL[t]}!`, cg: t => `Congratulations to ${t === 'RCB' ? '' : 'the '}${FULL[t]}!`,
  // Where a sold player is going, said after his name.
  ht0: t => `He is heading to ${the(t)}!`, ht1: t => `He has a new home, with ${the(t)}!`, ht2: t => `He will wear the colours of ${the(t)}!`, ht3: t => `${the(t).replace(/^the/, 'The')} have got their man!`, ht4: t => `Welcome to ${the(t)}!`,
  // A table that has stopped to talk, and what it does next.
  th0: t => `${SHORT[t]} is thinking…`, th1: t => `The ${SHORT[t]} table is talking it over…`, th2: t => `${SHORT[t]} needs a moment…`, th3: t => `Big decision here, for ${SHORT[t]}…`, tk0: t => `Take your time, ${SHORT[t]}.`, tk1: t => `What do you say, ${SHORT[t]}?`, bi: t => `${SHORT[t]} is back in, at`,
  // Persistence, newcomers, last-minute bids, and a kind word for the team that loses.
  ps0: t => `${SHORT[t]} will not give up!`, ps1: t => `What persistence, from ${SHORT[t]}!`, ps2: t => `${SHORT[t]} really wants him!`, en0: t => `And now ${SHORT[t]} joins in, at`, en1: t => `A new paddle! ${SHORT[t]}, at`,
  ln0: t => `${SHORT[t]} comes in late, at`, ln1: t => `${SHORT[t]} was waiting for that, at`, lb0: t => `${SHORT[t]} is not done, at`, lb1: t => `${SHORT[t]} comes back, at`, gd0: t => `Well fought, ${SHORT[t]}!`, gd1: t => `A brave effort, from ${SHORT[t]}!`,
  va: t => `It's ${SHORT[t]},`, vb: t => `against ${SHORT[t]}!`, su0: t => `Sure, ${SHORT[t]}?`, su1: t => `Last look, ${SHORT[t]}?`, su2: t => `${SHORT[t]}? No?`, ld0: t => `Nearly yours, ${SHORT[t]}!`, ld1: t => `So close, ${SHORT[t]}!`,
  hl: t => hardLuck(SHORT[t]),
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
const PEOPLE: Record<string, string> = { India: 'Indian', 'South Africa': 'South African', England: 'English', 'West Indies': 'West Indian', 'Sri Lanka': 'Sri Lankan', Australia: 'Australian', Afghanistan: 'Afghan', Bangladesh: 'Bangladeshi', USA: 'American', Zimbabwe: 'Zimbabwean', Ireland: 'Irish', Scotland: 'Scottish', Netherlands: 'Dutch', Nepal: 'Nepali', Namibia: 'Namibian', Canada: 'Canadian', Oman: 'Omani', Pakistan: 'Pakistani', Italy: 'Italian' }
/** "Incoming Mayank Agarwal, capped Indian right-handed batsman." Countries without an everyday adjective, like New Zealand, keep their name. */
export const introOf = (p: PlayerInfo) => `Incoming ${p.name}, ${p.capped ? 'capped' : 'uncapped'} ${PEOPLE[p.country] ?? p.country} ${spokenRole(p)}.`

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

/** First, last and final-set lines come before the introduction. The engine gives these lots more time (`introTime`). */
function intro(v: View, c: Cast): Line {
  const p = c.info[v.lot!.pid]!, m = v.lot!.mark, own: Part = { clip: `i.${p.name}`, text: introOf(p) }
  const lead = [...(m?.final ? [some('sz', ['sz0', 'sz1', 'sz2', 'sz3', 'sz4'], 220)] : []), ...(m?.first && m.last ? [some('so', ['so0', 'so1', 'so2', 'so3'], 180)] : m?.first ? [some('sf', ['sf0', 'sf1', 'sf2', 'sf3', 'sf4'], 180)] : m?.last ? [some('sl', ['sl0', 'sl1', 'sl2', 'sl3', 'sl4'], 180)] : [])]
  return line('intro', [...lead, own], { brief: v.config.speed > 4 ? [...lead, own] : [name(p)] })
}
const goodbye = (x: Closing): Part[] => [fix(`end${x.end}`, 450), fix(`z${x.kind}${x.say}`, 300), ...namedShort(x).map(t => team('hl', t))]
/** The closing message in words, for the results page. */
export const closingText = (x: Closing) => goodbye(x).map(p => p.text).join(' ')
/** Said the moment bidding opens. The first bid cuts it short. */
function opening(v: View, c: Cast): Line {
  const l = v.lot!, base = amount(c.info[l.pid]!.base, 'c', 350)
  if (v.accel.stage === 'live' && v.accel.cursor === 1) return line('open', [fix('accel', 250), base], { brief: [base], heat: 1 })
  return line('open', [some('base', ['base0', 'base1', 'base2', 'base3']), base, some('who', ['who0', 'who1', 'who2', 'who3', 'who4'])], { brief: [base] })
}
/** The first bid on a player. Any team can get any of these, and neighbouring players never get the same one. */
export const OPENERS = ['op0', 'op1', 'op2', 'op3', 'op4']
/** How a contest stands: who the two sides are, how often this team has bid, and how many teams are in it. */
const contest = (l: NonNullable<View['lot']>, t: TeamId) => { const recent = l.bids.map(b => b.team), sides = new Set(recent); return { mine: l.tally[t] ?? 0, teams: Object.keys(l.tally).length, rival: recent.findLast(x => x !== t), duel: recent.length >= 5 && sides.size === 2 } }
/** What she adds after a call, if the price stands long enough: the state of the fight, and the team that is working hardest for it. */
function remark(l: NonNullable<View['lot']>, t: TeamId): Part[] | undefined {
  const { mine, teams, rival, duel } = contest(l, t), o: string[] = []
  if (l.bidCount >= 6) o.push('war', 'war'); if (duel && rival) o.push('duel'); if (mine >= 4) o.push('praise'); if (teams >= 4) o.push('many')
  if (!o.length) return
  const x = vary('remark', [...new Set(o)])
  return x === 'war' ? [some('war', ['war0', 'war1', 'war2', 'war3', 'war4', 'war5', 'war6'].filter(w => w !== 'war2' || duel))] : x === 'duel' ? [team('va', t), team('vb', rival!)] : x === 'praise' ? [team(vary('praise', ['ps0', 'ps1', 'ps2']), t)] : [some('many', ['many0', 'many1'])]
}
function bid(prev: View, v: View, c: Cast, heat: Heat): Line {
  const l = v.lot!, t = l.leader!, hot = big(l.price, c.info[l.pid]!.base, l.bidCount), before = prev.lot?.no === l.no ? prev.lot.price : 0, mark = MARKS.findLast(m => before < m && l.price >= m)
  const rival = l.bids.findLast(b => b.team !== t)?.team, chase = rival && !l.passed.includes(rival) ? [team('bk', rival)] : []
  if (l.bidCount === 1) {
    const late = l.bids.at(-1)?.late, price = amount(l.price, late || hot ? 'h' : 'c'), first = [team(vary('opener', OPENERS), t, 120), price]
    return line('bid', [...(late ? [some('late', ['late0', 'late1', 'late2', 'late3'], 90)] : []), ...first], { heat: late || hot ? 1 : 0, brief: first, then: mark ? [fix(`past${mark}`)] : [some('more', ['more0', 'more1', 'more2', 'more3'])] })
  }
  // The team that was just outbid has stopped to talk, so the room is told what everybody is waiting for.
  const pause = breath(l.no, l.bidCount, l.bids.at(-2)?.price ?? 0, l.price), soon = pause && { soon: true }, stopped = l.thinking && l.thinking !== t ? [team(vary('think', ['th0', 'th1', 'th2', 'th0', 'th3']), l.thinking)] : undefined, back = prev.lot?.no === l.no && prev.lot.thinking === t, side = contest(l, t)
  // A bid during the closing calls stops the hammer, so the surprise comes first and then the team and price.
  if (l.bids.at(-1)?.late) return line('bid', [some('late', ['late0', 'late1', 'late2', 'late3'], 90), team(side.mine > 1 ? vary('lateback', ['lb0', 'lb1']) : vary('latenew', ['ln0', 'ln1']), t), amount(l.price, 'h')], { heat: 1, brief: [team('at', t), amount(l.price, 'k')], then: mark ? [fix(`past${mark}`)] : stopped ?? (side.mine > 1 ? [team(vary('praise', ['ps0', 'ps1', 'ps2']), t)] : undefined) })
  // At full pace the call is shortest: "55 lakh, to Lucknow. 60 lakh, to Delhi."
  if (heat === 2) { const k = amount(l.price, 'k'); return line('bid', vary('rapid', [0, 1, 2, 3]) % 2 ? [team('at', t), k] : [k, team(vary('rt', ['to', 'nk', 'to', 'wi']), t)], { heat, then: mark ? [fix(`past${mark}`)] : stopped ?? remark(l, t), ...soon }) }
  const price = amount(l.price, hot ? 'h' : 'c'), shape = vary('shape', heat ? ['at', 'to', 'nk', 'wi'] : ['at', 'ty', 'wi', 'nk', 'to'])
  const follow = (): Part[] | undefined => {
    if (mark) return [fix(`past${mark}`)]
    if (stopped) return stopped
    if (back && side.mine > 2) return [team(vary('praise', ['ps0', 'ps1', 'ps2']), t)]
    const more = pause || heat || vary('fight', [1, 2]) === 1 ? remark(l, t) : undefined; if (more) return more
    if (vary('then', [1, 2, 3]) === 1) return
    return vary('chase', [true, false, false]) && chase.length ? chase : [some('more', ['more0', 'more1', 'more2', 'more3'])]
  }
  const then = follow()
  // A return after a long think, and a team joining a contest, are moments of their own.
  if (back) return line('bid', [team('bi', t), price], { heat: heat || (hot ? 1 : 0), brief: [team('at', t), price], then, ...soon })
  if (side.mine === 1 && l.bidCount > 3) return line('bid', [team(vary('enter', ['en0', 'en1']), t), price], { heat: heat || (hot ? 1 : 0), brief: [team('at', t), price], then, ...soon })
  return line('bid', shape === 'at' ? [team('at', t), price] : shape === 'ty' ? [team('ty', t, 120), price] : [price, team(shape, t)], { heat: heat || (hot ? 1 : 0), then, ...soon })
}
/** Every way to announce a sale and a player left without a buyer. */
export const SALES = ['sold0', 'sold1', 'sold2', 'sold3', 'sold4', 'sold5', 'sold6', 'sold7', 'sold8']
export const NO_SALES = ['unsold0', 'unsold1', 'unsold2', 'unsold3', 'unsold4', 'unsold5', 'unsold6']
/** Hammer, a beat of suspense, then always the player, the buyer and the exact price from the recorded sale. */
function result(prev: View | null, v: View, c: Cast): Line {
  const r = v.last!, p = c.info[r.pid]!, who = (pause?: number): Part => ({ ...name(p, pause), text: `${p.name}!` }), bids = prev?.lot?.no === r.lot ? prev.lot.bidCount : 0
  // The host can pass over a player who has bids, so lines about an empty room are kept for when nobody bid.
  if (r.outcome === 'UNSOLD' || !r.team) { const how = vary('unsold', bids ? ['unsold0', 'unsold1', 'unsold3'] : NO_SALES); return line('result', how === 'unsold3' ? [who(260), fix(how)] : [fix(how, 260), who()], { brief: [fix('unsold0', 100), who()] }) }
  const hot = big(r.price, p.base, bids), price = amount(r.price, hot ? 'h' : 'c', 250), hammer = some('sold', SALES, 420), n = Number(hammer.clip.slice(4)), cheer = !hot && (hammer.clip === 'sold1' || hammer.clip === 'sold2')
  const lead = hot ? some('whop', ['whop0', 'whop1', 'whop2', 'whop0']) : r.price === p.base ? fix('just') : some('fin', ['fin0', 'fin1', 'fin2'])
  return line('result', [hammer, who(180), team(n > 3 ? `ht${n - 4}` : vary('buyer', ['fa', 'fb']), r.team, 220), ...(cheer ? [] : [lead]), price, ...(cheer ? [team('cg', r.team)] : [])], { heat: hot ? 1 : 0, brief: [fix('sold1', 100), who(60), team('fa', r.team), price] })
}

/** The passage of the opening welcome that is due now. */
export const greeting = (v: View): Line | null => { const w = v.core.welcome; return w ? line('welcome', [fix(welcomeClip(w.part, w.picks[w.part]!))], { heat: 1, always: true }) : null }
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
      if (gone.length) out.push(line('pass', gone.flatMap(t => [team('out', t), ...(gone.length === 1 && (l.tally[t] ?? 0) >= 4 ? [team(vary('brave', ['gd0', 'gd1']), t)] : [])])))
    }
  }
  if (v.last && (prev?.last?.lot !== v.last.lot || prev.last.outcome !== v.last.outcome)) out.push(result(prev, v, c))
  if (prev && v.core.welcome && prev.core.welcome?.part !== v.core.welcome.part) out.push(greeting(v)!)
  if (prev && prev.core.phase !== v.core.phase) {
    if (v.core.phase === 'prep') out.push(line('event', [fix('prep')]))
    if (v.core.phase === 'ended' && v.core.closing) out.push(line('event', goodbye(v.core.closing), { always: true }))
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
  // Who the room is waiting for: a table that has stopped to talk, or a person who was just outbid and has not passed.
  const rival = l.bids.findLast(b => b.team !== t)?.team, waits = l.thinking ?? (rival && v.teams[rival].controller === 'human' && !l.passed.includes(rival) ? rival : undefined), room = !tight
  if (!t) return warn(cue === 'once' ? [some('once', ['once0', 'once1']), ...(room ? [some('none', ['none0', 'none1', 'none2'])] : [])] : cue === 'twice' ? [some('twice', ['twice0', 'twice1']), ...(room ? [some('now', ['now0', 'now1', 'now2'])] : [])] : cue === 'last' ? [tight ? fix('last0') : some('lastu', ['lastu', 'last2', 'last0'])] : cue === 'hold' ? [name(p, 200), some('first', ['first0', 'first1', 'first2', 'first4'])] : [some('first', ['first0', 'first1', 'first2', ...(tight ? [] : ['first3', 'first4'])])])
  const price = amount(l.price, big(l.price, p.base, l.bidCount) ? 'h' : 'c', 200)
  // The auctioneer turns to the team everyone is waiting for and builds the pressure.
  if (waits && cue === 'any' && (l.thinking || vary('ask-person', [0, 1]))) { const how = vary('press', ['th', 'bk', 'tk', 'name']); return warn(how === 'th' ? [team(vary('think', ['th0', 'th1', 'th2', 'th3']), waits)] : how === 'tk' ? [team(vary('take', ['tk0', 'tk1']), waits)] : how === 'name' && room ? [name(p, 150), team('bk', waits)] : [team('bk', waits)]) }
  if (l.thinking && cue === 'hold') return warn([team('st', t), price, team(vary('nudge', ['bk', 'tk1']), l.thinking)])
  if (cue === 'any') return warn([vary('ask', [0, 1, 2]) === 0 && !tight ? team('ah', t) : some('any', ['any0', 'any1', 'any5', 'any4', ...(tight ? [] : ['any2', 'any3'])])])
  if (cue === 'hold') return warn(vary('hold', [0, 1]) ? [team('st', t), price] : [name(p, 120), team('hw', t), price])
  // "Going once" and "going twice" are always said. What follows is personal: a last look at the team that dropped out, or a word to the leader.
  // Everything ends before the next call, so the longest takes only get the shortest remarks (a test measures every pairing).
  const call = (g: 'once' | 'twice'): Part[] => {
    if (l.total < 9000) return [fix(g === 'once' ? 'once0' : 'twice1')] // one second between calls, so only the shortest takes fit
    const said = some(g, [`${g}0`, `${g}1`, `${g}2`], tight ? undefined : 120); if (tight) return [said]
    const kind = l.total < 25_000 || said.clip.endsWith('2') ? 'all' : (rival ? vary('aside', ['them', 'us', 'all', 'them2']) : vary('aside1', ['us', 'all'])).replace(/2$/, '')
    return [said, kind === 'them' ? team(vary('sure', ['su0', 'su1', 'su2']), rival!) : kind === 'us' ? team(vary('near', ['ld0', 'ld1']), t) : some('now', ['now0', 'now1', 'now2', 'now3'])]
  }
  if (cue === 'once' || cue === 'twice') return warn(call(cue))
  return warn([tight ? fix('last0') : some('last', ['last0', 'last1', 'last2', 'last3', 'last0'])])
}
