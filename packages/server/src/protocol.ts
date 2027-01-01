import type { Intent, Patch, PlayerInfo, Franchise, Records, TeamId, View, Mode } from '@auction/engine'
export type Role = 'host' | 'player' | 'spectator' | 'auctioneer'
export interface Person { id: string; name: string; role: Role; team: TeamId | null; online: boolean; /** The host chose the franchise, so only the host can change it. */ set?: boolean }
/** The person the host has asked to run the auction, and whether their controls are on. The name is empty until they join. */
export interface Desk { name: string; online: boolean; on: boolean }
export interface RoomInfo { desk?: Desk; /** How many people can take part, the host included. Left out when franchises can be shared. */ max?: number; code: string; mode: Mode; people: Person[]; publicUrl: string; dataLabel: string; /** People watching through the viewer link. */ viewers: number; /** Some of them are on cached pages, so there may be more than can be counted. */ more?: boolean; /** The host has created a viewer link, so everyone taking part can share it. */ open?: boolean }
export type ClientMsg =
  | { t: 'hello'; token: string } | { t: 'ping'; c: number } | { t: 'intent'; id: number; i: Intent }
  | { t: 'claim'; id: number; team: TeamId | null } | { t: 'assign'; id: number; person: string; team: TeamId | null }
  | { t: 'remove'; id: number; person: string } | { t: 'invite'; id: number; team: TeamId; renew?: boolean } | { t: 'records'; id: number } | { t: 'viewer'; id: number; renew?: boolean }
  /** The host's say over the auctioneer: get the link, replace it (which also removes them), or switch their controls. */
  | { t: 'desk'; id: number; do: 'link' | 'renew' | 'on' | 'off' }
  /** Makes someone already in the room the auctioneer. Assigning them a franchise, or none, makes them a player again. */
  | { t: 'auctioneer'; id: number; person: string }
/** What a host sharing a single-player auction sends. */
export type ShareMsg = { t: 'full'; view: View; /** The host's clock. */ now?: number } | { t: 'part'; p: Patch } | { t: 'clock'; clock: View['clock'] } | { t: 'records'; records: Records } | { t: 'ping'; c: number } | { t: 'stop' }
  /** The auctioneer's link, and whether their controls are on. The key is made by the host's browser. */
  | { t: 'desk'; key: string; /** The same thing as a short code to type, eight characters. */ pin?: string; on: boolean } | { t: 'desk-ack'; n: number; ok: boolean; error?: string; confirm?: boolean }
export type ServerMsg =
  | { t: 'init'; you: { id: string; role: Role; team: TeamId | null }; room: RoomInfo; view: View; /** Left out for viewers of the official pool, which the app already holds. */ pool: { players: PlayerInfo[]; sets: string[]; teams: Record<TeamId, Franchise> } | null; seq: number; now: number }
  | { t: 'patch'; p: Patch; now: number } | { t: 'clock'; clock: View['clock']; now: number } | { t: 'room'; room: RoomInfo; you: { id: string; role: Role; team: TeamId | null } }
  | { t: 'pong'; c: number; now: number } | { t: 'ack'; id: number; ok: boolean; error?: string; confirm?: boolean; url?: string; at?: number }
  | { t: 'records'; id: number; records: Records } | { t: 'bye'; reason: string } | { t: 'viewers'; n: number; more?: boolean }
  /** To a sharing host: who the auctioneer is, and what they ask for. */
  | { t: 'desk'; name: string; online: boolean } | { t: 'desk-act'; n: number; i: Intent }
