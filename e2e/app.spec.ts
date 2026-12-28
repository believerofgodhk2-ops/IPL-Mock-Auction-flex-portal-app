import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { drawFace } from './face.ts'
const TEAMS: Record<string, { color: string; ink: string }> = JSON.parse(readFileSync(new URL('../data/official/franchises.json', import.meta.url), 'utf8'))

/** Every load plays the opening sequence; Escape skips it, as it does for people. */
const noIntro = async (p: Page) => { await p.addLocatorHandler(p.locator('#intro'), async () => { await p.keyboard.press('Escape') }); return p }
const test = base.extend({ page: async ({ page }, use) => { await use(await noIntro(page)) } })
const tab = async (c: BrowserContext) => noIntro(await c.newPage())
const openHost = async (p: Page) => { const b = p.getByRole('region', { name: 'Host controls' }).getByRole('button', { name: 'Show', exact: true }); if (await b.isVisible()) await b.click() }
/** Waits for the auctioneer's introduction to finish. */
const opened = (p: Page) => expect(p.locator('.leader')).not.toContainText('Meet the player')
const start = async (p: Page, o: { team?: string; seconds?: string; seed?: string } = {}) => {
  await p.goto('/new/single?team=' + (o.team ?? 'CSK')); await p.getByLabel('Countdown').selectOption(o.seconds ?? '30'); await p.getByLabel('Replay seed').fill(o.seed ?? '7')
  await p.getByRole('button', { name: 'Go to the briefing' }).click(); await p.getByRole('button', { name: 'Start the auction' }).click(); await expect(p.getByRole('region', { name: 'Current lot' })).toBeVisible(); await openHost(p); await opened(p)
}
/** Official colour with plain white text, as the owner asked. The highest bid and sold banner of these three are therefore below AA contrast. */
const PLAIN: Record<string, string> = { CSK: 'rgb(249, 205, 5)', SRH: 'rgb(242, 101, 34)', RR: 'rgb(231, 56, 149)' }
/** The strips above are left out of the contrast checks. Everything else on the page is still checked. */
const OWNER_COLOURS = Object.keys(PLAIN).map(id => `.lot[data-kit=${id}] .paddle`).join(',')
const secs = async (p: Page) => Number(await p.getByRole('timer').innerText()), yes = (p: Page) => p.getByRole('button', { name: 'Yes, continue' }).click(), lot = (p: Page) => p.getByRole('region', { name: 'Current lot' })
const noSideScroll = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

test('home shows modes, data status and ten franchises, with no sideways scroll @phone', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('heading', { level: 1 })).toHaveText('IPL 2027 Mock Auction'); await expect(page.getByText('Data as of 16 December 2026')).toBeVisible(); await expect(page.getByText('Verification: partly verified')).toBeVisible()
  const pick = (n: string) => page.getByRole('button', { name: `Select mode: ${n}` }), panels = page.locator('.mode-opts:visible'); await expect(page.locator('.modes h2')).toHaveText(['Single player', 'Multiplayer', 'Spectate']); await expect(page.getByRole('button', { name: /^Select mode/ })).toHaveText(['Select mode', 'Select mode', 'Select mode']); await expect(panels).toHaveCount(0); await expect(page.getByText('Player pools').filter({ visible: true })).toHaveCount(0)
  for (const [n, heads] of [['Single player', ['Player pools', 'Choose your franchise']], ['Multiplayer', ['Player pools', 'Host a room', 'Join a room']], ['Spectate', ['Watch a room']]] as const) { await pick(n).click(); await expect(pick(n)).toHaveAttribute('aria-expanded', 'true'); await expect(panels).toHaveCount(1); await expect(panels.locator('h3')).toHaveText([...heads]); await expect(page.locator('.poolb:visible')).toHaveCount(n === 'Spectate' ? 0 : 2); await noSideScroll(page) }
  await pick('Spectate').click(); await expect(panels).toHaveCount(0)
  await expect(page.locator('.fr')).toHaveCount(10); await expect(page.locator('.pickb:not(.poolb):visible')).toHaveCount(0); await noSideScroll(page)
})
test('single player: countdown opens at 30, bid by button and by key, pause holds the clock @phone', async ({ page }) => {
  await start(page); await expect.poll(() => secs(page)).toBeGreaterThanOrEqual(28); await noSideScroll(page)
  await page.waitForTimeout(1500); await page.getByRole('button', { name: /^Bid/ }).click(); await expect(page.getByText('You hold the highest bid')).toBeVisible(); expect(await secs(page)).toBeGreaterThanOrEqual(28)
  await page.getByRole('button', { name: 'Pause' }).first().click(); await page.waitForTimeout(150); const t = await secs(page); await page.waitForTimeout(1500); expect(await secs(page)).toBe(t); await page.getByRole('button', { name: 'Resume' }).first().click()
  await page.getByRole('button', { name: 'Next player' }).click(); await expect(page.getByRole('dialog').getByText(/^Skip /)).toBeVisible(); await yes(page); await expect(page.getByText(/Lot 2/).first()).toBeVisible()
  await page.keyboard.press('b'); await expect(page.getByText('You hold the highest bid')).toHaveCount(0); await opened(page); await page.keyboard.press('b'); await expect(page.getByText('You hold the highest bid')).toBeVisible()
})
test('single player: teams appear right after the mode, then setup keeps the choice @phone', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('button', { name: /Rajasthan Royals/ })).toBeHidden(); await page.getByRole('button', { name: 'Select mode: Single player' }).click(); await expect(page.locator('.pickb:not(.poolb):visible')).toHaveCount(11); await page.getByRole('button', { name: /Rajasthan Royals/ }).click()
  await expect(page.locator('.chosen')).toContainText('Rajasthan Royals'); await page.getByRole('button', { name: 'Change franchise' }).click(); await page.getByRole('button', { name: /Gujarat Titans/ }).click(); await expect(page.locator('.chosen')).toContainText('Gujarat Titans'); await noSideScroll(page); await page.getByRole('button', { name: 'Go to the briefing' }).click(); await expect(page.getByRole('heading', { name: 'Gujarat Titans briefing' })).toBeVisible()
})
test('pass is final for the player, disables Bid, shows in live action, and clears for the next player @phone', async ({ page }) => {
  await start(page, { team: 'GT' }); const act = page.getByRole('region', { name: 'Live action' }); await page.getByRole('button', { name: 'Pass', exact: true }).click(); await expect(page.getByRole('button', { name: /^Bid/ })).toBeDisabled(); await expect(page.getByRole('button', { name: 'Passed', exact: true })).toBeDisabled()
  await expect(act.getByText(/^GT passes on .* and is out of the bidding/)).toBeVisible(); await expect(act.locator('.chips .passed', { hasText: 'GT' })).toBeVisible(); await page.keyboard.press('b'); await expect(act.getByText(/^GT bids/)).toHaveCount(0); await expect(act.getByText(/^(?!GT)\w+ passes on .*: /).first()).toBeVisible({ timeout: 15_000 }); await noSideScroll(page)
  await act.getByRole('button', { name: /^DC / }).click(); await expect(act.getByRole('region', { name: 'Delhi Capitals details' })).toBeVisible()
  await page.getByRole('button', { name: 'Next player' }).click(); await yes(page); await expect(page.getByRole('button', { name: /^Bid/ })).toBeEnabled(); await expect(act.locator('.chips .passed', { hasText: 'GT' })).toHaveCount(0)
})
test('commentary: recorded voice plays the right clips without any device voice, and can be switched off', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); const w = window as unknown as { heard: number[] }; w.heard = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (at = 0, from = 0, len = 0) { const d = this.buffer!.getChannelData(0), r = this.buffer!.sampleRate; let peak = 0; for (let i = Math.floor(from * r); i < (from + len) * r; i++) peak = Math.max(peak, Math.abs(d[i] ?? 0)); w.heard.push(from); if (peak < 0.2) throw new Error('silent clip'); start.call(this, at, from, len) } })
  const { clips } = JSON.parse(readFileSync('apps/web/public/commentary/index.json', 'utf8')) as { clips: Record<string, [string, number, number]> }, heard = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard), plays = (id: string) => expect.poll(async () => (await heard()).some(x => Math.abs(x - (clips[id]![1] - 0.02)) < 0.002), { message: id, timeout: 45_000 }).toBe(true)
  await start(page, { team: 'GT' }); const cap = page.getByRole('region', { name: 'Commentary' }); await expect(page.getByRole('button', { name: 'Commentary voice on' })).toBeVisible(); const name = await page.locator('.who h1').innerText()
  await plays('i.' + name); await page.getByRole('button', { name: /^Bid/ }).click(); await page.getByRole('button', { name: 'Hammer' }).click(); const teams = { 'Gujarat Titans': 'GT', 'Chennai Super Kings': 'CSK', 'Mumbai Indians': 'MI', 'Royal Challengers Bengaluru': 'RCB', 'Kolkata Knight Riders': 'KKR', 'Sunrisers Hyderabad': 'SRH', 'Rajasthan Royals': 'RR', 'Delhi Capitals': 'DC', 'Punjab Kings': 'PBKS', 'Lucknow Super Giants': 'LSG' }
  await expect(cap).toContainText('SOLD!'); const [, to, buyer] = /SOLD! (To (?:the )?)?([A-Z][\w ]+?)!/.exec(await cap.innerText())!; await plays((to ? 'fb.' : 'fa.') + teams[buyer as keyof typeof teams]); expect((await page.locator('.v-team').innerText())).toBe(buyer)
  // The voice and the subtitles are separate switches, and both are remembered
  await page.getByRole('button', { name: 'Commentary voice on' }).click(); await expect(cap).toBeVisible(); await page.waitForTimeout(300); const n = (await heard()).length; await expect(page.getByText(/Lot 2/).first()).toBeVisible({ timeout: 14_000 }); await page.waitForTimeout(1000); expect((await heard()).length).toBe(n); await expect(cap.locator('p')).not.toHaveText(/SOLD/)
  await page.getByRole('button', { name: 'Subtitles on' }).click(); await expect(cap).toHaveCount(0); await page.getByRole('button', { name: 'Commentary voice off' }).click(); await expect.poll(async () => (await heard()).length, { timeout: 20_000 }).toBeGreaterThan(n); await expect(page.locator('.caption p')).toHaveCount(0); await page.getByRole('button', { name: 'Commentary voice on' }).click()
  await page.reload(); await expect(page.getByRole('button', { name: 'Commentary voice off' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Subtitles off' })).toBeVisible()
})
test('host controls sit under the player card, above live action, and can be hidden @phone', async ({ page }, info) => {
  await page.goto('/new/single?team=CSK'); await page.getByRole('button', { name: 'Go to the briefing' }).click(); await page.getByRole('button', { name: 'Start the auction' }).click(); const host = page.getByRole('region', { name: 'Host controls' }), y = async (n: string) => (await page.getByRole('region', { name: n }).boundingBox())!.y
  await expect(host).toBeVisible(); expect(await y('Current lot')).toBeLessThan(await y('Host controls')); expect(await y('Host controls')).toBeLessThan(await y('Live action')); const hammer = host.getByRole('button', { name: 'Hammer' }), phone = /phone/.test(info.project.name)
  if (phone) await expect(hammer).toBeHidden(); else await expect(hammer).toBeVisible(); await host.getByRole('button', { name: phone ? 'Show' : 'Hide' }).click(); if (phone) await expect(hammer).toBeVisible(); else await expect(hammer).toBeHidden(); await noSideScroll(page)
})
test('opening sequence: enter without sound, then the home screen is usable', async ({ browser }) => {
  const p = await (await browser.newContext()).newPage(); await p.goto('/'); await expect(p.getByRole('dialog', { name: /20th Anniversary/ })).toBeVisible(); await p.getByRole('button', { name: 'Enter without sound' }).click(); await expect(p.locator('#intro')).toHaveCount(0, { timeout: 8000 }); await p.getByRole('button', { name: 'Select mode: Single player' }).click(); await expect(p.locator('.pickb:not(.poolb):visible')).toHaveCount(11)
})
test('SOLD and UNSOLD get full animations in real time and a compact toast at speed', async ({ page }) => {
  await start(page); await page.getByRole('button', { name: /^Bid/ }).click(); await page.getByRole('button', { name: 'Hammer' }).click()
  await expect(page.locator('.verdict.sold .stamp')).toHaveText('SOLD'); await expect(page.locator('.confetti')).toBeAttached(); await expect(lot(page)).toHaveClass(/is-sold/)
  await expect(page.getByText(/Lot 2/).first()).toBeVisible({ timeout: 14_000 }); await page.getByRole('button', { name: 'Unsold', exact: true }).click(); await expect(page.locator('.verdict.unsold .stamp')).toHaveText('UNSOLD')
  await page.getByRole('button', { name: '15x' }).click(); await expect(page.locator('.mini')).toBeVisible({ timeout: 15_000 }); await expect(page.locator('.verdict')).toHaveCount(0)
})
test('the background follows the highest bidder and the sold banner takes the winner\'s colour', async ({ page }) => {
  test.setTimeout(120_000); const { AxeBuilder } = await import('@axe-core/playwright'), rgb = (h: string) => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ')})`, wash = page.locator('.wash:not(.in-lot)')
  for (const id of ['CSK', 'LSG', 'RR'] as const) {
    await start(page, { team: id }); await expect(wash).toHaveAttribute('data-team', ''); await page.getByRole('button', { name: /^Bid/ }).click(); await expect(wash).toHaveAttribute('data-team', id); await expect(page.locator('.wash.in-lot')).toHaveAttribute('data-team', id)
    expect(await wash.locator('i').last().evaluate(e => getComputedStyle(e).backgroundColor)).toBe(rgb(TEAMS[id].color))
    await page.waitForTimeout(700); if (await page.locator('.verdict').count() === 0) expect((await new AxeBuilder({ page }).exclude(OWNER_COLOURS).withRules(['color-contrast']).analyze()).violations.map(v => v.nodes.map(n => n.html))).toEqual([])
    await page.getByRole('button', { name: 'Sold', exact: true }).click(); const d = page.getByRole('dialog'); await d.getByLabel('Franchise').selectOption('KKR'); await d.getByLabel('Price in crore').fill('3'); await d.getByRole('button', { name: 'Mark sold' }).click()
    const band = page.locator('.v-to'); await expect(band).toContainText('Kolkata Knight Riders'); await expect(band).toContainText('₹3.00 Cr'); await expect(band).toHaveCSS('background-color', rgb(TEAMS.KKR.color)); await expect(page.locator('.stamp')).toHaveCSS('color', 'rgb(125, 255, 185)'); await expect(wash).toHaveAttribute('data-team', 'KKR')
    await expect(wash).toHaveAttribute('data-team', '', { timeout: 9000 })
  }
})
test('host tools: manual sold, purse edit, select set, undo a lot', async ({ page }) => {
  await start(page, { team: 'MI' }); await page.getByRole('button', { name: 'Sold', exact: true }).click(); const d = page.getByRole('dialog'); await d.getByLabel('Franchise').selectOption('GT'); await d.getByLabel('Price in crore').fill('3'); await d.getByRole('button', { name: 'Mark sold' }).click()
  const gt = page.getByRole('region', { name: 'Franchises' }).getByRole('button', { name: /GT/ }); await expect(gt).toContainText('₹5.75 Cr'); await expect(gt).toContainText('2 slots')
  await page.getByRole('button', { name: 'Reset', exact: true }).click(); await page.getByRole('button', { name: 'This lot only' }).click(); await yes(page); await expect(gt).toContainText('₹8.75 Cr')
  await page.getByRole('button', { name: 'Edit purses' }).click(); await page.getByLabel('GT purse, in crore').fill('60'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Close' }).click(); await expect(gt).toContainText('₹60.00 Cr')
  await page.getByRole('button', { name: 'All sets' }).click(); await page.getByRole('button', { name: 'Go to FA1' }).click(); await yes(page); await expect(page.getByText(/set FA1/)).toBeVisible()
})
test('acceleration round end to end, results and exports', async ({ page }) => {
  await start(page, { seconds: '5' }); await page.getByRole('button', { name: 'Unsold', exact: true }).click(); await page.getByRole('button', { name: 'Go to acceleration round' }).click(); await yes(page)
  await expect(page.getByRole('heading', { name: 'Acceleration round' })).toBeVisible(); await expect(page.getByText(/Nominated by/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Nominate player' }).click(); await page.getByLabel('Search players').fill('Nahid'); await page.getByRole('button', { name: 'Nominate Nahid Rana' }).click(); await page.getByRole('button', { name: /View nominations/ }).click()
  await expect(page.locator('li', { hasText: 'Nahid Rana' }).getByText(/Nominated by .*CSK/)).toBeVisible(); await page.getByRole('button', { name: 'Accept Nahid Rana' }).click()
  await page.getByRole('button', { name: 'Add player' }).click(); await page.getByRole('button', { name: /^Add all unsold/ }).click(); await page.getByRole('button', { name: /Proposed list \(2\)/ }).click(); await page.getByRole('button', { name: /^Move Nahid Rana down/ }).click(); await expect(page.locator('.order li').nth(1)).toContainText('Nahid Rana')
  await page.getByRole('button', { name: 'Finalise acceleration list' }).click(); await yes(page); await expect(page.getByRole('button', { name: 'Reopen list' })).toBeVisible(); await page.getByRole('button', { name: 'Start acceleration round' }).click(); await expect(page.getByText(/acceleration round/).first()).toBeVisible()
  await page.getByRole('button', { name: '15x' }).click(); await expect(page.getByRole('heading', { name: 'Auction results' })).toBeVisible({ timeout: 40_000 })
  for (const [b, ext, head] of [['Export CSV', 'csv', '\uFEFFLot'], ['Export JSON', 'json', '{'], ['Export PDF', 'pdf', '%PDF']] as const) { const [f] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: b }).click()]); expect(f.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`)); expect(readFileSync((await f.path())!, 'utf8').startsWith(head)).toBe(true) }
  await page.getByRole('button', { name: 'Audit log' }).click(); await expect(page.getByText(/Acceleration list finalised/).first()).toBeVisible(); await page.getByRole('button', { name: 'Home', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Finished auctions' })).toBeVisible()
})
test('the player pool is chosen inside a mode and carried into the setup', async ({ page }) => {
  for (const [mode, go] of [['Single player', /^Chennai Super Kings/], ['Multiplayer', 'Host a room']] as const) for (const [name, want] of [['Official', 'Official pool'], ['Custom', 'Custom pool']] as const) {
    await page.goto('/'); await page.getByRole('button', { name: `Select mode: ${mode}` }).click(); const b = page.locator('.mode-opts:visible').getByRole('button', { name: `${name} Player Pool` }); await b.click(); await expect(b).toHaveAttribute('aria-pressed', 'true'); await page.locator('.mode-opts:visible').getByRole('button', { name: go }).click(); await expect(page.getByRole('radio', { name: want })).toBeChecked()
  }
})
test('custom pool: upload CSV and Excel, fix an error, play only those players', async ({ page }) => {
  const X = await import('@e965/xlsx'); await page.goto('/new/single?team=CSK&pool=custom'); const file = page.locator('input[type=file]')
  await file.setInputFiles('data/samples/custom-pool-sample.csv'); await expect(page.getByText('14 players ready.')).toBeVisible()
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Player', 'Type', 'Base Price (Cr)'], ['Ana One', 'Batter', 0.5], ['Bo Two', 'Wizard', 1], ['Cy Three', 'Spinner', 0.3]]))
  for (const bookType of ['xlsx', 'biff8'] as const) await file.setInputFiles({ name: bookType === 'xlsx' ? 'p.xlsx' : 'p.xls', mimeType: 'application/octet-stream', buffer: X.write(wb, { type: 'buffer', bookType }) })
  await expect(page.getByText('1 row needs fixing before you can start.')).toBeVisible(); await expect(page.getByRole('button', { name: 'Go to the briefing' })).toBeDisabled(); await page.getByLabel('role for Bo Two').fill('Pace bowler'); await expect(page.getByText('3 players ready.')).toBeVisible()
  await page.getByRole('button', { name: 'Go to the briefing' }).click(); await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(page.getByRole('heading', { name: 'Ana One', level: 1 })).toBeVisible(); await page.getByRole('button', { name: 'All sets' }).click(); await expect(page.locator('.setmenu ol > li')).toHaveCount(1); await expect(page.locator('.rows li')).toHaveCount(3)
})
test('leaving saves the auction and resuming restores it', async ({ page }) => {
  await start(page); await page.getByRole('button', { name: /^Bid/ }).click(); await page.getByRole('button', { name: 'Hammer' }).click(); await page.getByRole('button', { name: 'Leave' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
  await page.getByRole('button', { name: 'Resume your auction' }).click(); await expect(page.getByText('Picked up where you left off').first()).toBeVisible(); await expect(page.getByRole('region', { name: 'Franchises' }).getByRole('button', { name: /CSK/ })).toContainText('6 slots')
})
test('multiplayer: open lobby, live bids, spectator, reconnect', async ({ browser, page }) => {
  await page.goto('/new/host'); await page.getByLabel('Your name').fill('Asha'); await page.getByText('Wisher mode').click(); await expect(page.getByText('Every other team gets its own invite link')).toBeVisible(); await page.getByRole('button', { name: 'Create room' }).click(); await expect(page.getByRole('heading', { name: /^Room / })).toBeVisible(); const code = page.url().split('/').pop()!
  const ctx = await browser.newContext(), g = await tab(ctx); await g.goto('/room/' + code); await g.getByLabel('Your name').fill('Ravi'); await g.getByRole('button', { name: 'Join room' }).click(); await expect(g.getByRole('button', { name: /Chennai.*Taken by Asha/ })).toBeDisabled(); await g.getByRole('button', { name: /Mumbai Indians/ }).click(); await expect(g.getByRole('heading', { name: 'Mumbai Indians briefing' })).toBeVisible()
  const sctx = await browser.newContext(), s = await tab(sctx); await s.goto('/'); await s.getByRole('button', { name: 'Select mode: Spectate' }).click(); await s.getByRole('region', { name: 'Spectate' }).getByLabel('Room code').fill(code); await s.getByRole('button', { name: 'Watch' }).click(); await expect(s.getByText('You are watching.')).toBeVisible()
  await expect(s.getByRole('heading', { name: 'Unassigned teams (8)' })).toBeVisible(); await s.getByRole('button', { name: /Kolkata Knight Riders/ }).click(); await expect(s.getByRole('region', { name: 'Kolkata Knight Riders details' })).toContainText('Unassigned, view only'); await expect(s.getByRole('button', { name: /Copy|Bid|Nominate|Replace/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Start the auction' }).click(); await g.getByRole('button', { name: /^Bid/ }).click(); for (const x of [page, s]) await expect(x.locator('.leader')).toContainText('Mumbai Indians')
  await expect(s.getByRole('button', { name: /^Bid/ })).toHaveCount(0); await expect(g.getByRole('region', { name: 'Host controls' })).toHaveCount(0); const [a, b] = await Promise.all([secs(page), secs(g)]); expect(Math.abs(a - b)).toBeLessThanOrEqual(1)
  await ctx.setOffline(true); await g.evaluate(() => 0); await g.reload().catch(() => {}); await ctx.setOffline(false); await g.goto('/room/' + code); await expect(g.locator('.leader')).toContainText('That is you')
  await page.getByRole('button', { name: 'Hammer' }).click(); await expect(s.locator('.stamp')).toHaveText('SOLD'); await expect(g.locator('.stamp')).toHaveText('SOLD')
})
test('host-assigned link opens the right franchise and hides its token', async ({ browser, page, request }) => {
  const r = await (await request.post('/api/rooms', { data: { mode: 'assigned', name: 'Host', team: 'CSK' } })).json(); await page.goto('/'); await page.evaluate(([c, t]) => localStorage.setItem('seat:' + c, t), [r.code, r.token]); await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); await page.goto('/room/' + r.code)
  await expect(page.locator('.links input')).toHaveCount(9); const urls = await page.locator('.links input').evaluateAll(async els => { for (let i = 0; i < 50 && els.some(e => !(e as HTMLInputElement).value.includes('token=')); i++) await new Promise(r => setTimeout(r, 100)); return els.map(e => (e as HTMLInputElement).value) }); expect(urls).toHaveLength(9); expect(new Set(urls).size).toBe(9); expect(urls.every(u => /\/room\/\w{6}\?team=\w+&token=/.test(u))).toBe(true)
  await page.locator('.links li', { hasText: 'RR' }).getByRole('button', { name: 'Copy link' }).click(); await expect(page.getByText('Link copied.')).toBeVisible(); const url = new URL(await page.evaluate(() => navigator.clipboard.readText()))
  const g = await tab(await browser.newContext()); await g.goto(url.pathname + url.search); await expect(g.getByText('You have been invited to run Rajasthan Royals.')).toBeVisible(); expect(g.url()).not.toContain('token'); await g.getByLabel('Your name').fill('Ravi'); await g.getByRole('button', { name: 'Join room' }).click(); await expect(g.getByText('You have RR.')).toBeVisible()
})
test('shows a reconnecting state when the server connection drops', async ({ page, request }) => {
  const r = await (await request.post('/api/rooms', { data: { mode: 'open', name: 'Host', team: 'CSK' } })).json(); let cut = () => {}; let block = false
  await page.routeWebSocket('**/ws', ws => { if (block) return ws.close(); const up = ws.connectToServer(); cut = () => { block = true; void up.close(); void ws.close() } }); await page.goto('/'); await page.evaluate(([c, t]) => localStorage.setItem('seat:' + c, t), [r.code, r.token]); await page.goto('/room/' + r.code); await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(lot(page)).toBeVisible()
  cut(); await expect(page.getByText(/Connection lost. Reconnecting/)).toBeVisible(); block = false; await expect(page.getByText(/Connection lost/)).toHaveCount(0, { timeout: 15_000 })
})
test('PWA: installable manifest, and single player works offline after the first visit', async ({ page, context }) => {
  await page.goto('/'); const m = await (await page.request.get('/manifest.webmanifest')).json(); expect(m.icons.map((i: { sizes: string; purpose: string }) => i.sizes + i.purpose).sort()).toEqual(['192x192any', '192x192maskable', '512x512any', '512x512maskable'])
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller); await context.setOffline(true); await page.goto('/new/single?team=RR'); await page.getByRole('button', { name: 'Go to the briefing' }).click(); await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(lot(page)).toBeVisible(); await expect(page.getByText('Offline: single player only')).toBeVisible()
})
test('accessibility: no serious axe findings on the main screens', async ({ page }) => {
  const { AxeBuilder } = await import('@axe-core/playwright'); const check = async (n: string) => { const r = await new AxeBuilder({ page }).exclude(OWNER_COLOURS).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze(); expect(r.violations.map(v => `${n}: ${v.id} ${v.nodes.slice(0, 3).map(x => x.target + ' ' + x.any.map(a => a.message)).join(' | ')}`)).toEqual([]) }
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/'); await expect(page.locator('.fr')).toHaveCount(10); await check('home'); await page.getByRole('button', { name: 'Select mode: Single player' }).click(); await check('home, team choice'); await page.goto('/new/single?team=CSK'); await check('setup'); await start(page); await page.getByRole('button', { name: 'Pause' }).first().click(); await check('stage'); await page.getByRole('button', { name: 'Go to acceleration round' }).click(); await yes(page); await expect(page.getByRole('heading', { name: 'Acceleration round' })).toBeVisible(); await check('prep')
  await page.getByRole('button', { name: 'Finish auction' }).click(); await yes(page); await expect(page.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await check('results')
})

const PNG = 'https://upload.wikimedia.org/wikipedia/commons/x/drawn.svg'
/** Stands in for Wikipedia. The requests still pass the server's real content security policy. */
const wiki = async (p: Page, o: { faces?: number; born?: number; about?: string; broken?: boolean; missing?: boolean; down?: boolean } = {}) => {
  let looked = 0
  await p.route('https://en.wikipedia.org/**', r => {
    const u = new URL(r.request().url()), t = u.searchParams.get('titles')!.split('|'), headers = { 'access-control-allow-origin': '*' }; if (o.down) return r.abort()
    if (t[0]!.startsWith('File:')) return r.fulfill({ headers, json: { query: { pages: [{ imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/File:Drawn.svg', extmetadata: { Artist: { value: '<a href="x">Test Artist</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] }] } } })
    looked++; const year = Number(/born (\d{4})/.exec(t.at(-1)!)?.[1]) - 1 + (o.born ?? 0)
    return r.fulfill({ headers, json: { query: { pages: o.missing ? [{ title: t[0], missing: true }] : [{ title: t[0], description: o.about ?? 'Indian cricketer', pageimage: 'Drawn.svg', thumbnail: { source: PNG }, categories: [{ title: `Category:${year} births` }] }] } } })
  })
  await p.route('https://upload.wikimedia.org/**', r => o.broken ? r.fulfill({ status: 404 }) : r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/svg+xml', body: drawFace({ faces: o.faces }) }))
  return () => looked
}
const box = (p: Page) => p.locator('.photo').evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height] })

test('player photo: a checked, front-facing portrait fills the same box, with its credit', async ({ page }) => {
  await wiki(page); await start(page); const img = page.locator('.photo img'); await expect(img).toBeVisible(); await expect(img).toHaveAttribute('alt', (await page.locator('.who h1').innerText()) + ', portrait')
  expect(await box(page)).toEqual([128, 152]); const r = await img.evaluate((e: HTMLImageElement) => { const b = e.getBoundingClientRect(), q = e.parentElement!.getBoundingClientRect(); return { shape: b.width / b.height / (e.naturalWidth / e.naturalHeight), covers: b.left <= q.left && b.top <= q.top && b.right >= q.right && b.bottom >= q.bottom } })
  expect(r.shape).toBeCloseTo(1, 1); expect(r.covers).toBe(true); await expect(page.getByRole('link', { name: 'Photo: Test Artist, CC BY-SA 4.0, cropped' })).toHaveAttribute('href', /^https:\/\/commons\.wikimedia\.org/)
  await page.getByRole('button', { name: 'Next player' }).click(); await yes(page); await expect(img).toBeVisible(); await expect(img).toHaveAttribute('alt', (await page.locator('.who h1').innerText()) + ', portrait')
})
for (const [why, o] of Object.entries({ 'no page exists': { missing: true }, 'the page is about someone of another age': { born: 9 }, 'the page is about a namesake who is not a cricketer': { about: 'Indian actor' }, 'the picture will not load': { broken: true }, 'nobody faces the camera': { faces: 0 }, 'two people are in the picture': { faces: 2 }, 'the site cannot be reached': { down: true } }))
  test(`player photo: initials stay when ${why}`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await wiki(page, o); await start(page); await page.waitForTimeout(1500)
    await expect(page.locator('.photo img')).toHaveCount(0); await expect(page.locator('.photo')).toHaveText(/^[A-Z]{1,3}$/); expect(await box(page)).toEqual([128, 152]); await expect(page.locator('.credit')).toHaveCount(0); expect(errors).toEqual([])
  })

test('the 20th Anniversary branding and the title stay at the top of every page while scrolling @phone', async ({ page }) => {
  await wiki(page, { missing: true })
  const stays = async () => {
    for (const end of [false, true]) {
      await page.evaluate(e => scrollTo({ top: e ? document.documentElement.scrollHeight : 0, behavior: 'instant' }), end)
      for (const t of [page.locator('.anniv b'), page.locator('.brand span')]) {
        await expect(t).toBeInViewport({ ratio: 1 })
        expect(await t.evaluate(e => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit?.closest('.top') && r.bottom < 130 })).toBe(true)
      }
    }
  }
  await page.goto('/'); await expect(page.locator('.anniv b')).toHaveText('IPL 20th Anniversary'); await expect(page.locator('.brand span')).toHaveText('IPL 2027Mock Auction'); await expect(page.locator('.flags li')).toHaveCount(10); await stays(); await noSideScroll(page)
  await page.goto('/new/single'); await stays(); await page.goto('/new/host'); await stays(); await page.goto('/new/single?team=CSK'); await stays()
  await page.getByRole('button', { name: 'Go to the briefing' }).click(); await stays(); await noSideScroll(page)
  await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(lot(page)).toBeVisible(); await stays(); await noSideScroll(page)
  await openHost(page); await page.getByRole('button', { name: 'Finish auction' }).click(); await yes(page); await expect(page.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await stays(); await noSideScroll(page)
})

test('every player is introduced before bidding opens @phone', async ({ page }) => {
  await page.goto('/new/single?team=CSK'); await page.getByRole('button', { name: 'Go to the briefing' }).click(); await page.getByRole('button', { name: 'Start the auction' }).click(); const t = Date.now(), b = page.getByRole('button', { name: /^Bid/ })
  await expect(page.locator('.leader')).toHaveText('Meet the player'); await expect(b).toBeDisabled(); await expect(page.getByText('Bidding opens when the introduction ends')).toBeVisible(); await expect(page.locator('.caption p')).toHaveText(/first.* Incoming Mayank Agarwal, capped Indian right-handed batsman\.$/i); await expect(page.locator('.facts')).toContainText(/(Left|Right)-handed bat/)
  await expect(page.locator('.a-bid')).toHaveCount(0); await expect(b).toBeEnabled(); expect(Date.now() - t).toBeGreaterThan(3500); expect(Date.now() - t).toBeLessThan(9500); await expect.poll(() => secs(page)).toBeGreaterThanOrEqual(28)
})
test('sold screen shows the team and price equally bold, the price no smaller, and the disclaimer is bold white @phone', async ({ page }) => {
  const look = (s: string) => page.locator(s).first().evaluate(e => { const c = getComputedStyle(e); return [c.color, c.fontWeight, c.fontSize] }); await wiki(page, { missing: true })
  await page.goto('/'); for (const s of ['.hero .disclaimer', '.ground .disclaimer']) { await expect(page.locator(s)).toHaveText('Unofficial fan project. Not connected with the BCCI, the IPL or any franchise.'); expect((await look(s)).slice(0, 2)).toEqual(['rgb(255, 255, 255)', '700']) }
  await start(page, { team: 'RCB' }); await page.getByRole('button', { name: /^Bid/ }).click(); await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.v-team')).toBeVisible()
  const [t, m] = [await look('.v-team'), await look('.v-price')]; expect(t[1]).toBe(m[1]); // the price may be a little larger in landscape, never smaller
  const px = (q: string) => page.locator(q).evaluate(e => parseFloat(getComputedStyle(e).fontSize)), k = (await px('.v-price')) / (await px('.v-team')); expect(k).toBeGreaterThanOrEqual(1); expect(k).toBeLessThan(1.25); expect(Number(t[1])).toBeGreaterThanOrEqual(700); const w = (s: string) => page.locator(s).evaluate(e => e.scrollWidth); expect(await w('.v-team')).toBeGreaterThanOrEqual(await w('.v-price')); await noSideScroll(page)
})
test('commentary keeps up with the bidding: the spoken price is the current price', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    const w = window as unknown as { said: [number, number][]; bids: [number, string][] }; w.said = []; w.bids = []; const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (at = 0, from = 0, len = 0) { w.said.push([performance.now() + (at - this.context.currentTime) * 1000, from]); start.call(this, at, from, len) }
    let last = ''; new MutationObserver(() => { const x = document.querySelector('.action li.a-bid')?.textContent ?? ''; if (x && x !== last) { last = x; w.bids.push([performance.now(), x]) } }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  const { clips } = JSON.parse(readFileSync('apps/web/public/commentary/index.json', 'utf8')) as { clips: Record<string, [string, number, number]> }
  await start(page, { team: 'GT', seed: '7' }); await page.getByRole('button', { name: 'All sets' }).click(); await page.getByRole('button', { name: 'Go to AL1' }).click(); await yes(page); await page.waitForTimeout(40_000)
  const { said, bids } = await page.evaluate(() => { const w = window as unknown as { said: [number, number][]; bids: [number, string][] }; return { said: w.said, bids: w.bids } })
  const lakh = (t: string) => { const m = /₹([\d.]+) (Cr|lakh)/.exec(t)!; return Math.round(Number(m[1]) * (m[2] === 'Cr' ? 100 : 1)) }
  const lag = bids.map(([t, x], i) => { const l = lakh(x), end = bids[i + 1]?.[0] ?? Infinity, hit = said.find(([s, from]) => s >= t - 30 && s < end + 30 && ['c.', 'h.', 'k.'].some(k => clips[k + l] && Math.abs(from - (clips[k + l]![1] - 0.02)) < 0.002)); return { gap: end - t, lag: hit ? hit[0] - t : null } }), called = lag.filter(x => x.lag !== null).map(x => x.lag!).sort((a, b) => a - b)
  console.log(`bids ${bids.length}, called ${called.length}, median lag ${Math.round(called[called.length >> 1]!)} ms, slowest ${Math.round(called.at(-1)!)} ms`)
  const names = Object.entries({ CSK: 'Chennai', MI: 'Mumbai', RCB: 'Royal|Bengaluru', KKR: 'Kolkata', SRH: 'Sunrisers', RR: 'Rajasthan', DC: 'Delhi', PBKS: 'Punjab', GT: 'Gujarat', LSG: 'Lucknow' }), first = bids.map(([t, x]) => { const id = names.find(([k, n]) => new RegExp(`^(${k}|${n})`).test(x))![0], h = said.find(([s, from]) => s >= t - 30 && s < t + 1200 && ['at.' + id, 'ty.' + id, 'bi.' + id, 'en0.' + id, 'en1.' + id, 'c.' + lakh(x), 'h.' + lakh(x), 'k.' + lakh(x)].some(k => clips[k] && Math.abs(from - (clips[k]![1] - 0.02)) < 0.002)); return h ? h[0] - t : 9999 }).sort((a, b) => a - b)
  console.log(`call starts after: median ${Math.round(first[first.length >> 1]!)} ms, 90th ${Math.round(first[Math.floor(first.length * 0.9)]!)} ms`); expect(first[Math.floor(first.length * 0.9)]!).toBeLessThan(400)
  expect(bids.length).toBeGreaterThan(8); expect(called.length / bids.length).toBeGreaterThan(0.8); expect(called[called.length >> 1]!).toBeLessThan(900); for (const x of lag) if (x.gap > 2200) expect(x.lag).not.toBeNull()
})

test('the auctioneer fills silence, then closes: once, twice, thrice, sold', async ({ page }) => {
  test.setTimeout(150_000)
  await page.addInitScript(() => { const w = window as unknown as { cap: string[] }; w.cap = []; new MutationObserver(() => { const x = document.querySelector('.caption p')?.textContent ?? ''; if (x && x !== w.cap.at(-1)) w.cap.push(x) }).observe(document, { subtree: true, childList: true, characterData: true }) })
  await start(page, { team: 'MI', seconds: '10' }); await page.getByRole('button', { name: 'Pause' }).first().click(); await page.getByRole('button', { name: 'Edit purses' }).click(); for (const t of ['CSK', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG']) { await page.getByLabel(`${t} purse, in crore`).fill('0'); await page.keyboard.press('Enter') } await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Next player' }).click(); await yes(page); if (await page.getByRole('button', { name: 'Resume' }).count()) await page.getByRole('button', { name: 'Resume' }).first().click(); await expect(lot(page)).toContainText('Lot 2'); await page.locator('.bidbtn:enabled').click({ timeout: 20_000 }); await expect(page.locator('.stamp')).toHaveText('SOLD', { timeout: 15_000 }); await page.waitForTimeout(300)
  const cap = await page.evaluate(() => (window as unknown as { cap: string[] }).cap), i = cap.findLastIndex(x => /^(Mumbai is opening|Mumbai takes the opening|We have an opening bid from Mumbai|The Mumbai Indians open|And Mumbai gets us)/.test(x)); expect(cap[i]).toMatch(/[!.] (\d+ lakh|\d+ crore( \d+)?)!$/); const price = cap[i]!.replace(/^.*?[!.] (?=\d)/, ''), at = (r: RegExp) => cap.findIndex((x, k) => k > i && r.test(x)), order = [at(/other bids|all through|Anybody else/), at(/going once…/i), at(/going twice…/i), at(/SOLD!/)]; expect(order.every(x => x > 0)).toBe(true); expect([...order].sort((a, b) => a - b)).toEqual(order); expect(cap[order[3]!]).toMatch(/SOLD! (To the )?Mumbai Indians!/); expect(cap[order[3]!]).toContain(price)
})
test('team banners use jersey fabrics with no lettering, and every name stays readable @phone', async ({ page }) => {
  await wiki(page, { missing: true }); await page.goto('/'); await expect(page.locator('.flags li')).toHaveCount(10); const kits = await page.locator('.flags li').evaluateAll(e => e.map(x => decodeURIComponent(getComputedStyle(x).getPropertyValue('--kit')))); expect(new Set(kits).size).toBe(10); for (const k of kits) { expect(k).toContain('<svg'); expect(k).not.toMatch(/<text|<image|https?:\/\/(?!www\.w3\.org)/) }
  for (const a of await page.locator('.flags a').all()) expect(await a.evaluate(e => { const s = e.querySelector('span')!; return s.scrollWidth <= e.clientWidth + 1 })).toBe(true); await noSideScroll(page)
})

test('commentary never falls back to the device voice, even with out-of-date or dropped recordings', async ({ page }) => {
  await page.addInitScript(() => { const w = window as unknown as { device: string[]; heard: number; SpeechSynthesisUtterance: unknown }; w.device = []; w.heard = 0; w.SpeechSynthesisUtterance = class { constructor(public text: string) {} }; Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'en-IN' }], cancel() {}, speak(u: { text: string; onend?: () => void }) { w.device.push(u.text); setTimeout(() => u.onend?.(), 500) } } }); const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { w.heard++; start.apply(this, a) } })
  const seen: Record<string, number> = {}, old = readFileSync('apps/web/public/commentary/WK1.mp3')
  await page.route('**/commentary/*.mp3*', r => { const f = new URL(r.request().url()).pathname, n = (seen[f] = (seen[f] ?? 0) + 1); return n > 1 ? r.continue() : /common/.test(f) ? r.fulfill({ body: old, contentType: 'audio/mpeg' }) : r.abort() })
  await start(page, { team: 'GT' }); await page.getByRole('button', { name: /^Bid/ }).click(); await page.waitForTimeout(12_000)
  const got = await page.evaluate(() => { const w = window as unknown as { device: string[]; heard: number }; return [w.device, w.heard] as const }); expect(got[0]).toEqual([]); expect(got[1]).toBeGreaterThan(4); await expect(page.getByText('could not be loaded')).toHaveCount(0)
})

/** Nothing a spectator sees may bid, pass, manage or host. */
const readOnly = async (p: Page) => { await expect(p.getByRole('button', { name: /^(Bid|Pass|Hammer|Pause|Resume|Reset|Finish auction|Sold|Unsold|Next|All sets|Edit purses|Nominate|View Auction|Start the auction|4x|15x)/ })).toHaveCount(0); await expect(p.getByRole('region', { name: 'Host controls' })).toHaveCount(0); await expect(p.locator('.bidbar, kbd, .money input')).toHaveCount(0); await expect(p.getByRole('button', { name: 'Leave auction' })).toHaveCount(1) }
const setsUp = async (p: Page, title: RegExp) => { await p.getByRole('button', { name: 'Select mode: Single player' }).click(); await p.getByRole('button', { name: title }).click(); await p.getByRole('button', { name: 'Go to the briefing' }).click(); await p.getByRole('button', { name: 'Start the auction' }).click(); await openHost(p); await p.locator('.bidbtn:enabled').waitFor({ timeout: 12_000 }) }
test('viewer link: a single-player auction is watched live, read-only, with its own sound and subtitles @phone', async ({ browser, page }) => {
  test.setTimeout(120_000); const { AxeBuilder } = await import('@axe-core/playwright')
  await page.goto('/'); await setsUp(page, /^Chennai Super Kings/); await page.getByRole('button', { name: 'Pause' }).first().click(); await page.getByRole('button', { name: 'View Auction' }).click(); const box = page.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/\/watch\/\w{6}\?token=/); await expect(page.getByText('Live. 0 people watching.')).toBeVisible(); const url = new URL(await box.inputValue())
  const v = await (await browser.newContext({ viewport: page.viewportSize() })).newPage(); await v.goto(url.pathname + url.search); await expect(v.getByText('Spectator view')).toBeVisible(); expect(v.url()).not.toContain('token'); await expect(page.getByText('Live. 1 person watching.')).toBeVisible(); await page.getByRole('button', { name: 'Close' }).click()
  await readOnly(v); await noSideScroll(v); await page.getByRole('button', { name: 'Resume' }).first().click(); await page.locator('.bidbtn').click(); await expect(v.locator('.leader')).toContainText('Chennai Super Kings'); await expect(v.locator('.wash:not(.in-lot)')).toHaveAttribute('data-team', 'CSK'); expect(Math.abs((await secs(page)) - (await secs(v)))).toBeLessThanOrEqual(1)
  await v.keyboard.press('b'); await v.waitForTimeout(300); await expect(v.locator('.leader')).not.toContainText('That is you')
  const cap = v.getByRole('region', { name: 'Commentary' }); await v.getByRole('button', { name: 'Commentary voice on' }).click(); await expect(cap).toBeVisible(); await v.getByRole('button', { name: 'Subtitles on' }).click(); await expect(cap).toHaveCount(0); await v.getByRole('button', { name: 'Subtitles off' }).click(); await expect(cap).toBeVisible(); await v.getByRole('button', { name: 'Volume' }).click(); await expect(v.getByRole('slider', { name: 'Voice volume' })).toBeDisabled(); await v.getByRole('button', { name: 'Close' }).click()
  expect((await new AxeBuilder({ page: v }).exclude(OWNER_COLOURS).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map(x => x.id + ' ' + x.nodes.map(n => n.html).join())).toEqual([])
  await page.getByRole('button', { name: 'Hammer' }).click(); await expect(v.locator('.stamp')).toHaveText('SOLD'); await expect(cap).toContainText(/SOLD/); expect(await v.locator('.v-to').innerText()).toBe(await page.locator('.v-to').innerText()); await readOnly(v)
  await v.getByRole('button', { name: 'Leave auction' }).click(); await v.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); await expect(v.getByText('Spectator view')).toBeVisible(); await v.reload(); await expect(v.getByText('Spectator view')).toBeVisible(); await v.getByRole('button', { name: 'Leave auction' }).click(); await v.getByRole('dialog').getByRole('button', { name: 'Leave' }).click(); await expect(v.getByRole('button', { name: 'Select mode: Spectate' })).toBeVisible()
  // The end reaches viewers too, without the host's audit log
  const w = await tab(await browser.newContext()); await w.goto(url.pathname + url.search); await expect(w.getByText('Spectator view')).toBeVisible(); await page.getByRole('button', { name: 'Finish auction' }).click(); await yes(page); await expect(w.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await expect(w.getByText('1 sold')).toBeVisible(); await expect(w.getByRole('button', { name: 'Audit log' })).toHaveCount(0)
})
test('viewer link: a room is watched without a seat, and replacing the link ends the old one', async ({ browser, page }) => {
  test.setTimeout(150_000)
  await page.goto('/new/host'); await page.getByLabel('Your name').fill('Asha'); await page.getByRole('button', { name: 'Create room' }).click(); await expect(page.getByRole('heading', { name: /^Room / })).toBeVisible(); const code = page.url().split('/').pop()!
  // A participant sees the button at once, and the link as soon as the host has created it
  const g = await tab(await browser.newContext()); await g.goto('/room/' + code); await g.getByLabel('Your name').fill('Ravi'); await g.getByRole('button', { name: 'Join room' }).click(); await g.getByRole('button', { name: 'View Auction' }).click(); await expect(g.getByText('The host has not opened this auction to viewers yet')).toBeVisible()
  await page.getByRole('button', { name: 'View Auction' }).click(); const box = page.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/token=/); const url = await box.inputValue(); await expect(g.getByRole('textbox', { name: 'Viewer link' })).toHaveValue(url); await expect(g.getByRole('button', { name: 'Replace link' })).toHaveCount(0)
  const v = await tab(await browser.newContext()); await v.goto('/'); await v.getByRole('button', { name: 'Select mode: Spectate' }).click(); await v.getByLabel('Room code or viewer link').fill(url); await v.getByRole('button', { name: 'Watch' }).click(); await expect(v.getByText('You are watching.')).toBeVisible(); await expect(page.getByText('1 person watching.')).toBeVisible(); await readOnly(v); await page.getByRole('button', { name: 'Close' }).click(); await expect(page.locator('.people li')).toHaveCount(2)
  await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(v.getByRole('region', { name: 'Current lot' })).toBeVisible(); await readOnly(v); await page.getByRole('button', { name: 'View Auction' }).click(); await page.getByRole('button', { name: 'Replace link' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Replace link' }).last().click(); await expect(v.getByText('The host replaced this viewer link.')).toBeVisible()
})
test('the host can open the spectator view on the same screen and come back', async ({ page }) => {
  await page.goto('/'); await setsUp(page, /^Mumbai Indians/); await page.getByRole('button', { name: 'View Auction' }).click(); await page.getByRole('button', { name: 'Open spectator view' }).click(); await readOnly(page); await page.keyboard.press('b'); await page.getByRole('button', { name: 'Leave auction' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click(); await expect(page.getByRole('region', { name: 'Host controls' })).toBeVisible()
})
test('inside Claude, viewers follow through the live room, recover lost messages, and only the owner can share', async ({ browser }) => {
  const file = 'apps/web/dist-single/index.html'; test.skip(!existsSync(file), 'Run npm run build:html first'); test.setTimeout(120_000)
  // A stand-in for Claude's live room: same calls, same 4 KiB limit, and one message in eight goes missing.
  const fake = (owner: boolean) => { const me = Math.random().toString(36).slice(2), sent = { n: 0, big: 0 }; Object.assign(globalThis, { sent, claude: { use: async (k: string) => k === 'user' ? { canEdit: async () => owner } : k !== 'room' ? null : { join: async (name: string) => {
    const ch = new BroadcastChannel(name), peers = new Map<string, any>(), on: ((m: any) => void)[] = [], hear: ((c: any) => void)[] = []; let mine = {}
    const tell = (joined: any[], updated: any[]) => { for (const f of hear) f({ peers: [...peers.values()], joined, updated, left: [] }) }, seen = (peer: string, presence: object, back: boolean) => { const p = { peer, presence, sameTab: peer === me, kind: 'viewer' }, had = peers.has(peer); peers.set(peer, p); tell(had ? [] : [p], had ? [p] : []); if (back) ch.postMessage({ k: 'here', peer: me, p: mine }) }
    ch.onmessage = e => { const m = e.data; if (m.k === 'msg') for (const f of on) f({ data: m.data, peer: m.peer }); else if (m.k === 'bye') { peers.delete(m.peer); tell([], []) } else seen(m.peer, m.p, m.k === 'hi') }
    setTimeout(() => { seen(me, {}, false); ch.postMessage({ k: 'hi', peer: me, p: mine }) }, 20)
    return { emit: async (_t: string, data: unknown) => { if (!owner) throw { code: 'not_permitted' }; const size = JSON.stringify(data).length; sent.big = Math.max(sent.big, size); if (size > 4096) throw { code: 'invalid_argument' }; if (++sent.n % 8) ch.postMessage({ k: 'msg', peer: me, data }) }, on: (_t: string, f: any) => { on.push(f); return () => on.splice(on.indexOf(f), 1) }, presence: async (p: object) => { mine = { ...mine, ...p }; ch.postMessage({ k: 'here', peer: me, p: mine }) }, onPeers: (f: any) => { hear.push(f); return () => hear.splice(hear.indexOf(f), 1) }, leave: async () => { ch.postMessage({ k: 'bye', peer: me }); ch.close() } }
  } } } }) }
  const ctx = await browser.newContext(); await ctx.route('http://portal.test/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ contentType: 'text/html', body: readFileSync(file, 'utf8') }) : r.fulfill({ status: 404 }))
  const h = await tab(ctx); await h.addInitScript(fake, true); await h.goto('http://portal.test/'); await setsUp(h, /^Chennai Super Kings/); await h.getByRole('button', { name: 'Pause' }).first().click(); await h.getByRole('button', { name: 'View Auction' }).click(); const box = h.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/^https:\/\/claude\.ai\/artifact\/\w+#watch-[a-z2-9]{8}$/); const hash = new URL(await box.inputValue()).hash
  const v = await tab(ctx); await v.addInitScript(fake, false); await v.goto('http://portal.test/' + hash); await expect(v.getByText('Spectator view')).toBeVisible({ timeout: 15_000 }); await readOnly(v); await expect(h.getByText('Live. 1 person watching.')).toBeVisible(); await h.getByRole('button', { name: 'Close' }).click(); await h.getByRole('button', { name: 'Resume' }).first().click()
  await h.locator('.bidbtn').click(); await expect(v.locator('.leader')).toContainText('Chennai Super Kings', { timeout: 12_000 }); await h.getByRole('button', { name: 'Hammer' }).click(); await expect(v.locator('.stamp')).toHaveText('SOLD'); await expect(v.getByText(/Lot 2/).first()).toBeVisible({ timeout: 15_000 })
  await h.getByRole('button', { name: 'Finish auction' }).click(); await yes(h); await expect(v.getByRole('heading', { name: 'Auction results' })).toBeVisible({ timeout: 15_000 }); await expect(v.getByText('1 sold')).toBeVisible({ timeout: 15_000 }); expect(await h.evaluate(() => (globalThis as any).sent.big)).toBeLessThanOrEqual(4096)
  const x = await tab(ctx); await x.addInitScript(fake, false); await x.goto('http://portal.test/'); await setsUp(x, /^Mumbai Indians/); await x.getByRole('button', { name: 'View Auction' }).click(); await expect(x.getByText('Only the owner of this portal can share')).toBeVisible()
})
test('sold screen: tick, SOLD, player and logo share one centre line, with the logo left in landscape and above the team in portrait, on the stripes at its own shape @phone', async ({ page }) => {
  await start(page, { team: 'RCB' }); await openHost(page); await page.locator('.bidbtn:enabled').click(); await page.getByRole('button', { name: 'Hammer' }).click(); await page.locator('.v-kit').waitFor(); await page.getByRole('button', { name: 'Pause' }).first().click(); await page.waitForTimeout(1600)
  const size = page.viewportSize()!; for (const v of [size, { width: size.height, height: size.width }]) {
    await page.setViewportSize(v); await page.waitForTimeout(150); const r = await page.evaluate(() => { const R = (s: string) => document.querySelector(s)!.getBoundingClientRect(), b = R('.verdict'), mid = (x: DOMRect) => Math.abs(x.left + x.width / 2 - b.left - b.width / 2), c = R('.v-kit .crest'), k = R('.v-kit'), y = ['.mark', '.stamp', '.v-name', '.v-kit'].map(s => R(s).top); return { off: Math.max(...['.mark', '.stamp', '.v-name', '.v-team'].map(s => mid(R(s)))), wide: b.width / b.height > 1.3, left: k.right <= R('.v-team').left + 1 && k.left - b.left < 2 && R('.v-team').right <= R('.v-price').left + 1, stacked: mid(c) < 1.5 && k.bottom <= R('.v-team').top + 1, grow: parseFloat(getComputedStyle(document.querySelector('.v-price')!).fontSize) / parseFloat(getComputedStyle(document.querySelector('.v-team')!).fontSize), ratio: c.width / c.height, inside: c.top >= k.top && c.bottom <= k.bottom && c.left >= k.left && c.right <= k.right, order: y.every((t, i) => !i || t > y[i - 1]!), fits: R('.v-to').bottom <= b.bottom && R('.mark').top >= b.top } })
    expect(r.off).toBeLessThan(1.5); expect(r.ratio).toBeCloseTo(84 / 67, 1); expect(r).toMatchObject({ inside: true, order: true, fits: true }); if (r.wide) { expect(r.left).toBe(true); expect(r.grow).toBeGreaterThan(1.1) } else expect(r.stacked).toBe(true); await noSideScroll(page)
  }
})
test('the one-file version speaks inside a strict app preview, where fetching data: addresses is blocked', async ({ page }) => {
  const file = 'apps/web/dist-single/index.html'; test.skip(!existsSync(file), 'Run npm run build:html first')
  await page.route('http://preview.test/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'self'" }, body: readFileSync(file, 'utf8') }) : r.fulfill({ status: 404 }))
  await page.addInitScript(p => { (globalThis as any).__PACKED = p }, Object.fromEntries(['common', 'talk', 'p1', 'p2', 'BA1'].map(f => [f + '.mp3', 'data:audio/mpeg;base64,' + readFileSync(`apps/web/public/commentary/${f}.mp3`, 'base64')])))
  await page.addInitScript(() => { (globalThis as any).n = 0; const S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a: any[]) { if (this.buffer!.duration > 30) (globalThis as any).n++; return S.apply(this, a as []) } })
  await page.goto('http://preview.test/'); await setsUp(page, /^Chennai Super Kings/); await expect.poll(() => page.evaluate(() => (globalThis as any).n), { timeout: 15_000 }).toBeGreaterThan(1); await expect(page.getByText('could not be loaded')).toHaveCount(0)
})
test('the leading team shows at the same large size whichever franchise bids @phone', async ({ page }) => {
  test.setTimeout(150_000); const seen: string[] = []
  for (const id of ['RCB', 'MI', 'LSG'] as const) { await start(page, { team: id }); const h0 = await page.locator('.paddle').evaluate(e => e.getBoundingClientRect().height); await page.locator('.bidbtn:enabled').click(); await expect(page.locator('.hb')).toHaveText('Highest bid'); await expect(page.locator('.hb')).toHaveCSS('font-weight', '700')
    const r = await page.evaluate(() => { const c = document.querySelector('.leader .crest')!.getBoundingClientRect(), n = document.querySelector('.leader')!, p = document.querySelector('.paddle')!, b = p.getBoundingClientRect(), t = n.getBoundingClientRect(); return { size: [c.width, c.height, parseFloat(getComputedStyle(n).fontSize)].map(Math.round).join(), inside: t.right <= b.right && c.bottom <= b.bottom && c.top >= b.top, clear: t.left >= document.querySelector('.paddle .price')!.getBoundingClientRect().right || t.top >= document.querySelector('.paddle .price')!.getBoundingClientRect().bottom - 8, h: b.height } })
    expect(r).toMatchObject({ inside: true, clear: true }); expect(Math.abs(r.h - h0)).toBeLessThan(14); seen.push(r.size) }
  expect(new Set(seen).size).toBe(1)
})
test('Lucknow blends its stripe blue into its red on the bidding and sold screens, and no other team does', async ({ page }) => {
  test.setTimeout(240_000); const bg = (s: string) => page.locator(s).last().evaluate(e => getComputedStyle(e).backgroundImage), blend = /rgb\(23, 58, 148\).*rgb\(214, 31, 53\)/
  for (const id of Object.keys(TEAMS)) {
    await start(page, { team: id }); await openHost(page); await page.locator('.bidbtn:enabled').waitFor(); await page.evaluate(() => { document.querySelector<HTMLButtonElement>('.bidbtn')!.click(); [...document.querySelectorAll('button')].find(b => b.textContent === 'Pause')!.click() }); await expect(page.locator('.leader')).toContainText('That is you') // bid and freeze in one step, so no rival can take the lead mid-check
    const check = async (s: string, re = blend) => id === 'LSG' ? expect(await bg(s)).toMatch(re) : expect(await bg(s)).not.toMatch(/23, 58, 148|18, 45, 116/)
    await expect(page.locator('.wash:not(.in-lot)')).toHaveAttribute('data-team', id); await check('.wash:not(.in-lot) i'); await check('.wash.in-lot i', /rgb\(18, 45, 116\).*rgb\(163, 23, 39\)/); await check('.paddle')
    await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.v-to')).toHaveAttribute('data-kit', id); await check('.v-to'); await expect(page.locator('.verdict')).toHaveCSS('background-image', /rgba?\(23, 168, 102/)
  }
})
test('a viewer whose live connection is refused carries on with the cached feed, from the lobby to the results', async ({ browser, page }) => {
  test.setTimeout(120_000); await page.goto('/'); await page.getByRole('button', { name: 'Select mode: Single player' }).click(); await page.getByRole('button', { name: /^Chennai Super Kings/ }).click(); await page.getByRole('button', { name: 'Go to the briefing' }).click(); await page.getByRole('button', { name: 'View Auction' }).click(); const box = page.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/token=/); const url = new URL(await box.inputValue()); await page.getByRole('button', { name: 'Close' }).click()
  const v = await (await browser.newContext()).newPage(); await v.routeWebSocket(/\/ws$/, ws => { void ws.close({ code: 4006 }) }); await v.goto(url.pathname + url.search); await expect(v.getByText('You are watching.')).toBeVisible(); await readOnly(v) // joined before the start
  await page.getByRole('button', { name: 'Start the auction' }).click(); await openHost(page); await page.locator('.bidbtn:enabled').click({ timeout: 12_000 }); await expect(v.locator('.leader')).toContainText('Chennai Super Kings', { timeout: 5000 }); expect(Math.abs((await secs(page)) - (await secs(v)))).toBeLessThanOrEqual(2)
  await page.getByRole('button', { name: 'Hammer' }).click(); await expect(v.locator('.stamp')).toHaveText('SOLD'); await expect(v.getByRole('region', { name: 'Commentary' })).toContainText('SOLD'); await page.getByRole('button', { name: 'Finish auction' }).click(); await yes(page); await expect(v.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await expect(v.getByText('1 sold')).toBeVisible()
})
test('highest bid, amount and team name are pure white with no edge for all ten teams, while bidding and when sold', async ({ page }) => {
  // Colours fade in. Without a graphics card the browser may draw only a frame or two a second, so wait for the fade itself to end.
  const settled = (box: string) => page.waitForFunction(b => !document.querySelector(b)!.getAnimations().some(a => a instanceof CSSTransition), box, { timeout: 10_000 })
  test.setTimeout(240_000); const read = (s: string, box: string) => page.evaluate(([s, box]) => { const n = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number), L = (c: number[]) => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }, strip = n(getComputedStyle(document.querySelector(box!)!).backgroundColor); return [...document.querySelectorAll(s!)].map(e => { const { color: c, textShadow } = getComputedStyle(e); return { c, edge: textShadow, ok: (L(n(c)) + 0.05) / (L(strip) + 0.05) >= 4.5 } }) }, [s, box])
  for (const id of Object.keys(TEAMS)) {
    await start(page, { team: id }); await openHost(page); await page.locator('.bidbtn:enabled').waitFor(); await page.evaluate(() => { document.querySelector<HTMLButtonElement>('.bidbtn')!.click(); [...document.querySelectorAll('button')].find(b => b.textContent === 'Pause')!.click() }); await expect(page.locator('.leader')).toContainText(/That is you/)
    await settled('.paddle')
    const live = await read('.hb, .paddle .price, .leader, .leader span, .leader small', '.paddle'); expect(live.length).toBeGreaterThan(4); for (const x of live) expect([id, x]).toEqual([id, { c: 'rgb(255, 255, 255)', edge: 'none', ok: !PLAIN[id] }])
    await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.v-to')).toHaveAttribute('data-kit', id); await settled('.v-to'); const sold = await read('.v-team, .v-price', '.v-to'); expect(sold).toHaveLength(2); for (const x of sold) expect([id, x]).toEqual([id, { c: 'rgb(255, 255, 255)', edge: 'none', ok: !PLAIN[id] }]); await expect(page.locator('.v-name')).toHaveCSS('color', 'rgb(255, 255, 255)')
  }
})
test('card borders: nothing above the team strip while bidding, and one complete team-coloured outline when sold @phone', async ({ page }) => {
  test.setTimeout(240_000)
  for (const id of test.info().project.name === 'desktop' ? Object.keys(TEAMS) : ['CSK', 'SRH', 'RR']) {
    await start(page, { team: id }); await openHost(page); await page.locator('.bidbtn:enabled').waitFor(); await page.evaluate(() => { document.querySelector<HTMLButtonElement>('.bidbtn')!.click(); [...document.querySelectorAll('button')].find(b => b.textContent === 'Pause')!.click() }); await expect(page.locator('.leader')).toContainText('That is you')
    const strip = await page.locator('.paddle').evaluate(e => { const c = getComputedStyle(e); return { top: c.borderTopWidth, shadow: c.boxShadow } }); expect(strip.top).toBe('0px'); expect(strip.shadow.match(/inset/g)).toHaveLength(1); expect(strip.shadow).toContain('0px -30px 40px -30px inset'); const bright = PLAIN[id], banner = (s: string) => expect(page.locator(s)).toHaveCSS('background-color', bright!); if (bright) await banner('.paddle'); await expect(page.locator('.leader .crest')).toHaveCSS('text-shadow', 'none')
    await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.v-to')).toHaveAttribute('data-kit', id)
    const r = await page.evaluate(() => { const lot = document.querySelector('.lot')!, a = getComputedStyle(lot, '::after'), b = getComputedStyle(document.querySelector('.v-to')!), k = getComputedStyle(document.querySelector('.v-kit')!), L = lot.getBoundingClientRect(); return { sides: [a.borderTopWidth, a.borderRightWidth, a.borderBottomWidth, a.borderLeftWidth], one: new Set([a.borderTopColor, a.borderRightColor, a.borderBottomColor, a.borderLeftColor]).size, colour: a.borderTopColor, full: [['Width', L.width], ['Height', L.height]].every(([k, size]) => Math.abs(parseFloat(k === 'Width' ? a.width : a.height) + (a.boxSizing === 'border-box' ? 0 : 10) - Number(size)) < 1.5), inner: [b.borderTopWidth, b.borderBottomWidth, k.borderTopWidth, k.borderBottomWidth], shadow: b.boxShadow } })
    expect(r).toMatchObject({ sides: ['5px', '5px', '5px', '5px'], one: 1, full: true, inner: ['0px', '0px', '0px', '0px'], shadow: 'none' }); if (bright) { await banner('.v-to'); expect(r.colour).toBe(bright) }
  }
})
test('install page: opens from the installation guide, shows steps for each device, and offers the Android file only when the server has it @phone', async ({ browser }) => {
  const page = await noIntro(await (await browser.newContext({ serviceWorkers: 'block' })).newPage()); let has = false; await page.route('**/download/*.apk', r => r.fulfill(has ? { status: 200, headers: { 'content-length': '15000000' }, body: '' } : { status: 404 }))
  await page.goto('/'); await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('button', { name: 'Installation guide' }).click(); await page.getByRole('link', { name: 'Install on this device' }).click(); await expect(page).toHaveURL(/\/install$/); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Install the app')
  await page.getByRole('button', { name: 'Android' }).click(); await expect(page.getByRole('heading', { name: 'Install from the browser', exact: true })).toBeVisible(); await expect(page.getByRole('link', { name: /Download the Android app/ })).toHaveCount(0); await noSideScroll(page)
  await page.getByRole('button', { name: 'iPhone and iPad' }).click(); await expect(page.getByRole('heading', { name: 'Add to your Home Screen' })).toBeVisible(); await noSideScroll(page); await page.getByRole('button', { name: 'Computer' }).click(); await expect(page.getByRole('heading', { name: 'Send it to your phone' })).toBeVisible(); await noSideScroll(page)
  has = true; await page.reload(); await page.getByRole('button', { name: 'Android' }).click(); await expect(page.getByRole('link', { name: /Download the Android app/ })).toHaveAttribute('href', '/download/IPL-2027-Mock-Auction.apk')
})
for (const [w, h] of [[320, 568], [360, 740], [844, 390], [768, 1024], [1920, 1080]] as const) test(`fits a ${w} by ${h} screen: no sideways scroll, and the bid button and clock can be reached`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); for (const u of ['/', '/install', '/new/single?team=CSK']) { await page.goto(u); await expect(page.locator('main h1')).toBeVisible(); await noSideScroll(page) }
  await page.getByRole('button', { name: 'Go to the briefing' }).click(); await noSideScroll(page); await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(page.getByRole('timer')).toBeVisible(); await expect(page.getByRole('button', { name: /^Bid/ })).toBeInViewport({ ratio: 1 }); await noSideScroll(page)
})
test('a sleeping server: creating a room waits for it to wake instead of failing', async ({ browser }) => {
  const page = await noIntro(await (await browser.newContext({ serviceWorkers: 'block' })).newPage()); let up = false; await page.route('**/api/**', r => up ? r.continue() : r.abort())
  await page.goto('/new/host?team=CSK'); await page.getByLabel(/your name/i).fill('Asha'); await page.getByRole('button', { name: 'Create room' }).click(); await page.waitForTimeout(4000); up = true
  await expect(page).toHaveURL(/\/room\//, { timeout: 20_000 })
})
test('the anniversary banner is on top with the modes directly below it, and the installation guide opens only from the menu @phone', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('.hero + .modes')).toHaveCount(1); expect((await page.locator('.modes article').first().boundingBox())!.y).toBeLessThan(page.viewportSize()!.height * 0.8)
  if (test.info().project.name === 'desktop') { const was = page.viewportSize()!; await page.setViewportSize({ width: 1440, height: 900 }); const r = (await page.getByRole('button', { name: 'Select mode: Single player' }).boundingBox())!; expect(r.y + r.height).toBeLessThanOrEqual(900); await page.setViewportSize(was) }
  expect(await page.evaluate(() => { const y = (s: string) => document.querySelector(s)!.getBoundingClientRect().top; return y('.hero') < y('.modes') && y('.modes') < y('.flags') && y('.flags') < y('.data') })).toBe(true)
  await expect(page.getByText(/install/i).filter({ visible: true })).toHaveCount(0); const menu = page.getByRole('button', { name: 'Menu' }); await menu.click(); await expect(menu).toHaveAttribute('aria-expanded', 'true'); await page.keyboard.press('Escape'); await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await menu.click(); await page.getByRole('button', { name: 'Installation guide' }).click(); const dlg = page.getByRole('dialog', { name: 'Installation guide' }); await expect(dlg).toContainText('npm run build'); await noSideScroll(page)
  const { AxeBuilder } = await import('@axe-core/playwright'), ok = async () => expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map(v => v.id + ' ' + v.nodes.map(n => n.html).join())).toEqual([]); await ok()
  await dlg.getByRole('button', { name: 'Close' }).click(); await expect(dlg).toHaveCount(0); await expect(menu).toBeFocused()
  await menu.click(); await page.getByRole('button', { name: 'Player list' }).click(); const list = page.getByRole('dialog', { name: 'Player list' }); await expect(list.locator('li')).toHaveCount(295); expect(await list.locator('li b').evaluateAll(e => e.slice(0, 5).map(x => x.textContent))).toEqual(['Mayank Agarwal', 'Devon Conway', 'Karun Nair', 'Shimron Hetmyer', 'Sineth Jayawardena']); expect(await list.locator('h3').evaluateAll(e => e.slice(0, 3).map(x => x.textContent))).toEqual(['Set 1: BA1', 'Set 2: AL1', 'Set 3: WK1'])
  await ok(); await list.getByRole('searchbox').fill('al4'); await expect(list.locator('li')).toHaveCount(7); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await expect(list).toHaveCount(0); await menu.click(); await page.getByRole('button', { name: 'Franchises' }).click(); await expect(page.getByRole('heading', { name: 'Franchises on auction morning' })).toBeInViewport()
})
test('the menu works during an auction without leaving it, and the first player is Mayank Agarwal @phone', async ({ page }) => {
  await start(page); await expect(page.locator('.who h1')).toHaveText('Mayank Agarwal'); await page.getByRole('button', { name: 'Menu' }).click(); await expect(page.locator('.menu li')).toHaveCount(2); await page.getByRole('button', { name: 'Installation guide' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape'); await expect(lot(page)).toBeVisible(); await noSideScroll(page)
})
test('the top bar fits every width, on the home page and in an auction', async ({ page }) => {
  const sweep = async () => { for (let w = 320; w <= 1440; w += 20) { await page.setViewportSize({ width: w, height: 800 }); expect([w, await page.evaluate(() => { const R = (s: string) => document.querySelector(s)!.getBoundingClientRect(), a = R('.brand'), b = R('.anniv'), c = R('.menub'); return [document.documentElement.scrollWidth - innerWidth <= 0, a.right <= b.left + 1, b.right <= c.left + 1, c.right <= innerWidth] })]).toEqual([w, [true, true, true, true]]) } }
  await page.goto('/'); await expect(page.locator('.fr')).toHaveCount(10); await sweep(); await page.setViewportSize({ width: 1280, height: 800 }); await start(page); await page.getByRole('button', { name: 'Pause' }).first().click(); await sweep()
})
for (const [w, h] of [[844, 390], [667, 375], [390, 844], [1280, 800]] as const) test(`opening at ${w} by ${h}: both ways in can be pressed`, async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })).newPage()
  for (const name of ['Enter without sound', 'Enter the auction']) { await page.goto('/'); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() }); await page.reload(); await page.getByRole('button', { name }).click({ timeout: 6000 }); await expect(page.locator('#intro')).toHaveCount(0, { timeout: 15_000 }) }
})

/** Notes every recording a page plays, as its place in the audio file, with the time. */
const listen = (p: Page) => p.addInitScript(() => { const w = window as unknown as { played: [number, number][] }; w.played = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (at = 0, from = 0, len = 0) { w.played.push([Date.now() + (at - this.context.currentTime) * 1000, Math.round(from * 1000)]); start.call(this, at, from, len) } })
const played = (p: Page) => p.evaluate(() => (window as unknown as { played: [number, number][] }).played)
/** The viewer's recordings must be one unbroken run of the host's, in the same order, at nearly the same moment. */
const sameCalls = (host: [number, number][], view: [number, number][], within: number, least: number) => {
  const h = host.map(x => x[1]), v = view.map(x => x[1]).slice(1), i = h.findIndex((_, k) => v.slice(0, 4).every((x, j) => h[k + j] === x)); expect(i, 'the viewer hears lines the host never heard').toBeGreaterThanOrEqual(0)
  const n = Math.min(v.length, h.length - i); expect(n).toBeGreaterThan(least); expect(v.slice(0, n)).toEqual(h.slice(i, i + n)); const lag = view.slice(1, n + 1).map((x, k) => x[0] - host[i + k]![0]).sort((a, b) => a - b); console.log(`${n} recordings matched, median ${Math.round(lag[lag.length >> 1]!)} ms apart, most ${Math.round(lag.at(-1)!)} ms`); expect(lag[lag.length >> 1]!).toBeLessThan(within)
}
test('host and viewers hear exactly the same recordings at the same time, live and on the cached feed', async ({ browser, page }) => {
  test.setTimeout(180_000); await listen(page); await page.goto('/'); await setsUp(page, /^Chennai Super Kings/); await page.getByRole('button', { name: 'View Auction' }).click(); const box = page.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/token=/); const url = new URL(await box.inputValue()), to = url.pathname + url.search; await page.getByRole('button', { name: 'Close' }).click()
  const join = async (cached: boolean) => { const v = await (await browser.newContext()).newPage(); await listen(v); if (cached) await v.routeWebSocket(/\/ws$/, ws => { void ws.close({ code: 4006 }) }); await v.goto(to); await expect(v.getByText('Spectator view')).toBeVisible(); await v.locator('.where').click(); return v }
  const live = await join(false), cached = await join(true); await page.waitForTimeout(45_000); await page.getByRole('button', { name: 'Hammer' }).click().catch(() => {}); await page.waitForTimeout(14_000)
  const [h, a, b] = await Promise.all([played(page), played(live), played(cached)]); sameCalls(h, a, 400, 15); sameCalls(h, b, 2600, 12); expect(await live.locator('.caption p').innerText()).toBe(await page.locator('.caption p').innerText())
})
test('everyone in a room hears the same call', async ({ browser, page }) => {
  test.setTimeout(120_000); await listen(page); await page.goto('/new/host'); await page.getByLabel('Your name').fill('Asha'); await page.getByRole('button', { name: 'Create room' }).click(); await expect(page.getByRole('heading', { name: /^Room / })).toBeVisible(); const code = page.url().split('/').pop()!, g = await tab(await browser.newContext()); await listen(g); await g.goto('/room/' + code); await g.getByLabel('Your name').fill('Ravi'); await g.getByRole('button', { name: 'Join room' }).click(); await g.getByRole('button', { name: /Mumbai Indians/ }).click()
  await page.getByRole('button', { name: 'Start the auction' }).click(); await page.waitForTimeout(40_000); sameCalls(await played(page), await played(g), 400, 12)
})
test('the next player waits until the auctioneer has finished the hammer call', async ({ page }) => {
  await listen(page); await start(page, { team: 'GT' }); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Sold', exact: true }).click(); await page.getByRole('dialog').getByLabel('Price in crore').fill('8.5'); await page.getByRole('button', { name: 'Mark sold' }).click(); await expect(page.locator('.stamp')).toHaveText('SOLD'); const { clips } = JSON.parse(readFileSync('apps/web/public/commentary/index.json', 'utf8')) as { clips: Record<string, [string, number, number]> }
  await expect(page.getByText('Meet the player')).toBeVisible({ timeout: 20_000 }); const next = Date.now(), all = (await played(page)).filter(x => x[0] < next + 5000), intro = all.at(-1)!, last = all.at(-2)!, secs = Math.max(...Object.values(clips).filter(c => Math.abs(c[1] * 1000 - 20 - last[1]) < 3).map(c => c[2])); expect(intro[0] - (last[0] + secs * 1000)).toBeGreaterThan(400)
})
test('tapping a team opens its details directly under it, and tapping again closes them @phone', async ({ browser, page, request }) => {
  const under = async (p: Page, row: ReturnType<Page['locator']>, name: string) => { await row.click(); const d = p.getByRole('region', { name: `${name} details` }); await expect(d).toBeVisible(); await expect(d).toHaveCount(1); await p.waitForTimeout(500); const a = (await row.boundingBox())!, b = (await d.boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1); expect(b.y - (a.y + a.height)).toBeLessThan(30); await expect(d).toBeInViewport(); await noSideScroll(p); return d }
  await start(page, { team: 'CSK' }); const chip = (id: string) => page.locator('.chips .plaque').filter({ hasText: id }); await under(page, chip('RCB'), 'Royal Challengers Bengaluru'); await under(page, chip('DC'), 'Delhi Capitals'); await chip('DC').click(); await expect(page.locator('.brief.inline')).toHaveCount(0)
  const r = await (await request.post('/api/rooms', { data: { mode: 'open', name: 'Host', team: 'CSK' } })).json(), v = await tab(await browser.newContext({ viewport: page.viewportSize() })), w = await (await request.post(`/api/rooms/${r.code}/watch`, { data: {} })).json(), u = new URL(w.url); await v.goto(u.pathname + u.search); await expect(v.getByRole('heading', { name: /^Unassigned teams/ })).toBeVisible(); await expect(v.locator('.brief.inline')).toHaveCount(0)
  const row = (n: string) => v.locator('.viewer .pickb.team').filter({ hasText: n }); await under(v, row('Mumbai Indians'), 'Mumbai Indians'); await under(v, row('Lucknow Super Giants'), 'Lucknow Super Giants'); await under(v, row('Punjab Kings'), 'Punjab Kings')
})
test('refreshing any page comes back to the same view, without the opening sequence @phone', async ({ page }) => {
  test.setTimeout(120_000); const quiet = async () => { await expect(page.locator('#intro')).toHaveCount(0) }; const again = async () => { await page.reload(); await quiet() }
  await page.goto('/'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Select mode: Single player' }).click(); await page.locator('.mode-opts:visible').getByRole('button', { name: 'Custom Player Pool' }).click(); await page.evaluate(() => scrollTo(0, 500)); await again()
  await expect(page.locator('.mode-opts:visible').getByRole('button', { name: 'Custom Player Pool' })).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(500)
  await page.locator('.mode-opts:visible').getByRole('button', { name: 'Official Player Pool' }).click(); await page.getByRole('button', { name: /^Mumbai Indians/ }).click(); await page.getByLabel('Countdown').selectOption('15'); await page.getByLabel('Your name').fill('Asha'); await again(); await expect(page.getByLabel('Countdown')).toHaveValue('15'); await expect(page.getByLabel('Your name')).toHaveValue('Asha'); await expect(page.getByText('Mumbai Indians').first()).toBeVisible()
  await page.getByRole('button', { name: 'Go to the briefing' }).click(); await expect(page.getByRole('heading', { name: 'Mumbai Indians briefing' })).toBeVisible(); await again(); await expect(page.getByRole('heading', { name: 'Mumbai Indians briefing' })).toBeVisible()
  await page.getByRole('button', { name: 'Start the auction' }).click(); await page.locator('.bidbtn:enabled').click({ timeout: 12_000 }); await expect(page.locator('.leader')).toContainText('That is you'); const name = await page.locator('.who h1').innerText(), was = await secs(page); await again()
  await expect(page.locator('.who h1')).toHaveText(name); await expect(page.locator('.price')).not.toHaveText('₹0'); await expect(page.locator('.a-bid').last()).toBeVisible(); await expect(page.getByText('Picked up where you left off')).toHaveCount(0); const now = await secs(page); expect(now).toBeLessThanOrEqual(15); if (await page.getByText('That is you').count()) expect(was - now).toBeLessThan(6)
  await expect.poll(() => secs(page), { timeout: 9000 }).not.toBe(now) // the clock is running by itself
  await openHost(page); await page.getByRole('button', { name: 'Finish auction' }).click(); await yes(page); await expect(page.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await page.getByRole('button', { name: 'Every lot' }).click(); await again(); await expect(page.getByRole('heading', { name: 'Auction results' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Every lot' })).toHaveAttribute('aria-pressed', 'true'); await page.getByRole('button', { name: 'Home', exact: true }).click(); await expect(page.getByRole('button', { name: 'Resume your auction' })).toHaveCount(0); await expect(page.locator('.hist li')).toHaveCount(1)
})
test('refreshing mid-sale keeps the sale, and a paused auction stays paused', async ({ page }) => {
  await start(page, { team: 'GT' }); await page.locator('.bidbtn').click(); await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.stamp')).toHaveText('SOLD'); const to = await page.locator('.v-to').innerText(); await page.reload(); await expect(page.locator('.stamp')).toHaveText('SOLD'); expect(await page.locator('.v-to').innerText()).toBe(to); await expect(page.getByRole('region', { name: 'Commentary' })).toContainText('SOLD')
  await opened(page).catch(() => {}); await expect(page.getByText(/Lot 2/).first()).toBeVisible({ timeout: 16_000 }); await page.getByRole('button', { name: 'Pause' }).first().click(); await page.reload(); await expect(page.getByRole('button', { name: 'Resume' }).first()).toBeVisible(); await expect(page.getByText('Paused by the host').first()).toBeVisible()
})
test('refreshing in a room or as a viewer reconnects to the live state', async ({ browser, page }) => {
  await page.goto('/new/host'); await page.getByLabel('Your name').fill('Asha'); await page.getByRole('button', { name: 'Create room' }).click(); await expect(page.getByRole('heading', { name: /^Room / })).toBeVisible(); await page.getByRole('button', { name: 'View Auction' }).click(); const box = page.getByRole('textbox', { name: 'Viewer link' }); await expect(box).toHaveValue(/token=/); const u = new URL(await box.inputValue()); await page.getByRole('button', { name: 'Close' }).click(); const v = await (await browser.newContext()).newPage(); await v.goto(u.pathname + u.search)
  await page.getByRole('button', { name: 'Start the auction' }).click(); await expect(lot(page)).toBeVisible(); for (const p of [page, v]) { await p.reload(); await expect(p.locator('#intro')).toHaveCount(0); await expect(lot(p)).toBeVisible({ timeout: 6000 }) } await expect(page.getByRole('region', { name: 'Host controls' })).toBeVisible(); expect(await v.locator('.who h1').innerText()).toBe(await page.locator('.who h1').innerText()); await expect(v.locator('.caption p')).not.toBeEmpty()
})
test('the one-file version also survives a refresh in the middle of an auction', async ({ page }) => {
  const file = 'apps/web/dist-single/index.html'; test.skip(!existsSync(file), 'Run npm run build:html first'); await page.goto('file://' + process.cwd() + '/' + file); await setsUp(page, /^Delhi Capitals/); await page.locator('.bidbtn').click(); const name = await page.locator('.who h1').innerText(); await page.reload(); await expect(page.locator('#intro')).toHaveCount(0); await expect(page.locator('.who h1')).toHaveText(name); await expect(page.locator('.a-bid').last()).toBeVisible()
})
test('SOLD celebrates and UNSOLD mourns, with the logo, words and banner as before and no anniversary wording', async ({ page }) => {
  await start(page, { team: 'RR' }); await page.locator('.bidbtn').click(); await page.getByRole('button', { name: 'Hammer' }).click(); await expect(page.locator('.verdict.sold .finale.confetti .rays')).toHaveCount(1); await expect(page.locator('.v-kit .crest')).toHaveCount(1); await expect(page.locator('.v-team')).toHaveText('Rajasthan Royals'); expect(await page.locator('.verdict').innerText()).not.toMatch(/anniversary|20th/i)
  const fps = await page.evaluate(() => new Promise<number>(ok => { let n = 0; const t = performance.now(), f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else ok(n / 2) }; f() })); console.log(`SOLD runs at ${fps} frames a second`)
  await page.getByRole('button', { name: 'Unsold', exact: true }).click({ timeout: 20_000 }); await expect(page.locator('.verdict.unsold .finale.dark .beam')).toHaveCount(3); await expect(page.locator('.verdict.unsold .rays, .verdict.unsold .confetti')).toHaveCount(0); expect(await page.locator('.verdict').innerText()).not.toMatch(/anniversary|20th/i)
})

test('the player box sits beside the name on phones and tablets too, with the photo or the initials, for players and viewers @phone', async ({ browser, page }) => {
  const beside = async (p: Page) => { const r = await p.evaluate(() => { const R = (s: string) => document.querySelector(s)!.getBoundingClientRect(), b = R('.lot .photo'), h = R('.who h1'), l = R('.lot'); return { left: b.right <= h.left, level: h.top < b.bottom && h.bottom > b.top, big: b.width >= 76, shape: Math.abs(b.width / b.height - 128 / 152) < 0.02, inside: b.left >= l.left && b.bottom <= l.bottom } }); expect(r).toEqual({ left: true, level: true, big: true, shape: true, inside: true }); await noSideScroll(p) }
  await wiki(page, { missing: true }); await start(page); await expect(page.locator('.photo span')).toHaveText('MA'); await expect(page.locator('.photo span')).toBeVisible(); await beside(page)
  for (const [width, height] of [[320, 640], [360, 740], [430, 932], [600, 900], [844, 390], [1024, 768]] as const) { await page.setViewportSize({ width, height }); await page.waitForTimeout(150); await beside(page) }
  // Without the offline worker: in Safari's engine its requests go past the stand-in for Wikipedia.
  const fresh = () => browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), q = await tab(await fresh()); await wiki(q); await start(q); await expect(q.locator('.photo img')).toBeVisible(); await beside(q); await expect(q.getByRole('link', { name: /^Photo: Test Artist/ })).toBeVisible()
  await q.getByRole('button', { name: 'View Auction' }).click(); const link = q.getByRole('textbox', { name: 'Viewer link' }); await expect(link).toHaveValue(/token=/); const u = new URL(await link.inputValue()), v = await tab(await fresh()); await wiki(v); await v.goto(u.pathname + u.search); await expect(v.locator('.photo img')).toBeVisible({ timeout: 15_000 }); await beside(v)
})

test('a franchise that stops to talk shows as thinking, then answers @phone', async ({ page }) => {
  test.setTimeout(240_000); const { AxeBuilder } = await import('@axe-core/playwright'); await start(page); await page.getByRole('button', { name: '15x' }).click()
  const pause = page.getByRole('button', { name: 'Pause', exact: true }), chip = page.locator('.chips .think')
  await page.evaluate(() => new Promise<void>(done => { const o = new MutationObserver(() => { if (document.querySelector('.chips .think')) { o.disconnect(); [...document.querySelectorAll('button')].find(b => b.textContent === 'Pause')!.click(); done() } }); o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }) }))
  await expect(pause).toHaveCount(0); await expect(chip).toHaveCount(1); await expect(chip.locator('small')).toHaveText('Thinking'); await expect(page.locator('.board .ctl.think')).toHaveText('Thinking'); await noSideScroll(page)
  const fits = await chip.evaluate(e => [...e.querySelectorAll('small,b')].every(x => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).display === 'inline')); expect(fits).toBe(true)
  await chip.scrollIntoViewIfNeeded(); const { violations } = await new AxeBuilder({ page }).include('.chips .think').include('.board .think').analyze(); expect(violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  await page.getByRole('button', { name: 'Resume' }).first().click(); await expect(chip).toHaveCount(0, { timeout: 10_000 })
})

test('the host sees every set, opens and folds them, looks through the players and jumps to any set @phone', async ({ page }) => {
  await start(page); await openHost(page); const button = page.getByRole('button', { name: 'All sets', exact: true }), menu = page.getByRole('region', { name: 'All sets' }); await expect(button).toHaveAttribute('aria-expanded', 'false'); await button.click()
  await expect(menu.locator('ol > li')).toHaveCount(40); await expect(menu.locator('li.here')).toContainText(/BA1.*Capped batters 1.*Current/); await expect(menu.getByRole('list', { name: 'Players in BA1' })).toContainText('Mayank Agarwal')
  const usp = menu.getByRole('button', { name: /^USP2/ }); await expect(usp).toContainText('Uncapped spin bowlers 2'); await usp.click(); const players = menu.getByRole('list', { name: 'Players in USP2' }); expect(await players.locator('li').count()).toBeGreaterThan(2); await expect(players.getByText('To come').first()).toBeVisible(); await usp.click(); await expect(players).toHaveCount(0)
  await menu.getByRole('button', { name: 'Expand all' }).click(); await expect(menu.locator('.rows li')).toHaveCount(295); await noSideScroll(page); await menu.getByRole('button', { name: 'Minimise all' }).click(); await expect(menu.locator('.rows')).toHaveCount(0)
  const over = await menu.locator('ol > li').evaluateAll(l => l.filter(e => { const b = [...e.querySelectorAll('button')].map(x => x.getBoundingClientRect()), r = e.getBoundingClientRect(); return b[0]!.right > b[1]!.left + 1 || b[1]!.right > r.right || e.scrollWidth > e.clientWidth + 1 }).length); expect(over).toBe(0)
  const { AxeBuilder } = await import('@axe-core/playwright'), { violations } = await new AxeBuilder({ page }).include('.setmenu').analyze(); expect(violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  if (process.env.SHOTS) { await usp.click(); await menu.screenshot({ path: `/tmp/l/sets-${page.viewportSize()!.width}.png` }) }
  await menu.getByRole('button', { name: 'Go to USP2' }).click(); await yes(page); await expect(menu).toHaveCount(0); await expect(page.getByText(/set USP2/)).toBeVisible()
  await button.click(); await expect(menu.locator('li.here')).toContainText('USP2'); await menu.getByRole('button', { name: 'Go to BA1' }).click(); await yes(page); await expect(page.getByText(/set BA1/)).toBeVisible()
})

test('the host can finish at any time, everyone gets the same closing message, and it is spoken @phone', async ({ browser, page }) => {
  await page.addInitScript(() => { const w = window as unknown as { from: number[] }; w.from = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (at = 0, from = 0, len = 0) { w.from.push(from); s.call(this, at, from, len) } })
  await start(page); const finish = page.getByRole('button', { name: 'Finish auction' }); await expect(finish).toBeVisible(); await noSideScroll(page) // no need to open the host controls first
  await page.getByRole('button', { name: 'View Auction' }).click(); const link = page.getByRole('textbox', { name: 'Viewer link' }); await expect(link).toHaveValue(/token=/); const u = new URL(await link.inputValue()); await page.getByRole('button', { name: 'Close' }).click(); const v = await tab(await browser.newContext()); await v.goto(u.pathname + u.search); await expect(v.getByText('Spectator view')).toBeVisible(); await expect(v.getByRole('button', { name: 'Finish auction' })).toHaveCount(0)
  await finish.click(); await yes(page); const word = page.locator('.closing'); await expect(word).toHaveText(/IPL 2027\.$/); await expect(v.locator('.closing')).toHaveText(await word.innerText(), { timeout: 15_000 }); await noSideScroll(page)
  const { clips } = JSON.parse(readFileSync('apps/web/public/commentary/index.json', 'utf8')) as { clips: Record<string, [string, number, number]> }, ends = Object.entries(clips).filter(([k]) => /^zopen/.test(k)).map(([, c]) => c[1] - 0.02)
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { from: number[] }).from)).some(f => ends.some(e => Math.abs(e - f) < 0.002)), { timeout: 15_000 }).toBe(true)
  await page.reload(); await expect(page.locator('.closing')).toHaveText(await v.locator('.closing').innerText())
})

test('a last-minute bid is called late by the auctioneer in the subtitles, and nowhere else on screen @phone', async ({ page }) => {
  test.setTimeout(200_000); await page.addInitScript(() => { const w = window as unknown as { subs: string[]; other: string[] }; w.subs = []; w.other = []; new MutationObserver(() => { const box = document.querySelector('.caption'), t = box?.textContent ?? ''; if (t && t !== w.subs.at(-1)) w.subs.push(t); const main = document.querySelector('main'); if (!main) return; const c = main.cloneNode(true) as HTMLElement; c.querySelectorAll('.caption').forEach(x => x.remove()); const m = /.{0,40}(late bid|in late|before the hammer).{0,20}/i.exec(c.textContent ?? ''); if (m) w.other.push(m[0]) }).observe(document, { subtree: true, childList: true, characterData: true }) })
  await start(page); await expect.poll(() => page.evaluate(() => (window as unknown as { subs: string[] }).subs.some(x => /Hold on! A new bid!|A late bid!|Just in time!|Not done yet!/.test(x))), { timeout: 180_000 }).toBe(true)
  expect(await page.evaluate(() => (window as unknown as { other: string[] }).other)).toEqual([]); await expect(page.locator('.paddle .late')).toHaveCount(0)
})

test('the auction emblem stands level with the anniversary emblem, and every app icon loads @phone', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('.brand svg')).toBeVisible(); const box = (s: string) => page.locator(s).evaluate(e => { const r = e.getBoundingClientRect(), t = document.querySelector('.top')!.getBoundingClientRect(); return { h: r.height, inside: r.top >= t.top && r.bottom <= t.bottom } })
  const mine = await box('.brand svg'), theirs = await box('.anniv svg'); expect(mine.inside).toBe(true); expect(mine.h).toBeGreaterThanOrEqual(theirs.h); expect(await page.locator('#mark path').count()).toBeGreaterThan(40)
  const m = await (await page.request.get('/manifest.webmanifest')).json() as { icons: { src: string; sizes: string }[] }; for (const [src, size] of [...m.icons.map(i => [i.src, +i.sizes.split('x')[0]!] as const), ['/icons/apple-touch-icon.png', 180] as const]) expect(await page.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); return i.naturalWidth }, src)).toBe(size)
})
