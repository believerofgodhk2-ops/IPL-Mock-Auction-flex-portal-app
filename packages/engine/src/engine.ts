import { briefing, decide, makeScout, needs, openPlans, targets, topGaps, type Scout } from './ai.ts'
import { cannotAfford, closingAt, hash01, money, nextRandom, requiredBid, breath } from './rules.ts'
import { huddle, huddleText, spendCap, stance, temper, think, type Stance } from './table.ts'
import { closingOf } from './closing.ts'
import { PASSAGES, welcomeOk } from './welcome.ts'
import { ROLE_NAMES, TEAM_IDS, type Mark, type Actor, type AuctionState, type Config, type Controller, type Franchise, type Intent, type LogKind, type Outcome, type PlayerInfo, type Result, type RoleCode, type TeamId } from './types.ts'

/** The shortest a result stays up. The auctioneer holds it longer when the call takes longer (caller.ts). */
const RESULT_PAUSE = 6800
/** The auctioneer introduces each player before bidding opens. Recordings are made to fit inside this. */
export const INTRO = 4800
/** Time for one passage of the welcome. The auctioneer sets the exact time from the recording as she speaks it. */
const PASSAGE = 7500
/** Extra time before the introduction for each thing the auctioneer says about the set. Every recording fits (a test measures them). */
export const LEAD = { final: 3400, set: 2700 }
export const introTime = (m?: Mark) => INTRO + (m?.final ? LEAD.final : 0) + (m?.first || m?.last ? LEAD.set : 0)
/**
 * Share of lots in which one AI team may hold back for the closing calls. Some of those never get the chance (nobody else
 * wants the player, or the price runs away), so this is set higher
 * to give a late bid in about 40% of sales. Short countdowns see more by chance. A test checks the result.
 */
const LATE = (total: number) => (total >= 25_000 ? 0.98 : total >= 14_000 ? 0.98 : total >= 9000 ? 0.98 : 0.47)
const no = (error: string): Outcome => ({ ok: false, error })
const ask = (error: string): Outcome => ({ ok: false, error, confirm: true })
const OK: Outcome = { ok: true }
const HOST_ONLY = 'Only the host can do that.'
const by = (a: Actor) => `${a.auctioneer ? 'Auctioneer' : 'Host'} (${a.name})`

export interface PoolDef { players: PlayerInfo[]; sets: string[]; teams: Record<TeamId, Franchise> }

/**
 * The one auction engine. Single player runs it in the browser, multiplayer runs it on the server, and clients
 * never compute an outcome. State is plain JSON; time only moves through advance(), so a seed replays exactly.
 */
export class Auction {
  readonly scout: Scout
  /** Called after each lot is resolved, for persistence. */
  onResult?: (r: Result) => void

  readonly pool: PoolDef
  s: AuctionState
  private wall: () => number

  constructor(pool: PoolDef, s: AuctionState, wall: () => number = Date.now) {
    this.pool = pool; this.s = s; this.wall = wall
    this.scout = makeScout(pool.players, pool.teams)
  }

  static create(pool: PoolDef, config: Config, controllers: Partial<Record<TeamId, Controller>>, wall: () => number = Date.now) {
    const order: Record<string, string[]> = {}
    for (const c of pool.sets) order[c] = []
    for (const p of pool.players) (order[p.set] ??= []).push(p.id)
    const idle: Controller = config.wisher ? 'none' : 'ai'
    const s: AuctionState = {
      v: 1, config, phase: 'lobby', paused: false, pauseReason: '', clock: 0, seq: 0, nav: 1, rng: config.seed | 0,
      sets: Object.keys(order).filter(c => order[c]!.length), order, setIdx: 0,
      players: Object.fromEntries(pool.players.map(p => [p.id, { status: 'pending', team: null, price: 0, lot: 0 }])),
      teams: Object.fromEntries(TEAM_IDS.map(id => { const f = pool.teams[id]; return [id, { purse: f.purse, startPurse: f.purse, slots: f.slots, overseas: f.overseas, controller: controllers[id] ?? idle, signings: [] }] })) as unknown as AuctionState['teams'],
      lot: null, resultLeft: 0, last: null, lotNo: 0,
      accel: { stage: 'none', nominations: {}, decisions: {}, list: [], cursor: 0, savedAt: 0, retry: [] },
      results: [], audit: [], log: [], logN: 0, plans: {}, missed: {}, startedWall: 0, endedWall: 0, quit: false,
    }
    return new Auction(pool, s, wall)
  }

  info(pid: string) { return this.scout.info[pid]! }
  needs(team: TeamId) { return needs(this.s, this.scout, team) }
  briefing(team: TeamId) { return briefing(this.s, this.scout, team) }
  nextPrice() { const l = this.s.lot; return l ? requiredBid(this.info(l.pid).base, l.price, !!l.leader) : 0 }

  /** Seat changes, including mid-lot: a franchise handed to the AI joins the current lot with a fresh plan. */
  setController(team: TeamId, c: Controller) {
    const s = this.s
    if (s.teams[team].controller === c) return
    s.teams[team].controller = c
    delete s.plans[team]
    if (c === 'ai' && s.phase === 'open' && s.lot) { const plan = openPlans(s, this.scout, this.info(s.lot.pid))[team]; if (plan) { plan.nextAt += s.lot.intro ?? 0; s.plans[team] = plan } }
    this.log('info', `${team} is now ${c === 'human' ? 'played by a participant' : c === 'ai' ? 'played by the AI' : 'not bidding'}`, team)
  }
  pauseFor(reason: string) {
    const s = this.s
    if (s.paused || (s.phase !== 'open' && s.phase !== 'result' && s.phase !== 'welcome')) return
    s.paused = true; s.pauseReason = reason; this.log('info', reason); this.audit('Auction', 'Paused', reason)
  }

  // ---- records ----
  private log(kind: LogKind, text: string, team?: TeamId, lot?: number) { this.s.log.push({ n: ++this.s.logN, kind, text, wall: this.wall(), ...(team && { team }), ...(lot && { lot }) }); if (this.s.log.length > 4000) this.s.log.splice(0, 500) }
  audit(actor: string, action: string, detail = '') { this.s.audit.push({ n: this.s.audit.length + 1, wall: this.wall(), actor, action, detail }) }
  private host(a: Actor, action: string, detail = '') { this.audit(by(a), action, detail); this.log('host', (a.auctioneer ? `${by(a)}. ` : '') + (detail ? `${action}: ${detail}` : action)) }

  // ---- clock ----
  /** Move auction time forward. Steps are capped so a slow tick cannot let an AI bid after zero. */
  advance(ms: number) {
    let left = ms
    while (left > 0) {
      const { phase, paused } = this.s
      if (paused || (phase !== 'open' && phase !== 'result' && phase !== 'welcome')) return
      const dt = Math.min(left, 50)
      if (phase === 'welcome') { left -= dt; this.tickWelcome(dt); continue } // the auction's own clock has not started, so a replay is the same with or without it
      left -= dt; this.s.clock += dt
      if (phase === 'open') this.tickLot(dt)
      else if ((this.s.resultLeft -= dt) <= 0) this.openNext()
    }
  }
  private tickWelcome(dt: number) { const w = this.s.welcome; if (w && (w.left -= dt) > 0) return; if (w && w.part < PASSAGES - 1) { w.part++; w.left = PASSAGE } else this.openNext() }
  private tickLot(dt: number) {
    const l = this.s.lot!
    if (l.intro) { l.intro = Math.max(0, l.intro - dt); if (!l.intro) this.log('info', `Bidding is open on ${this.info(l.pid).name}`); return }
    l.remaining = Math.max(0, l.remaining - dt)
    if (l.remaining <= 0) return this.resolve(l.leader ? 'SOLD' : 'UNSOLD', l.leader, l.price, null)
    this.tickAi()
  }
  private tickAi() {
    const s = this.s, l = s.lot!
    let due: TeamId | null = null
    for (const id of TEAM_IDS) {
      const p = s.plans[id]
      if (!p || p.out || id === l.leader || s.teams[id].controller !== 'ai') continue
      if (p.lurk) { if (l.leader && l.remaining <= p.lurk) return this.strike(id); if (l.leader) continue }
      if (p.nextAt > s.clock) continue
      if (!due || p.nextAt < s.plans[due]!.nextAt) due = id
    }
    if (!due) return
    const plan = s.plans[due]!, price = this.nextPrice()
    if (this.mayLurk(due, price)) { delete plan.huddle; const [once, , last] = closingAt(l.total); plan.lurk = Math.round(last * 0.4 + nextRandom(s) ** 1.4 * (once - 600 - last * 0.4)); return }
    // Tempted, but nobody has bid yet: it says nothing for now.
    if (!l.leader && plan.tempt && this.lateLot() && l.remaining > closingAt(l.total)[0]) { plan.nextAt = s.clock + 1500; return }
    const move = decide(s, this.scout, due, price)
    if (move.kind === 'bid') { plan.bids++; this.placeBid(due, price, 'ai', move.reason) }
    else if (move.kind === 'withdraw') this.recordPass(due, move.text)
    else { // hesitates, but never past the hammer
      plan.nextAt = Math.min(think(s, this.scout, due, plan, price, true) + 2500, s.clock + Math.max(300, l.remaining - 1200))
      this.log('ai', `${due} hesitates at ${money(price)}`, due)
    }
  }

  /** How far past its limit a team goes to snatch a player at the last moment. Never into money its other places need. */
  private ceiling(team: TeamId) { const p = this.s.plans[team]!; return Math.min(spendCap(this.s, this.scout, team), p.bluff ? p.max : Math.max(p.max * (stance(this.s, this.scout, team) === 'careful' ? 1.1 : 1.14 + 0.2 * temper(this.scout.teams[team]).nerve), p.tempt ?? 0)) }
  /**
   * A team may go quiet, as real tables do, and wait for the hammer to rise. It is usually the last AI challenger. A born sniper that has
   * not bid yet also sits out a contest between others. It stays in, so nothing gives it away.
   */
  private mayLurk(team: TeamId, price: number) {
    const s = this.s, l = s.lot!, plan = s.plans[team]!
    if (!l.leader || plan.bluff || price > this.ceiling(team) || cannotAfford(s, team, this.info(l.pid), price)) return false
    if (l.bids.some(b => b.late) || TEAM_IDS.some(t => s.plans[t]?.lurk) || !this.lateLot()) return false
    const others = TEAM_IDS.filter(t => t !== team && t !== l.leader && s.plans[t] && !s.plans[t]!.out).length
    return !others || (!plan.bids && others <= 3 && price < plan.max * 0.5 && hash01(`snipe|${s.config.seed}|${l.no}|${team}`) < temper(this.scout.teams[team]).snipe * 1.3)
  }
  /** The table that has stopped to talk while everyone waits for its answer, for the screen and the auctioneer. */
  thinking(): TeamId | null { const s = this.s; return s.phase === 'open' && s.lot && !s.lot.intro ? TEAM_IDS.find(t => s.plans[t]?.huddle && !s.plans[t]!.out && t !== s.lot!.leader) ?? null : null }
  private lateLot() { const { config, lot } = this.s; return hash01(`late|${config.seed}|${lot!.no}|${lot!.pid}`) < LATE(lot!.total) }
  private strike(team: TeamId) {
    const s = this.s, l = s.lot!, plan = s.plans[team]!, price = this.nextPrice(); delete plan.lurk
    if (price > this.ceiling(team) || cannotAfford(s, team, this.info(l.pid), price)) return this.recordPass(team, `steps back at ${money(price)}`)
    plan.max = Math.max(plan.max, price); plan.bids++; this.placeBid(team, price, 'ai', 'Likes the player at this price')
  }

  // ---- bidding ----
  private placeBid(team: TeamId, price: number, by: 'human' | 'ai', reason?: string) {
    const s = this.s, l = s.lot!, was = l.leader, late = !!l.leader && l.remaining <= closingAt(l.total)[0]
    l.price = price; l.leader = team; l.remaining = l.total = s.config.seconds * 1000
    l.bids.push({ team, price, seq: ++s.seq, at: s.clock, wall: this.wall(), by, ...(late && { late }), ...(reason && { reason }) })
    this.log('bid', reason ? `${team} bids ${money(price)}. ${reason}` : `${team} bids ${money(price)}`, team, l.no)
    const next = this.nextPrice(); let wait = 0
    for (const id of TEAM_IDS) {
      const p = s.plans[id]; if (!p) continue
      delete p.huddle; if (p.out || id === team) continue
      p.nextAt = think(s, this.scout, id, p, next, id === was)
      const talk = id === was && !p.lurk && next <= p.max ? huddle(s, this.scout, id, p, next) : 0
      if (talk) { wait = talk * 0.55; p.huddle = true; p.talks = (p.talks ?? 0) + 1; p.nextAt = s.clock + talk; this.log('ai', huddleText(s, this.scout, id, next, topGaps(this.needs(id))), id) }
    }
    if (!wait && breath(l.no, l.bids.length, l.bids.at(-2)?.price ?? 0, price)) for (const id of TEAM_IDS) { const p = s.plans[id]; if (p && !p.out && id !== team) p.nextAt += 1700 * Math.min(1, l.total / 15_000) }
    // The room watches a table that has stopped to talk. Others can still jump in, only not at once.
    if (wait) for (const id of TEAM_IDS) { const p = s.plans[id]; if (p && !p.out && !p.huddle && id !== team) p.nextAt += wait }
  }
  private bid(a: Actor, lotNo: number, price: number): Outcome {
    const s = this.s, l = s.lot
    if (!a.team) return no('You are not assigned to a franchise.')
    if (s.phase !== 'open' || !l) return no('Bidding is closed for this lot.')
    if (s.paused) return no('The auction is paused.')
    if (l.no !== lotNo) return no('That lot has closed. The next player is up.')
    if (l.intro) return no('Bidding opens when the introduction ends.')
    if (l.remaining <= 0) return no('Time ran out before your bid arrived.')
    if (l.passed.includes(a.team)) return no('You passed on this player. A pass is final until the next player.')
    if (l.leader === a.team) return no('You already hold the highest bid.')
    const need = this.nextPrice()
    if (price !== need) return no(price < need ? `Another bid arrived first. The next bid is ${money(need)}.` : `The next valid bid is ${money(need)}.`)
    const why = cannotAfford(s, a.team, this.info(l.pid), price)
    if (why) return no(why)
    this.placeBid(a.team, price, 'human')
    return OK
  }
  private pass(a: Actor, lotNo: number): Outcome {
    const l = this.s.lot
    if (!a.team) return no('You are not assigned to a franchise.')
    if (this.s.phase !== 'open' || !l || l.no !== lotNo) return no('That lot has closed.')
    if (l.leader === a.team) return no('You hold the highest bid, so you cannot pass.')
    if (l.passed.includes(a.team)) return no('You have already passed on this player.')
    this.recordPass(a.team); this.audit(a.team, 'Pass', this.info(l.pid).name)
    return OK
  }
  /** Final for this player: nothing removes a team from `passed` while the lot is live, except a host reset. */
  private recordPass(team: TeamId, why?: string) {
    const l = this.s.lot!, plan = this.s.plans[team]
    if (plan) plan.out = true
    l.passed.push(team)
    this.log('pass', `${team} passes on ${this.info(l.pid).name}${why ? `: ${why}` : ' and is out of the bidding'}`, team, l.no)
  }

  // ---- lots ----
  private openLot(pid: string, round: 'main' | 'accel', fresh = false, mark?: Mark) {
    const s = this.s, p = this.info(pid), total = s.config.seconds * 1000
    s.phase = 'open'; s.nav++; s.last = null; s.resultLeft = 0; delete s.welcome
    const ps = s.players[pid]!, kept = !fresh && ps.passed?.round === round ? ps.passed.teams : []
    ps.status = 'live'; delete ps.passed
    s.lot = { no: ++s.lotNo, pid, round, set: p.set, price: p.base, leader: null, bids: [], remaining: total, total, passed: [...kept], intro: introTime(mark), ...(mark && { mark }) }
    s.plans = openPlans(s, this.scout, p); for (const id of TEAM_IDS) { const x = s.plans[id]; if (x) x.nextAt += s.lot.intro! }
    this.log('info', `Lot ${s.lotNo}: ${p.name}, base ${money(p.base)}`)
  }
  private resolve(outcome: 'SOLD' | 'UNSOLD', team: TeamId | null, price: number, manual: Actor | null) {
    const s = this.s, l = s.lot!, p = this.info(l.pid), ps = s.players[l.pid]!
    if (s.phase !== 'open' || ps.status !== 'live') return // a lot resolves once
    const r: Result = { lot: l.no, pid: l.pid, name: p.name, set: p.set, round: l.round, outcome, team: outcome === 'SOLD' ? team : null, price: outcome === 'SOLD' ? price : 0, bids: l.bids, manual: !!manual, wall: this.wall(), ...(l.passed.length && { passed: [...l.passed] }) }
    ps.lot = l.no
    if (l.round === 'accel') ps.accelUsed = true
    const wanted = outcome === 'SOLD' ? TEAM_IDS.filter(t => t !== team && s.teams[t].controller === 'ai' && targets(s, this.scout, t, 3).concat(s.plans[t]!.bids ? l.pid : []).includes(l.pid)) : []
    if (outcome === 'SOLD' && team) {
      const t = s.teams[team], before = topGaps(this.needs(team)), mood = stance(s, this.scout, team)
      t.purse -= price; t.slots--; if (p.overseas) t.overseas--
      t.signings.push({ pid: l.pid, price, lot: l.no })
      ps.status = 'sold'; ps.team = team; ps.price = price
      this.log('sold', `SOLD: ${p.name} to ${team} for ${money(price)}${manual ? ' (host decision)' : ''}`, team)
      if (t.controller === 'ai') this.adjust(team, p, before, mood)
      for (const w of wanted) this.switchTarget(w, p)
    } else {
      ps.status = 'unsold'
      this.log('unsold', `UNSOLD: ${p.name}${manual ? ' (host decision)' : ''}`)
    }
    if (manual) this.host(manual, `Marked ${outcome}`, `${p.name}${team && outcome === 'SOLD' ? ` to ${team} for ${money(price)}` : ''}`)
    else this.audit('Auction', outcome, `Lot ${l.no}, ${p.name}${r.team ? `, ${r.team}, ${money(price)}` : ''}`)
    s.results.push(r); s.last = r; s.phase = 'result'; s.resultLeft = RESULT_PAUSE; s.nav++
    this.onResult?.(r)
  }
  /** After a purchase: say how the franchise's priorities moved. */
  private adjust(team: TeamId, p: PlayerInfo, before: RoleCode[], mood: Stance) {
    const role = p.roles[0] as RoleCode, now = topGaps(this.needs(team))
    const miss = this.s.missed[team]; if (miss) delete miss[role]
    const next = now.filter(r => r !== role).slice(0, 2).map(r => ROLE_NAMES[r].toLowerCase())
    if (before.includes(role) && !now.includes(role)) this.log('ai', `${team}: ${ROLE_NAMES[role].toLowerCase()} covered.${next.length ? ` Focus moves to ${next.join(' and ')}` : ''}`, team)
    else if (next.length && now[0] !== before[0]) this.log('ai', `${team}: priority is now ${ROLE_NAMES[now[0]!].toLowerCase()}`, team)
    const t = this.s.teams[team]; if (t.slots > 0 && mood !== 'careful' && stance(this.s, this.scout, team) === 'careful') this.log('ai', `${team} turn careful: ${money(t.purse)} left for ${t.slots} ${t.slots === 1 ? 'place' : 'places'}`, team)
  }
  private switchTarget(team: TeamId, p: PlayerInfo) {
    const role = p.roles[0] as RoleCode
    if (this.needs(team)[role] < 0.15) return
    ;(this.s.missed[team] ??= {})[role] = p.name
    const alt = targets(this.s, this.scout, team, 12).find(id => this.info(id).roles.includes(role))
    if (alt) this.log('ai', `${team} missed ${p.name}, now looking at ${this.info(alt).name}`, team)
  }
  private everyoneFull() { return TEAM_IDS.every(t => this.s.teams[t].controller === 'none' || this.s.teams[t].slots <= 0) }

  /** Put an unresolved live player back without marking an outcome. */
  private shelve(status: 'skipped' | 'pending' = 'skipped') {
    const s = this.s
    if (s.phase === 'open' && s.lot) { const ps = s.players[s.lot.pid]!; ps.status = status; ps.skips = (ps.skips ?? 0) + 1; if (s.lot.passed.length) ps.passed = { round: s.lot.round, teams: s.lot.passed } }
    s.lot = null; s.plans = {}; s.last = null
  }
  /** First waiting player from the current set onward; the official order is the default. */
  private openNext(): void {
    const s = this.s
    if (this.everyoneFull()) return this.finish('All squads are full')
    if (s.accel.stage === 'live') return this.openNextAccel()
    if (this.openBroughtUp()) return
    for (let i = s.setIdx; i < s.sets.length; i++) {
      const pid = s.order[s.sets[i]!]!.find(id => s.players[id]!.status === 'pending')
      if (pid) { if (i !== s.setIdx) { s.setIdx = i; this.log('info', `Set ${s.sets[i]} begins`) } return this.openLot(pid, 'main', false, this.markOf(pid, true)) }
    }
    this.enterPrep()
    this.log('info', 'All sets complete. Nominate players for the acceleration round.')
  }
  /**
   * Players and sets the host brought forward come first. The current set keeps its place meanwhile, so the auction returns to it by itself.
   * A set that has started stays at the front until its players run out.
   */
  private openBroughtUp(): boolean {
    const s = this.s, home = s.sets[s.setIdx]!, waits = (id: string) => ['pending', 'skipped'].includes(s.players[id]!.status)
    while (s.up?.length) {
      const x = s.up[0]!
      if (x.pid) {
        s.up.shift(); if (!waits(x.pid)) continue
        this.openLot(x.pid, 'main', false, this.info(x.pid).set === home ? this.markOf(x.pid, false) : undefined); return true
      }
      const all = s.order[x.set!]!, first = !x.on
      if (first) { x.on = true; for (const id of all) if (s.players[id]!.status === 'skipped') s.players[id]!.status = 'pending'; this.log('info', `Set ${x.set} brought forward`) }
      const pid = all.find(id => s.players[id]!.status === 'pending')
      if (!pid) { s.up.shift(); this.log('info', `Back to set ${home}`); continue }
      const m: Mark = { ...(first && !all.some(id => ['sold', 'unsold'].includes(s.players[id]!.status)) && { first: true }), ...(!all.some(id => id !== pid && s.players[id]!.status === 'pending') && { last: true }) }
      this.openLot(pid, 'main', false, Object.keys(m).length ? m : undefined); return true
    }
    delete s.up; return false
  }
  private bringUp(a: Actor, pid?: string, set?: string): Outcome {
    const s = this.s, home = s.sets[s.setIdx]!, waits = (id: string) => ['pending', 'skipped'].includes(s.players[id]!.status), up = s.up ?? []
    if (pid ? !s.players[pid] : !s.order[set!]) return no(pid ? 'Unknown player.' : 'Unknown set.')
    if (pid) {
      if (s.players[pid]!.status === 'live') return no('That player is already on the block.')
      if (!waits(pid)) return no('That player is not available to auction now.')
      if (up.some(x => x.pid === pid)) return no(`${this.info(pid).name} is already up next.`)
    } else {
      if (up.some(x => x.set === set)) return no(`${set} is already up next.`)
      if (set === home) return no(up.some(x => x.on) ? `The auction returns to ${set} by itself.` : `${set} is the current set.`)
      if (!s.order[set!]!.some(waits)) return no(`No players are left to auction in ${set}.`)
    }
    // After anything else waiting its turn, but ahead of a brought-forward set that is already running.
    const at = up.findIndex(x => x.on); up.splice(at < 0 ? up.length : at, 0, pid ? { pid } : { set: set! }); s.up = up
    this.host(a, pid ? 'Player brought up next' : 'Set brought up next', pid ? this.info(pid).name : set!); return OK
  }
  /** First or last of the set, and whether the last set starts here. Once the host has jumped to a set by hand, the last set is not announced. */
  private markOf(pid: string, inOrder: boolean): Mark | undefined {
    const s = this.s, set = this.info(pid).set, before = s.markSet, first = inOrder && before !== set, waits = (c: string) => s.order[c]!.some(id => id !== pid && s.players[id]!.status === 'pending')
    s.markSet = set
    const m: Mark = { ...(first && { first }), ...(!waits(set) && { last: true }), ...(first && before && !s.jumped && !s.sets.slice(s.setIdx + 1).some(waits) && { final: true }) }
    return Object.keys(m).length ? m : undefined
  }
  private openNextAccel(): void {
    const a = this.s.accel
    while (a.cursor < a.list.length) {
      const pid = a.list[a.cursor++]!, ps = this.s.players[pid]!
      if (!ps.accelUsed && ps.status !== 'sold') return this.openLot(pid, 'accel')
    }
    const pid = a.retry.shift() // players the host skipped come back once, after the approved order
    if (pid) return this.s.players[pid]!.accelUsed ? this.openNextAccel() : this.openLot(pid, 'accel')
    this.finish('Acceleration round complete')
  }
  private finish(why: string) {
    const s = this.s
    this.shelve(); delete s.up; s.phase = 'ended'; s.paused = false; s.nav++; s.endedWall = this.wall()
    s.closing = closingOf(s, Object.keys(s.players).filter(id => s.players[id]!.status !== 'sold').map(id => this.info(id).base), this.scout.median)
    if (s.accel.stage === 'live') s.accel.stage = 'done'
    this.log('info', `Auction complete. ${why}.`); this.audit('Auction', 'Ended', why)
  }

  // ---- acceleration round ----
  eligible(pid: string) { const p = this.s.players[pid]; return !!p && !p.accelUsed && (p.status === 'unsold' || p.status === 'pending' || p.status === 'skipped') }
  private enterPrep() {
    const s = this.s; delete s.up
    this.shelve(); s.phase = 'prep'; s.paused = false; s.nav++
    if (s.accel.stage === 'none') s.accel.stage = 'draft'
    for (const id of TEAM_IDS) {
      const t = s.teams[id]
      if (t.controller !== 'ai' || t.slots <= 0) continue
      const already = Object.values(s.accel.nominations).filter(v => v.includes(id)).length
      const want = Math.min(8, t.slots * 2 + 1)
      for (const pid of targets(s, this.scout, id, want).filter(p => this.eligible(p)).slice(0, Math.max(0, want - already))) this.addNomination(id, pid)
    }
  }
  private addNomination(team: TeamId, pid: string) {
    const list = (this.s.accel.nominations[pid] ??= [])
    if (list.includes(team)) return
    list.push(team); this.audit(team, 'Nomination', this.info(pid).name)
  }

  // ---- intents ----
  /** Every request, local or remote, goes through here with an authenticated actor. */
  act(a: Actor, i: Intent): Outcome {
    if (a.auctioneer && (i.t === 'bid' || i.t === 'pass' || i.t === 'nominate' || i.t === 'unnominate')) return no('The auctioneer runs the auction and cannot bid or act for a franchise.')
    if (i.t === 'bid') return this.bid(a, i.lot, i.price)
    if (i.t === 'pass') return this.pass(a, i.lot)
    if (i.t === 'nominate' || i.t === 'unnominate') return this.nominate(a, i.pid, i.t === 'nominate')
    if (!a.host) return no(HOST_ONLY)
    const s = this.s, live = s.phase === 'open' || s.phase === 'result'
    if ('nav' in i && i.nav !== s.nav) return no('The auction moved on before that click arrived. Please check and try again.')
    if (s.phase === 'ended' && i.t !== 'reset') return no('The auction has ended.')
    switch (i.t) {
      case 'start':
        if (s.phase !== 'lobby') return no('The auction has already started.')
        if (!Object.values(s.teams).some(t => t.controller !== 'none')) return no('At least one franchise must be able to bid.')
        s.startedWall = this.wall(); this.host(a, 'Auction started')
        if (welcomeOk(i.welcome)) { s.phase = 'welcome'; s.nav++; s.welcome = { picks: [...i.welcome], part: 0, left: PASSAGE } } else this.openNext()
        return OK
      case 'skipWelcome':
        if (s.phase !== 'welcome') return no('The welcome has finished.')
        this.host(a, 'Welcome skipped'); s.paused = false; s.pauseReason = ''; this.openNext(); return OK
      case 'pause':
        if (!live && s.phase !== 'welcome') return no('There is nothing to pause.')
        if (s.paused) return no('Already paused.')
        s.paused = true; s.pauseReason = a.auctioneer ? 'Paused by the auctioneer' : 'Paused by the host'; this.host(a, 'Paused'); return OK
      case 'resume':
        if (!s.paused) return no('The auction is already running.')
        s.paused = false; s.pauseReason = ''; this.host(a, 'Resumed'); return OK
      case 'speed':
        if (s.config.mode !== 'single') return no('Playback speed is available in single player only.')
        if (![1, 4, 15].includes(i.speed)) return no('Unknown speed.')
        s.config.speed = i.speed; return OK
      case 'seconds':
        if (![30, 20, 15, 10, 5].includes(i.seconds)) return no('Choose 30, 20, 15, 10 or 5 seconds.')
        s.config.seconds = i.seconds; this.host(a, 'Countdown', `${i.seconds} seconds from the next bid or lot`); return OK
      case 'purse': case 'purseAll': {
        if (!Number.isInteger(i.lakh) || i.lakh < 0 || i.lakh > 100_000) return no('Enter a purse between ₹0 and ₹1000 Cr.')
        const ids = i.t === 'purse' ? [i.team] : TEAM_IDS
        for (const id of ids) { const t = s.teams[id]; if (!t) return no('Unknown franchise.'); const l = s.lot; if (s.phase === 'open' && l?.leader === id && i.lakh < l.price) return no(`${id} is leading at ${money(l.price)}, so its purse cannot go below that.`) }
        for (const id of ids) { s.teams[id].purse = i.lakh; if (s.phase === 'lobby') s.teams[id].startPurse = i.lakh }
        this.host(a, 'Purse edit', `${i.t === 'purse' ? i.team : 'All franchises'} set to ${money(i.lakh)}`); return OK
      }
      case 'hammer':
        if (s.phase !== 'open') return no('There is no open lot.')
        if (!s.lot!.leader) return no('No bids yet. Use Unsold to close this lot.')
        this.audit(by(a), 'Hammer', this.info(s.lot!.pid).name); s.paused = false
        this.resolve('SOLD', s.lot!.leader, s.lot!.price, null); return OK
      case 'sold': {
        if (s.phase !== 'open') return no('There is no open lot.')
        const p = this.info(s.lot!.pid)
        if (!s.teams[i.team]) return no('Choose a franchise.')
        if (!Number.isInteger(i.price) || i.price < p.base) return no(`The price must be at least the base price, ${money(p.base)}.`)
        const why = cannotAfford(s, i.team, p, i.price); if (why) return no(why)
        s.paused = false; this.resolve('SOLD', i.team, i.price, a); return OK
      }
      case 'unsold':
        if (s.phase !== 'open') return no('There is no open lot.')
        s.paused = false; this.resolve('UNSOLD', null, 0, a); return OK
      case 'reset': return this.reset(a, i.scope, !!i.confirm)
      case 'quit':
        if (s.phase === 'lobby') return no('The auction has not started.')
        if (!i.confirm) return ask('Finish the auction now? Completed results are kept, but no more players will be sold.')
        this.host(a, 'Auction finished by host'); s.quit = true; this.finish('Ended by the host'); return OK
      case 'nextPlayer': {
        if (!live) return no('There is no current player.')
        if (s.phase === 'open') {
          if (!i.confirm) return ask(`Skip ${this.info(s.lot!.pid).name}? Any bids on this lot are dropped and the player stays available.`)
          if (s.lot!.round === 'accel' && !(s.players[s.lot!.pid]!.skips! >= 2)) s.accel.retry.push(s.lot!.pid)
          this.host(a, 'Next player', `Skipped ${this.info(s.lot!.pid).name}`)
        }
        s.paused = false; this.shelve(); this.openNext(); return OK
      }
      case 'nextSet': {
        if (!live) return no('There is no current set.')
        if (s.accel.stage === 'live') return no('Sets are not used in the acceleration round.')
        if (s.phase === 'open' && !i.confirm) return ask('Leave this set? The open lot is dropped and remaining players stay available.')
        const on = s.up?.findIndex(x => x.on) ?? -1, code = on < 0 ? s.sets[s.setIdx]! : s.up![on]!.set!
        this.shelve()
        for (const id of s.order[code]!) if (s.players[id]!.status === 'pending') s.players[id]!.status = 'skipped'
        this.host(a, 'Next set', `Left ${code}`); s.paused = false
        if (on >= 0) s.up!.splice(on, 1) // leaves only the set that was brought forward
        else if (s.setIdx < s.sets.length - 1) s.setIdx++
        this.openNext(); return OK
      }
      case 'selectSet': {
        const idx = s.sets.indexOf(i.set)
        if (idx < 0) return no('Unknown set.')
        if (s.phase === 'lobby') return no('Start the auction first.')
        if (s.accel.stage === 'live') return no('Sets are not used in the acceleration round.')
        const waiting = s.order[i.set]!.filter(id => ['pending', 'skipped'].includes(s.players[id]!.status))
        if (!waiting.length && !(s.phase === 'open' && s.lot!.set === i.set)) return no(`No players are left to auction in ${i.set}.`)
        if (s.phase === 'open' && !i.confirm) return ask(`Move to ${i.set}? The open lot is dropped and its player stays available.`)
        this.shelve(); delete s.up; if (idx !== s.setIdx) { s.jumped = true; delete s.markSet } s.setIdx = idx; s.paused = false
        for (const id of s.order[i.set]!) if (s.players[id]!.status === 'skipped') s.players[id]!.status = 'pending'
        if (s.accel.stage === 'final') s.accel.stage = 'draft'
        this.host(a, 'Set selected', i.set); this.openNext(); return OK
      }
      case 'selectPlayer': {
        if (!live) return no('Start the auction first.')
        const ps = s.players[i.pid]
        if (!ps) return no('Unknown player.')
        const accel = s.accel.stage === 'live'
        if (accel ? !s.accel.list.includes(i.pid) || ps.accelUsed : !['pending', 'skipped'].includes(ps.status)) return no('That player is not available to auction now.')
        if (ps.status === 'live') return no('That player is already on the block.')
        if (s.phase === 'open' && !i.confirm) return ask(`Bring up ${this.info(i.pid).name}? The open lot is dropped and its player stays available.`)
        if (accel && s.phase === 'open') s.accel.retry.push(s.lot!.pid)
        this.shelve(accel ? 'skipped' : 'pending'); s.paused = false
        if (!accel) { const idx = s.sets.indexOf(this.info(i.pid).set); if (idx !== s.setIdx) s.jumped = true; s.setIdx = idx }
        this.host(a, 'Player selected', this.info(i.pid).name); this.openLot(i.pid, accel ? 'accel' : 'main', false, accel ? undefined : this.markOf(i.pid, false)); return OK
      }
      case 'bringUp': case 'takeBack': {
        if (!live) return no('Start the auction first.')
        if (s.accel.stage === 'live') return no('Sets are not used in the acceleration round.')
        if (!i.pid === !i.set) return no('Choose a player or a set.')
        if (i.t === 'bringUp') return this.bringUp(a, i.pid, i.set)
        const at = s.up?.findIndex(x => (i.pid ? x.pid === i.pid : x.set === i.set)) ?? -1; if (at < 0) return no('That is no longer up next.')
        s.up!.splice(at, 1); if (!s.up!.length) delete s.up; this.host(a, 'Taken off up next', i.pid ? this.info(i.pid).name : i.set!); return OK
      }
      case 'prep':
        if (!live) return no(s.phase === 'prep' ? 'Preparation is already open.' : 'Start the auction first.')
        if (s.accel.stage === 'live') return no('The acceleration round is already running.')
        if (!i.confirm) return ask('Go to acceleration round preparation? Regular sets stop and any open lot is dropped. Bidding does not start until you finalise a list.')
        this.host(a, 'Acceleration round preparation opened'); this.enterPrep(); return OK
      default: return this.accelAct(a, i)
    }
  }
  private nominate(a: Actor, pid: string, add: boolean): Outcome {
    const s = this.s, n = s.accel.nominations
    if (!a.team) return no('Only franchises can nominate.')
    if (s.phase === 'lobby' || s.phase === 'ended') return no('Nominations are not open.')
    if (s.accel.stage === 'final' || s.accel.stage === 'live') return no('The list is final. Nominations are closed.')
    if (!s.players[pid]) return no('Unknown player.')
    if (add) {
      if (s.players[pid]!.status === 'sold') return no('Sold players cannot be nominated.')
      if (!this.eligible(pid)) return no('That player is not eligible right now.')
      this.addNomination(a.team, pid)
    } else if (n[pid]?.includes(a.team)) {
      n[pid] = n[pid]!.filter(t => t !== a.team); if (!n[pid]!.length) { delete n[pid]; delete s.accel.decisions[pid] }
      this.audit(a.team, 'Nomination withdrawn', this.info(pid).name)
    }
    return OK
  }
  private accelAct(a: Actor, i: Intent): Outcome {
    const s = this.s, x = s.accel
    if (s.phase !== 'prep') return no('Open acceleration round preparation first.')
    if (i.t === 'reopen') {
      if (x.stage !== 'final') return no('The list is not final.')
      x.stage = 'draft'; this.host(a, 'Acceleration list reopened'); return OK
    }
    if (i.t === 'accelStart') {
      if (x.stage !== 'final') return no('Finalise the list before starting.')
      if (this.everyoneFull()) return no('Every squad is full.')
      x.stage = 'live'; x.cursor = 0; this.host(a, 'Acceleration round started', `${x.list.length} players`); this.openNextAccel(); return OK
    }
    if (x.stage !== 'draft') return no('The list is final. Reopen it to make changes.')
    const name = (pid: string) => this.info(pid)?.name ?? pid
    switch (i.t) {
      case 'accept': case 'reject':
        if (!x.nominations[i.pid]) return no('That player has not been nominated.')
        if (i.t === 'accept' && !this.eligible(i.pid)) return no('That player is no longer eligible.')
        x.decisions[i.pid] = i.t === 'accept' ? 'accepted' : 'rejected'
        x.list = x.list.filter(p => p !== i.pid); if (i.t === 'accept') x.list.push(i.pid)
        this.host(a, i.t === 'accept' ? 'Nomination accepted' : 'Nomination rejected', name(i.pid)); return OK
      case 'accelAdd': {
        if (!Array.isArray(i.pids) || !i.pids.length || i.pids.length > 1000) return no('Choose at least one player.')
        const add = [...new Set(i.pids)].filter(p => this.eligible(p) && !x.list.includes(p))
        if (!add.length) return no('Those players are already listed, sold or not eligible.')
        x.list.push(...add); for (const p of add) if (x.nominations[p]) x.decisions[p] = 'accepted'
        this.host(a, 'Added to acceleration list', add.length > 3 ? `${add.length} players` : add.map(name).join(', ')); return OK
      }
      case 'accelRemove':
        if (!x.list.includes(i.pid)) return no('That player is not on the list.')
        x.list = x.list.filter(p => p !== i.pid); delete x.decisions[i.pid]
        this.host(a, 'Removed from acceleration list', name(i.pid)); return OK
      case 'accelOrder':
        if (!Array.isArray(i.list) || i.list.length !== x.list.length || new Set(i.list).size !== x.list.length || !i.list.every(p => x.list.includes(p))) return no('The list changed while you were reordering. Try again.')
        x.list = [...i.list]; this.host(a, 'Acceleration list reordered'); return OK
      case 'accelSave': x.savedAt = this.wall(); this.host(a, 'Acceleration list saved', `${x.list.length} players`); return OK
      case 'finalise':
        x.list = x.list.filter(p => this.eligible(p))
        if (!x.list.length) return no('Add at least one player first.')
        if (!i.confirm) return ask(`Lock the final list of ${x.list.length} players?`)
        x.stage = 'final'; this.host(a, 'Acceleration list finalised', `${x.list.length} players: ${x.list.slice(0, 40).map(name).join(', ')}`); return OK
      default: return no('Unknown action.')
    }
  }
  private reset(a: Actor, scope: 'lot' | 'auction', confirm: boolean): Outcome {
    const s = this.s
    if (scope === 'auction') {
      if (!confirm) return ask('Restart the whole auction? Every sale, bid and signing is cleared and purses return to their starting values.')
      const keep = Object.fromEntries(TEAM_IDS.map(t => [t, s.teams[t].controller])) as Record<TeamId, Controller>
      const purses = TEAM_IDS.map(t => s.teams[t].startPurse), audit = s.audit, nav = s.nav, logN = s.logN
      this.s = Auction.create(this.pool, s.config, keep, this.wall).s
      Object.assign(this.s, { audit, nav: nav + 1, logN, lotNo: 0, seq: s.seq })
      TEAM_IDS.forEach((t, k) => { this.s.teams[t].purse = this.s.teams[t].startPurse = purses[k]! })
      this.host(a, 'Auction restarted'); return OK
    }
    if (s.phase !== 'open' && s.phase !== 'result') return no('There is no current lot to reset.')
    if (!confirm) return ask(s.phase === 'result' ? 'Undo this result and auction the player again?' : 'Clear all bids and passes on this lot and restart its countdown?')
    const l = s.lot!, p = this.info(l.pid), ps = s.players[l.pid]!
    if (s.phase === 'result') {
      const r = s.results.at(-1)!
      r.voided = true
      if (r.team) { const t = s.teams[r.team]; t.purse += r.price; t.slots++; if (p.overseas) t.overseas++; t.signings.pop() }
      ps.team = null; ps.price = 0; ps.accelUsed = false
      this.onResult?.(r)
    }
    this.host(a, 'Lot reset', p.name); s.paused = false; this.openLot(l.pid, l.round, true, l.mark); return OK
  }
}
