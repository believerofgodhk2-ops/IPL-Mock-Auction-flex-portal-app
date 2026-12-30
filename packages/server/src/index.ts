import { fileURLToPath } from 'node:url'
import { startServer } from './app.ts'
const e = process.env, port = Number(e.PORT) || 8787
if (e.NODE_ENV === 'production' && !e.PUBLIC_URL) { console.error('PUBLIC_URL must be set in production, for example https://auction.example.com'); process.exit(1) }
const publicUrl = e.PUBLIC_URL || `http://localhost:${port}`
// The key the published Android app is signed with. A fingerprint is public: it is inside every copy of the app.
const APP_KEY = 'D6:1C:52:B8:DC:A8:7F:49:5E:E2:3E:94:AA:8B:08:84:F2:6C:E0:61:D9:D1:CD:43:92:4F:3C:71:39:96:58:1F'
const app = await startServer({
  port, publicUrl, dbPath: e.DATABASE_PATH || './data/runtime/auction.sqlite', webDir: e.WEB_DIR || fileURLToPath(new URL('../../../apps/web/dist', import.meta.url)),
  secret: e.TOKEN_SECRET, hostPasscode: e.HOST_PASSCODE, origins: e.ALLOWED_ORIGINS?.split(',').map(x => x.trim()).filter(Boolean), trustProxy: e.TRUST_PROXY === '1', photoUrl: e.PHOTO_URL, androidCerts: (e.ANDROID_CERT_SHA256 || APP_KEY).split(',').filter(x => x.trim()), androidApp: e.ANDROID_APP_ID, ttlDays: Number(e.ROOM_TTL_DAYS) || 30, liveViewers: Number(e.LIVE_VIEWERS) || undefined,
})
console.log(`IPL Mock Auction server on port ${app.port}, public URL ${publicUrl}`)
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { app.stop().then(() => process.exit(0)) })
