// Turns the drawings (SVG) in a folder into pictures (PNG): node shoot.mjs DIR. Set CHROME to use an installed browser.
import fs from 'node:fs'
import { chromium } from '@playwright/test'
const dir = process.argv[2], b = await chromium.launch({ executablePath: process.env.CHROME || undefined })
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.svg'))) {
  const s = fs.readFileSync(`${dir}/${f}`, 'utf8'), [, w, h] = s.match(/width="(\d+)" height="(\d+)"/), p = await b.newPage({ viewport: { width: +w, height: +h } })
  await p.setContent('<style>body{margin:0;background:transparent}svg{display:block}</style>' + s); await p.screenshot({ path: `${dir}/${f.replace('.svg', '.png')}`, omitBackground: true }); await p.close()
}
await b.close()
