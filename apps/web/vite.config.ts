import { defineConfig, type Plugin } from 'vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'

/** `--mode single` folds everything into one offline HTML file (single player only). */
const inline = (): Plugin => ({
  name: 'inline-single', enforce: 'post',
  generateBundle(_, b) {
    const html = b['index.html']
    if (html?.type !== 'asset') return
    let h = String(html.source); const pics: Record<string, string> = {}
    for (const [k, f] of Object.entries(b)) {
      if (f.type === 'chunk') { h = h.replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '').replace('</body>', () => `<script type="module">${f.code.replace(/__VITE_PRELOAD__\w*/g, 'void 0').replace(/<\/script/g, '<\\/script')}</script></body>`); delete b[k] }
      else if (k.endsWith('.css')) { h = h.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`); delete b[k] }
    }
    // The 3D pictures travel inside the page too.
    h = h.replace(/\/art\/(\w+\.webp)/g, (_, f: string) => `data:image/webp;base64,${(pics[f] ??= readFileSync(new URL('./public/art/' + f, import.meta.url)).toString('base64'))}`)
    html.source = h.replace(/<link rel="(manifest|icon|apple-touch-icon|modulepreload)"[^>]*>\n?/g, '').replace('</title>', () => `</title>\n<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${readFileSync(new URL('./public/icons/icon.svg', import.meta.url)).toString('base64')}">`).replace('</title>', '</title>\n<meta name="claude:search" content="A playable mock cricket player auction. Pick one of ten franchises, bid against nine computer-run teams with a 30 second countdown, manage purse and squad slots, and review results. Royal indigo cricket-festival backdrop with floodlights, gold patterns and confetti, gold foil lettering, a short animated opening with sound, and an IPL 20th Anniversary header on every screen. Also known as an auction simulator game.">')
  },
})
/** Changes whenever the portal's own code does, so a page opened after an update is not mistaken for a refresh. */
const stamp = () => { const h = createHash('sha1').update(readFileSync(new URL('./index.html', import.meta.url))), dirs = ['./src/', './public/', '../../packages/engine/src/'].map(d => new URL(d, import.meta.url)); for (const src of dirs) for (const f of (readdirSync(src, { recursive: true }) as string[]).filter(f => /\.\w+$/.test(f)).map(f => f.replace(/\\/g, '/')).sort()) h.update(f).update(readFileSync(new URL(f, src))); return h.digest('hex').slice(0, 10) }
const STAMP = stamp()
/** Says which portal this build is. The Android app carries it too, so the website can tell whether the app file it offers is out of date. */
const buildNote = () => ({ name: 'build-note', generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): void }) { this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ stamp: STAMP, at: Date.now() }) }) } })

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [inline()] : [buildNote()])],
  // The preview cannot download files, so the PDF library is left out of it.
  resolve: mode === 'single' ? { alias: [{ find: /^jspdf(-autotable)?$/, replacement: fileURLToPath(new URL('./src/lib/no-pdf.ts', import.meta.url)) }] } : {},
  define: { __STAMP__: JSON.stringify(STAMP), __PHOTOS__: readFileSync(new URL('./public/photos/index.json', import.meta.url), 'utf8'), __MUSIC__: readFileSync(new URL('./public/music/index.json', import.meta.url), 'utf8'), __VOICE_INDEX__: readFileSync(new URL('./public/commentary/index.json', import.meta.url), 'utf8') },
  publicDir: mode === 'single' ? false : 'public',
  server: { proxy: { '/api': 'http://localhost:8787', '/ws': { target: 'ws://localhost:8787', ws: true } } },
  // The layouts use container queries and color-mix, so phones need iOS 16.2 or Chrome 111 (Android updates it through the Play Store).
  build: { target: ['es2020', 'chrome111', 'safari16.2', 'firefox121'], outDir: mode === 'single' ? 'dist-single' : 'dist', ...(mode === 'single' && { assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { codeSplitting: false } } }) },
}))
