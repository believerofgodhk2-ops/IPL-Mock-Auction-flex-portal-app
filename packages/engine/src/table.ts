import { closingAt, money, nextRandom } from './rules.ts'
import type { Scout } from './ai.ts'
import { ROLE_NAMES, type AiPlan, type AuctionState, type Franchise, type PlayerInfo, type RoleCode, type TeamId } from './types.ts'

/** How a franchise's table behaves: its temperament, its attitude to money, and how long it takes to make up its mind. */
export interface Temper { /** Thinking time, 1 = average. */ patience: number; /** Likes the last-second bid, 0 to 1. */ snipe: number; /** Pushes a rival's price up on players it could live without. */ bluff: number; /** Goes past its limit when it matters. */ nerve: number }
export const temper = (f: Franchise): Temper => ({ patience: 1, snipe: 0.3, bluff: 0.1, nerve: 0.4, ...f.temper })

export type Stance = 'attack' | 'balanced' | 'careful'
/**
 * Money per open place against the rest of the room, and how much of the purse is gone. A rich table chases, a spent one protects
 * what is left. It is worked out again before every decision, so one big signing changes how a team behaves on the next player.
 */
export function stance(s: AuctionState, sc: Scout, team: TeamId): Stance {
  const t = s.teams[team]; if (t.slots <= 0) return 'careful'
  let purse = 0, slots = 0; for (const x of Object.values(s.teams)) { purse += x.purse; slots += x.slots }
  const each = t.purse / t.slots, room = purse / Math.max(1, slots), left = t.purse / Math.max(1, t.startPurse)
  if (each < sc.median * 5 || each < room * 0.45 || (left < 0.35 && each < room)) return 'careful'
  return each > room * 1.1 && left > 0.45 ? 'attack' : 'balanced'
}
/** The most a team may ever pay now: every other open place keeps at least the cheapest base price still to come. No bid breaks this. */
export function spendCap(s: AuctionState, sc: Scout, team: TeamId): number {
  const t = s.teams[team]; if (t.slots <= 1) return t.purse
  let floor = Infinity; for (const id in s.players) { const st = s.players[id]!.status; if (st !== 'sold' && st !== 'live') floor = Math.min(floor, sc.info[id]!.base) }
  return floor === Infinity ? t.purse : t.purse - floor * (t.slots - 1)
}
/** The best retained player in this role, which decides whether a signing would be a first choice or cover. */
export const incumbent = (f: Franchise, role: RoleCode) => f.retained.filter(r => r.roles[0] === role).sort((a, b) => b.rating - a.rating)[0]

/** A player, or a price, that makes the whole room sit up. */
export const marquee = (sc: Scout, p: PlayerInfo, price = 0) => (sc.pct[p.id] ?? 0) > 0.94 || price >= Math.max(sc.median * 14, p.est * 1.1)

const scale = (s: AuctionState) => Math.min(1, s.lot!.total / 30_000)
/** Never quicker than the auctioneer can say "Mumbai at 8 crore 25". */
const least = (s: AuctionState) => Math.min(1600, s.lot!.total * 0.2)

/** Before the first bid. Stars are opened quickly by whoever wants them most; for the rest the room often looks around first. */
export function firstLook(s: AuctionState, sc: Scout, team: TeamId, p: PlayerInfo, max: number): number {
  const r = nextRandom(s), t = temper(sc.teams[team]), keen = Math.min(1, max / Math.max(1, p.base * 6)), mood = t.patience * (stance(s, sc, team) === 'careful' ? 1.35 : 1)
  return s.clock + (marquee(sc, p) ? 1000 + r * (7000 - 4000 * keen) : 1300 + r ** 1.3 * (12_500 - 6500 * keen)) * mood * scale(s)
}

/**
 * After every bid, when each table will next act. The team that has just been outbid answers first, so contests settle into two-team
 * duels as they do in a real room. The others wait and look for their moment, usually when one of the two stalls.
 */
export function think(s: AuctionState, sc: Scout, team: TeamId, plan: AiPlan, price: number, outbid: boolean): number {
  const near = price / Math.max(1, plan.max), t = temper(sc.teams[team]), r = nextRandom(s), slow = t.patience * (stance(s, sc, team) === 'careful' ? 1.25 : 1)
  const more = outbid ? (near < 0.55 ? r * r * 1500 : near < 0.8 ? 300 + r * 2900 : 1100 + r * 5600) : 2300 + r * (near > 0.8 ? 7500 : 5200)
  return s.clock + least(s) + more * slow * scale(s)
}

/** Whether the outbid table goes into a huddle before it answers, and for how long. 0 means it answers as usual. */
export function huddle(s: AuctionState, sc: Scout, team: TeamId, plan: AiPlan, price: number): number {
  const l = s.lot!, p = sc.info[l.pid]!, star = marquee(sc, p, price), seen = plan.talks ?? 0
  if (!plan.bids || seen >= (star ? 3 : 1)) return 0
  const last = plan.talkAt ?? 0, near = price / Math.max(1, plan.max), share = price / Math.max(1, s.teams[team].purse)
  // What makes a table stop: nearing its limit, a big slice of the purse, or a price that has jumped a crore mark since it last talked.
  const why = (near > 0.62 && last < 0.62) || (near > 0.92 && last < 0.92) ? 0.5 : star && share > 0.3 && !seen ? 0.5 : 0
  if (!why || nextRandom(s) > (star ? why : why * 0.2)) return 0
  plan.talkAt = near
  const long = (star ? 6500 + nextRandom(s) * 9500 : 4000 + nextRandom(s) * 4500) * temper(sc.teams[team]).patience * scale(s)
  // It always ends before "going once", so a pause is suspense and not an accident.
  return Math.max(least(s), Math.min(long, l.total - closingAt(l.total)[0] - 1200))
}
export function huddleText(s: AuctionState, sc: Scout, team: TeamId, price: number, need: RoleCode[]): string {
  const t = s.teams[team], role = sc.info[s.lot!.pid]!.roles[0] as RoleCode, want = need.includes(role) ? `${ROLE_NAMES[role].toLowerCase()} still needed` : 'squad already has cover'
  return `${team} stop to talk at ${money(price)}: ${money(t.purse)} left for ${t.slots} ${t.slots === 1 ? 'place' : 'places'}, ${want}`
}
/** What the table decides in the huddle: go again with a little more, carry on, or let him go. */
export function verdict(s: AuctionState, sc: Scout, team: TeamId, plan: AiPlan, price: number, need: number): 'push' | 'hold' | 'fold' {
  const t = temper(sc.teams[team]), mood = stance(s, sc, team), r = nextRandom(s), near = price / Math.max(1, plan.max)
  const push = near < 0.8 ? 0 : t.nerve * (0.25 + 0.6 * need) * (mood === 'attack' ? 1.25 : mood === 'careful' ? 0.3 : 0.9), fold = (near < 0.8 ? 0.04 : 0.16) * (1.3 - need) * (mood === 'careful' ? 1.7 : 1)
  return r < push ? 'push' : r > 1 - fold ? 'fold' : 'hold'
}
