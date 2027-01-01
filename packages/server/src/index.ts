import { fileURLToPath } from 'node:url'
import { startServer } from './app.ts'
const e = process.env, port = Number(e.PORT) || 8787
if (e.NODE_ENV === 'production' && !e.PUBLIC_URL) { console.error('PUBLIC_URL must be set in production, for example https://auction.example.com'); process.exit(1) }
const publicUrl = e.PUBLIC_URL || `http://localhost:${port}`
// The key the published Android app is signed with. A fingerprint is public: it is inside every copy of the app.
const APP_KEY = 'A3:30:C6:9A:AF:F0:3B:C1:C0:6B:B0:DD:2C:E3:5A:83:00:09:0F:26:5A:A8:9D:10:B0:B5:56:AF:94:4D:50:BE'
const app = await startServer({
  port, publicUrl, dbPath: e.DATABASE_PATH || './data/runtime/auction.sqlite', webDir: e.WEB_DIR || fileURLToPath(new URL('../../../apps/web/dist', import.meta.url)),
  secret: e.TOKEN_SECRET, hostPasscode: e.HOST_PASSCODE, origins: e.ALLOWED_ORIGINS?.split(',').map(x => x.trim()).filter(Boolean), trustProxy: e.TRUST_PROXY === '1', photoUrl: e.PHOTO_URL, androidCerts: (e.ANDROID_CERT_SHA256 || APP_KEY).split(',').filter(x => x.trim()), androidApp: e.ANDROID_APP_ID, ttlDays: Number(e.ROOM_TTL_DAYS) || 30, liveViewers: Number(e.LIVE_VIEWERS) || undefined,
})
console.log(`IPL Mock Auction server on port ${app.port}, public URL ${publicUrl}`)
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { app.stop().then(() => process.exit(0)) })
