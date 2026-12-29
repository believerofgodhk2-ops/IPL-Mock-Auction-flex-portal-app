/**
 * Reads what somebody pasted to join as auctioneer: the eight-character code, the link itself, or a whole message with the link in it.
 * `path` is the page the link opens. `why` explains a link that is for something else.
 */
export type Pasted = { pin: string } | { path: string } | { why: string } | null
export function readDesk(text: string, carrier: 'server' | 'claude' | null): Pasted {
  const t = text.trim(), web = t.match(/\/auctioneer\/([A-Za-z0-9]{6})\/?\?token=([\w.-]+)/), own = t.match(/#?desk-([a-z2-9]{6})-([a-z0-9]{20,40})(?![a-z0-9])/)
  if (web) return carrier === 'claude' ? { why: 'That link belongs to the portal on its own web address. Open it there.' } : { path: `/auctioneer/${web[1]!.toUpperCase()}?token=${web[2]!.replace(/[.-]+$/, '')}` }
  if (own) return carrier === 'server' ? { why: 'That link belongs to the portal inside Claude. Open it there.' } : { path: `/desk/${own[1]}/${own[2]}` }
  if (/\/watch\/|#?watch-[a-z2-9]{6}/.test(t)) return { why: 'That is a viewer link. Ask the host for the auctioneer link.' }
  if (/\/room\//.test(t)) return { why: 'That is a room link for a franchise. Ask the host for the auctioneer link.' }
  if (/^https?:|\/\//i.test(t)) return { why: 'That is not an auctioneer link. Copy the whole link the host sent you.' }
  const pin = t.toUpperCase().replace(/[^A-Z0-9]/g, ''); return pin.length === 8 ? { pin } : null
}
