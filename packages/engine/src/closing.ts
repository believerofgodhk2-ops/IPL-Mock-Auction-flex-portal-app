import type { AuctionState, TeamId } from './types.ts'
import { hash01 } from './rules.ts'

/** How an auction ended. It is chosen once, when it ends, so the voice, every screen and the saved record all give the same message. */
export interface Closing { kind: 'full' | 'short' | 'open'; end: number; say: number; /** Teams with open places and too little money to fill them. */ short: TeamId[] }

export const ENDINGS = ['And that brings the auction to a close!', 'The final hammer has fallen!', 'That is it, the auction is over!', 'Ladies and gentlemen, our auction is complete!', 'And with that, we are all done here!']
/** Closing scripts for each outcome: every squad full, some teams out of money, or ended with places still open. */
export const CLOSINGS: Record<Closing['kind'], string[]> = {
  full: [
    'Every team has filled all 25 places. Congratulations to you all, and best of luck for IPL 2027!',
    'Every squad is complete, 25 out of 25! Well done to every team, and good luck for IPL 2027!',
    'Not one empty place in the room! Congratulations to every franchise. See you at IPL 2027, and good luck!',
    'What a finish! Every squad has its 25 players. Congratulations, and may the best team win IPL 2027!',
    'All the squads are full, and what squads they are! Congratulations to every team, and good luck for IPL 2027!',
    'Full squads, right across the room! Brilliant work, everyone. We wish you all the very best for IPL 2027!',
  ],
  short: [
    'Not every squad is full, because for some the purse ran out before the places did. Hard luck to them, and good luck to everyone for IPL 2027.',
    'Some teams could not fill all 25 places with the money they had left. Do not lose heart. Good luck to every team for IPL 2027.',
    'The budget had the last word for some teams, and a few places stay empty. You fought well. All the best for IPL 2027.',
    'A tough day for the teams that ran short of money before their squads were full. Chin up, there is still a season to win. Good luck for IPL 2027.',
    'Our sympathy to the teams whose purse would not stretch to 25 players. Smaller squads have won before. Best of luck for IPL 2027.',
    'For some teams the money simply was not there at the end. It happens to the best of them. Good luck to you all for IPL 2027.',
  ],
  open: [
    'We finish with some places still open. Thank you to every team for a wonderful contest, and good luck for IPL 2027.',
    'Some squads still have room, but the bidding stops here. Thank you all, and best wishes for IPL 2027.',
    'The paddles are down, with a few places left to fill. Thank you to every franchise, and good luck for IPL 2027.',
    'We stop here, before every squad was full. It has been a pleasure. All the best to every team for IPL 2027.',
    'That is where we leave it, with places still to fill. Well played, everyone, and good luck for IPL 2027.',
    'No more players today, although some squads have space. Thank you for your bids, and good luck for IPL 2027.',
  ],
}
/** Teams named one by one in the message. More than this and it speaks to them together. */
const NAMED = 2
export const namedShort = (c: Closing) => (c.kind === 'short' && c.short.length <= NAMED ? c.short : [])
export const hardLuck = (city: string) => `Hard luck, ${city}.`

/** `bases` are the base prices of the players nobody has bought. */
export function closingOf(s: AuctionState, bases: number[], median: number): Closing {
  const open = (Object.keys(s.teams) as TeamId[]).filter(t => s.teams[t].controller !== 'none' && s.teams[t].slots > 0), floor = bases.length ? Math.min(...bases) : 0
  // Out of money: less for each open place than a modest player costs (50 lakh in the official pool), or than anybody still available.
  const short = open.filter(t => { const x = s.teams[t]; return x.purse / x.slots <= Math.max(floor - 1, (median * 5) / 3) })
  const kind = !open.length ? 'full' : short.length ? 'short' : 'open', key = `${s.config.seed}|${s.endedWall}|${s.lotNo}`
  return { kind, end: Math.floor(hash01('end' + key) * ENDINGS.length), say: Math.floor(hash01('say' + key) * CLOSINGS[kind].length), short }
}
