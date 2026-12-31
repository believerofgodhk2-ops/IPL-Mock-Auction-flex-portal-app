import type { Auction } from './engine.ts'
import { TEAM_IDS, type Accel, type Config, type Lot, type LogEntry, type Phase, type PlayerState, type Result, type RoleCode, type TeamId, type TeamState, type Up } from './types.ts'
import type { Closing } from './closing.ts'
import type { Say } from './caller.ts'
import { topGaps } from './ai.ts'

export interface TeamView extends TeamState { gaps: RoleCode[]; needs: Record<RoleCode, number> }
/** What a screen needs. Each top-level section is sent again only when it changes, which keeps live messages small. */
const tallyOf = (bids: { team: TeamId }[]) => { const n: Partial<Record<TeamId, number>> = {}; for (const b of bids) n[b.team] = (n[b.team] ?? 0) + 1; return n }
export interface View {
  config: Config
  core: { phase: Phase; /** The player is being introduced and nobody can bid yet. */ intro: boolean; paused: boolean; pauseReason: string; nav: number; set: string; next: number; startedWall: number; endedWall: number; /** Brought forward by the host, soonest first. `left` counts the players still waiting in a set. */ up?: (Up & { left?: number })[]; closing?: Closing; /** The opening welcome, while it is being spoken. */ welcome?: { picks: number[]; part: number } }
  lot: (Omit<Lot, 'remaining' | 'bids' | 'intro'> & { /** The team that has stopped to talk before it answers. */ thinking?: TeamId; bids: Omit<Lot['bids'][number], 'wall' | 'at'>[]; bidCount: number; /** How many times each team has bid on this player. */ tally: Partial<Record<TeamId, number>> }) | null
  clock: { remaining: number; total: number; running: boolean; intro: number }
  last: Omit<Result, 'bids'> | null
  teams: Record<TeamId, TeamView>
  players: Record<string, PlayerState>
  accel: Accel
  log: LogEntry[]
  /** The auctioneer's latest lines, oldest first. */ say: Say[]
}
const LOG_KEEP = 120, SAY_KEEP = 4
export function clockOf(a: Auction): View['clock'] {
  const l = a.s.lot
  return { remaining: a.s.phase === 'open' && l ? Math.round(l.remaining) : 0, total: l?.total ?? a.s.config.seconds * 1000, running: a.s.phase === 'open' && !a.s.paused, intro: a.s.phase === 'open' ? Math.round(l?.intro ?? 0) : 0 }
}
/** The seed would let someone work out AI ceilings, so shared rooms only reveal it once the auction is over. */
const publicConfig = (a: Auction): Config => (a.s.config.mode === 'single' || a.s.phase === 'ended' ? a.s.config : { ...a.s.config, seed: 0 })
export function makeView(a: Auction): View {
  const s = a.s, l = s.lot
  return structuredClone({
    config: publicConfig(a),
    core: { phase: s.phase, intro: s.phase === 'open' && !!l?.intro, paused: s.paused, pauseReason: s.pauseReason, nav: s.nav, set: s.sets[s.setIdx] ?? '', next: a.nextPrice(), startedWall: s.startedWall, endedWall: s.endedWall, ...(s.up?.length && { up: s.up.map(x => (x.set ? { ...x, left: s.order[x.set]!.filter(id => ['pending', 'skipped'].includes(s.players[id]!.status)).length } : { ...x })) }), ...(s.closing && { closing: s.closing }), ...(s.phase === 'welcome' && s.welcome && { welcome: { picks: s.welcome.picks, part: s.welcome.part } }) },
    lot: l && { no: l.no, ...(l.mark && { mark: l.mark }), pid: l.pid, round: l.round, set: l.set, price: l.price, leader: l.leader, total: l.total, passed: l.passed, bidCount: l.bids.length, tally: tallyOf(l.bids), ...(a.thinking() && { thinking: a.thinking()! }), bids: l.bids.slice(-6).map(b => ({ team: b.team, price: b.price, seq: b.seq, by: b.by, ...(b.late && { late: true }), ...(b.reason && { reason: b.reason }) })) },
    clock: clockOf(a),
    last: s.last && (({ bids: _b, ...r }) => r)(s.last),
    teams: Object.fromEntries(TEAM_IDS.map(t => { const n = a.needs(t); return [t, { ...s.teams[t], needs: n, gaps: topGaps(n) }] })) as Record<TeamId, TeamView>,
    players: s.players, accel: s.accel, log: s.log.slice(-LOG_KEEP), say: s.say ?? [],
  })
}

export type Patch = Partial<Omit<View, 'teams' | 'players' | 'log' | 'say'>> & { say?: Say[]; teams?: Partial<View['teams']>; players?: Partial<View['players']>; log?: LogEntry[] }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function diff(prev: View, next: View): Patch | null {
  const p: Patch = {}
  for (const k of ['config', 'core', 'lot', 'last', 'accel'] as const) if (!same(prev[k], next[k])) (p as Record<string, unknown>)[k] = next[k]
  for (const k of ['teams', 'players'] as const) {
    const a = prev[k] as Record<string, unknown>, b = next[k] as Record<string, unknown>, d: Record<string, unknown> = {}
    for (const id in b) if (!same(a[id], b[id])) d[id] = b[id]
    if (Object.keys(d).length) (p as Record<string, unknown>)[k] = d
  }
  const seen = prev.log.at(-1)?.n ?? 0, fresh = next.log.filter(e => e.n > seen)
  if (fresh.length) p.log = fresh
  const heard = prev.say.at(-1)?.n ?? 0, lines = next.say.filter(x => x.n > heard); if (lines.length) p.say = lines
  if (!Object.keys(p).length) return null
  p.clock = next.clock
  return p
}
export function applyPatch(v: View, p: Patch): View {
  const { teams, players, log, say, ...rest } = p
  return { ...v, ...rest, teams: teams ? { ...v.teams, ...(teams as View['teams']) } : v.teams, players: players ? { ...v.players, ...(players as View['players']) } : v.players, log: log ? [...v.log, ...log].slice(-LOG_KEEP) : v.log, say: say ? [...v.say, ...say].slice(-SAY_KEEP) : v.say }
}
export interface Records { config: Config; results: Result[]; audit: { n: number; wall: number; actor: string; action: string; detail: string }[]; startedWall: number; endedWall: number; quit: boolean; closing?: Closing }
export const recordsOf = (a: Auction): Records => structuredClone({ config: publicConfig(a), results: a.s.results, audit: a.s.audit, startedWall: a.s.startedWall, endedWall: a.s.endedWall, quit: a.s.quit, ...(a.s.closing && { closing: a.s.closing }) })
