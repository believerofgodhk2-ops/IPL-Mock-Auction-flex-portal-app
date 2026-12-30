# Deployment

## Quickest route: Docker on any server

Point a domain at the server, then:

```
export DOMAIN=auction.example.com TOKEN_SECRET=$(openssl rand -hex 32)
docker compose up -d --build
```

Caddy gets the HTTPS certificate. The app, `/api` and `/ws` share one address, room links such as `/room/ABC123` work, and data is kept in the `auction-data` volume.

## Any Node or container host

Build with the Dockerfile, set `PUBLIC_URL` and `TOKEN_SECRET`, and mount a persistent disk at `/data`. The host must support WebSockets. Run one instance.

If the web files are served from a separate static host, send `/api` and `/ws` to the Node server and serve `index.html` for unknown paths.

## Render

The live site is a Docker web service that deploys by itself from `main`: https://ipl-mock-auction-flex-portal-app.onrender.com. It sets `PUBLIC_URL`, `TOKEN_SECRET` and `TRUST_PROXY=1`. On the free plan the server sleeps when unused and its disk is cleared on every restart, which ends live rooms. Auctions saved on people's own devices are not affected.

## Environment

| Variable | Needed | Meaning |
|---|---|---|
| `PUBLIC_URL` | In production | Public HTTPS address, used in invitation links |
| `PORT` | No | Default 8787 |
| `TOKEN_SECRET` | Recommended | Signs seats and invitations. If unset, one is created and stored in the database |
| `DATABASE_PATH` | No | SQLite file. The Docker image uses `/data/auction.sqlite` |
| `HOST_PASSCODE` | No | If set, needed to create a room |
| `ALLOWED_ORIGINS` | No | Extra web addresses allowed to connect, comma separated |
| `PHOTO_URL` | No | Address pattern for your own player headshots, for example `https://cdn.example.com/players/{slug}.jpg`. `{slug}` becomes `trent-boult`, `{name}` becomes the encoded name. Use pictures you have the right to show |
| `ANDROID_CERT_SHA256` | Android app | Fingerprint of the key the Android app is signed with, so links open the app. Only needed for a different key than the published app's. See NATIVE.md |
| `ANDROID_APP_ID` | No | Default `com.mockauction.app` |
| `LIVE_VIEWERS` | No | Live viewer connections held at once across all auctions. Default 10000. Viewers beyond it move to the cached feed by themselves |
| `TRUST_PROXY` | Behind a proxy | `1` reads the visitor address from the proxy, for rate limits. Only set it when a proxy is in front |
| `ROOM_TTL_DAYS` | No | Unused rooms are deleted after this many days. Default 30 |
| `VITE_SERVER_URL` | Native builds | Server address built into desktop and mobile apps |

Back up with `sqlite3 auction.sqlite ".backup copy.sqlite"`.

## Installing

Open **Menu**, then **Installation guide**, then **Install on this device**. That opens `/install`, with steps for Android, iPhone, iPad and computers (`apps/web/src/screens/install.tsx`). Installing from a browser needs HTTPS (or localhost). On Android, Chrome installs a real Android app, and links to this site open in it. If one still opens in the browser, open App info, Open by default, and turn on Open supported links.

After the first visit, single player works offline. When a new version is deployed, people see an **Update now** message.

## Viewer links

They need nothing extra: `/watch/...` pages and the `/ws` connection come from the same server. If a proxy limits message size, allow 1 MB on `/ws`, because a host sharing a single-player auction sends the whole picture at the start. Shared single-player auctions live in memory for up to an hour after the host leaves and are never written to disk. With `HOST_PASSCODE` set, creating a viewer link asks for it.

### Very large audiences

There is no viewer limit in the app, so the ceiling is your server and network. Two steps raise it:

- Put a content network (Cloudflare, Fastly, CloudFront) in front, and let it cache `/api/watch/*` using the headers the server sends, with the query string as part of the key. The server then answers about once a second per location, however many people watch. Cache the app's own files and `/commentary/*` the same way, because each new viewer downloads those.
- Raise the open file limit above `LIVE_VIEWERS`, for example `ulimit -n 65536` or `ulimits: nofile: 65536` in Docker Compose.

Behind a content network, the number of people watching is a minimum, shown with a plus sign.
