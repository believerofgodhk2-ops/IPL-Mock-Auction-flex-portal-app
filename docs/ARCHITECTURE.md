# Architecture

## One engine

`Auction` in `packages/engine/src/engine.ts` holds the whole auction as plain JSON and changes it in two ways only:

- `advance(ms)` moves auction time forward, runs the AI and resolves lots.
- `act(actor, intent)` handles a request from an identified person and returns success, a refusal with a message, or a request for confirmation.

Single player runs this class in the browser. Multiplayer runs it on the server and clients only send intents. Playback speed multiplies the time passed to `advance`, so the rules are identical at 1x, 4x and 15x. All randomness comes from a seeded generator inside the state, so the same seed and the same human actions replay the same auction.

Money is always an integer number of lakh.

## Decisions the brief left open

| Topic | What the app does |
|---|---|
| Lot order | Official set order. After the last set, preparation for the acceleration round opens |
| Skipped players | Stay available. Selecting their set or using Bring up puts them back on the block |
| Skipping in the acceleration round | The player comes back once, after the approved order |
| Pass | Final for that player. The server refuses any later bid from that franchise until the next player. Passing does not shorten the countdown |
| Pass, when the player comes back | Kept if the host skips the player and brings them back in the same round. Cleared by a host reset of the lot, and in the acceleration round, where every franchise can bid again |
| AI withdrawals | Recorded and shown as passes, with the reason. A franchise with no slot or purse shows as Cannot bid instead |
| Reset, this lot | Clears the bids. During the result pause it also undoes the sale and refunds the purse |
| Reset, whole auction | Returns to the lobby with starting purses. The audit log is kept |
| Choosing a team | Offered only after a mode is chosen. Single player shows the teams at once. Hosts get a separate link for each team as soon as the room opens |
| Team links | One seat per link. A link never displaces someone who already holds the team, and a new link cancels the old one |
| Spectators | Can look at every team, assigned or not, and cannot take one |
| Every squad full | The auction ends |
| Wisher mode | AI off. Franchises nobody takes do not bid |

## AI franchises

For each role the AI compares what a balanced 25-player squad needs with what the franchise has (`needs` in `ai.ts`), and recomputes it from the squad every time, so each purchase shifts priorities. Before each lot it sets a ceiling from estimated value, need, personality, how many alternatives remain, missed targets and a budget that holds money back for other open roles. During the lot it deliberates, hesitates, bids or steps back, and logs why.

`table.ts` makes each franchise behave like a table of people. Nothing is scripted: the same state and seed replay exactly, and a new auction draws a new seed.

| Behaviour | How it works |
| --- | --- |
| Temperament | `temper` in `franchises.json`: `patience` (thinking time), `snipe` (last-second bids), `bluff` (raising a rival's price) and `nerve` (going past its limit). `persona` holds spending taste. Both are design choices, not facts about the real teams |
| Stance | `stance` compares money per open place with the room, and how much of the purse is gone: attack, balanced or careful. Careful teams value players lower, answer slower, rarely stretch and never bluff. Worked out again before every decision |
| Spending cap | `spendCap` keeps the cheapest base price still to come for every other open place. Every AI bid respects it, bluffs, stretches and last-second bids included |
| Retained squad | A retained first choice rated 8.5 or more makes a signing cover, so it is worth less. A role with nobody above 6.5 is worth more. The last overseas place is kept for a strong player |
| Duels | The team just outbid answers first and the others wait for their moment, so most contests are between two teams and a third steps in when one stalls |
| Huddles | On big names and big prices an outbid team may stop to talk (`huddle`), 6 to 16 seconds on the 30 second timer, scaled down on shorter ones and always over before "going once". It then pushes on, carries on or lets the player go (`verdict`). Screens show it as Thinking, and the auctioneer asks it "Coming back, Mumbai?" |

`table.test.ts` checks these over full auctions. The view shares only which team is thinking, never a limit.

Quality uses percentiles within the current pool, never fixed rupee amounts, which is how the same logic works for custom pools. Results of the real auction nudge estimated values and which franchises like which players. They do not decide outcomes.

## Backdrop

`scripts/backdrop.mjs` draws the festival backdrop (floodlights, twenty-petal rosettes, stumps, waves, confetti, gold dust) as three small SVG files. `backdrop.css` layers them behind the page. The art is at full strength only outside the 1400px content area. Moving confetti layers carry no mask, because that halves the frame rate, and they stand still for people who ask for reduced motion.

## Anniversary finish

`apps/web/src/anniversary/grand.css` loads last and holds the stadium lights, pennants, mode cards, buttons and the pitch footer. `menu.css` and `ui/menu.tsx` hold the top-bar menu with the player list and the installation guide, which open as dialogs so a running auction is never left. The home page starts with the anniversary banner, kept short so the mode choice directly below it shows on the first screen. Teams and data notes follow. The header is sticky on every page and a browser test checks it. Team emblems are in `apps/web/src/ui/crest.tsx`: each is an original drawing of a landmark or craft from the franchise's home, not its logo. To use licensed logos, replace the drawing for each team there. Rules for phones, notches and the packaged apps are in `device.css`. Shared drawings (ball, wicket, bat, lamps) are symbols in `apps/web/index.html`.

## Jersey banners

`apps/web/src/ui/jersey.ts` draws one fabric per team from its IPL 2026 colours and kind of pattern, with no logos, sponsors or lettering. `kits.css` places them behind the emblems and fades them to navy behind text. Change a colour or shape in that one file and every banner follows.

## The auctioneer

One person can run an auction for the host from another device, in both modes. The engine's `Actor.auctioneer` gives them every host intent and refuses bids, passes and nominations, whatever team the request names. Their actions are signed `Auctioneer (name)` in the audit log. Membership (seats, invites, removing people) stays with the host.

- **Room size.** Up to 11 people take part, the host included: one for each franchise and one auctioneer (`SEATS` in `room.ts`). Viewers are not counted, and rooms with shared franchises have no such limit.
- **Choosing them.** The host picks **Auctioneer** beside a name in the people list, the same list that hands out franchises (`auctioneer` message), or sends the link. Giving them a franchise makes them a player again. With no auctioneer, the host runs the auction, with or without a franchise.
- **Rooms.** The link leads to one seat with the role `auctioneer`. `desk` messages, accepted from the host only, make or replace the link and switch the controls. The server refuses the auctioneer's intents while they are off.
- **Single player.** The host's browser makes the link's key and stays in charge. `relay.ts` passes requests to it as `desk-act` and returns its answer. Both the relay and the browser refuse requests while the controls are off.
- **The code.** In single player the host can also give an eight-character code, typed under Single player on the home page. It leads to the same seat as the link, and both change together. `/api/desk-code` looks it up, with a tight limit on attempts. Inside Claude, the host leaves the link's contents in a room named from the code and locked with it (`lockUp` in `lib/desk.ts`). The room code still only lets people watch.
- **Inside Claude.** Only the owner can send messages in the live room, so requests travel in the auctioneer's presence, signed with the key (`lib/desk.ts`). The key itself is never sent. Each request has a number, so it is carried out once, even if it is repeated or copied by someone else.

## Commentary

`commentate` in `packages/engine/src/commentary.ts` compares two screen states and returns the lines for what changed. Each line is a list of recorded clips, and `apps/web/src/lib/voice.ts` plays them with Web Audio.

**One auctioneer per auction.** `Caller` (`packages/engine/src/caller.ts`) runs beside the engine: on the server for rooms, in the host's browser for single player. It chooses every line, works out how long it takes from the lengths of the recordings (`plan`), and puts it in the shared view as `say`. Hosts, bidders and viewers all receive it like any other change and play it as it is, so nobody hears different words. `cut` marks a line that overtakes the one before. A device that joins in the middle of a line starts at the right place. Cached viewers play each line 1.6 seconds after it was said, which keeps the gaps between lines right.

**The hammer call is always finished.** While a result is being called, `Caller.tick` keeps `resultLeft` above the time the call still needs plus 1.2 seconds, so the next player cannot come up early. Results stay at least 6.8 seconds. In single player the browser also waits if its own sound started late. With the voice off and nobody watching, 4x playback does not wait. A host who presses Next player moves on at once.

- **Introductions.** Every player is announced in one recorded sentence of 3 to 4.5 seconds, `introOf`: "Incoming Mayank Agarwal, capped Indian right-handed batsman." Hands come from the official list (`bats` and `bowls` in `players.csv`). Every lot opens with `introTime` (4.8 seconds of auction time, more when there is something to say about the set). The engine refuses bids from people and AI alike until it ends, and the countdown does not move.
- **Set markers.** `markOf` in `engine.ts` marks a lot as first or last of its set, or as the start of the final set. She picks one of five wordings for each (four for a one-player set) and then gives the standard introduction. When the host jumps to another set, or brings up a player from one, `jumped` is set and the final set is not announced again in that auction. First and last still are. **Next set** keeps the order, so it does not count as a jump. Players in the acceleration round have no markers.
- **Sold and unsold.** `SALES` has nine ways to announce a sale and `NO_SALES` seven for a player without a buyer. Every one names the player, and every sale also names the team and the price, at every playback speed. If the player has no recording (an uploaded pool), the device reads the whole line, so the name is never dropped. Short words spoken slowly pick up a stray sound in the recording, so `HELD` in `record.py` records them at full pace and lengthens them.
- **The welcome.** Starting the auction opens the `welcome` phase, before the first player. `welcome.ts` holds five parts (greeting, 20th anniversary, franchises, players, begin) with five versions each, so there are 3,125 welcomes, all between 30 and 40 seconds. `lib/welcome.ts` picks the versions from shuffled piles kept on the host's device and sends them with `start`, so every version is used before one repeats. It is spoken at normal speed whatever the playback speed. A pause stops it, and resuming takes up the same passage from its beginning. Only the host can skip it. Without a `welcome` choice, `start` goes straight to the first player. The recordings are in `welcome.mp3`.
- **The end.** `closing.ts` chooses a goodbye once, when the auction ends, whether by itself or with **Finish auction**: one of five openings, then one of six scripts for the outcome. `full` means every squad is complete. `short` means a team has open places and at most 50 lakh for each (five thirds of the pool's median base price), or less than the cheapest player left. `open` is everything else. One or two short teams are consoled by name. The results page, saved history and every viewer show the same words, and the voice says them at any playback speed.
- **Delivery.** The style follows measurements of two reference recordings of a live auctioneer: about one call a second when teams trade bids, long pauses when they do not, pitch swings of 11 to 14 semitones on prices, and pitch and level that climb towards the hammer. `STYLE` and `KINDS` in `scripts/commentary/record.py` hold the speed, pitch, swing and loudness for each kind of line. Only the style is copied. The voice is the speech model's own, not the reference speaker's.
- **Calls.** Every bid is called at once with team and price, in changing order: "Mumbai at 8 crore 25", "8 crore 25, to Mumbai", "Thank you, Mumbai". Each price has three takes: measured, excited (big prices and long contests) and rapid (`Pace` measures the gaps between bids).
- **First bids.** The first bid on a player uses one of the five `OPENERS`, picked at random ("Delhi takes the opening bid."). Every team has its own recording of each, and two players in a row never get the same one.
- **The room.** She knows who is bidding and says so. `contest` reads the state of the fight, and `remark` picks what to add: a bidding war, "It's Mumbai, against Chennai!", praise for a persistent team, or many teams wanting the player. Teams that join late, return after a long think or bid during the closing calls are named as such, and a team that drops out after four or more bids gets a kind word.
- **Thinking.** When a table stops to talk (`lot.thinking`) she says so straight after the call and turns to it while the room waits. A person who was just outbid and has not passed is addressed in the same way.
- **Breathing.** In a long contest bids come too fast for anything but prices. Every fifth bid, and whenever a price in `MARKS` is passed, `breath` makes the engine hold the AI teams for 1.7 seconds so that a remark fits. `Caller.fits` drops a remark that the next AI bid would cut off.
- **Variety.** `vary` picks wording at random and never repeats either of the last two choices in a group.
- **Sync.** A new bid fades out the call it has overtaken. AI teams never reply faster than 1.6 seconds. A browser test measures the delay.
- **Closing.** `cues` lists what to say as the countdown runs: asking for other bids, then "Going once", "Going twice" and a last call. The two calls are always said. On the 30 and 15 second timers a short personal remark follows each, such as "Last look, Mumbai?". A test measures every pairing against the gap to the next call. Every bid restarts the countdown, so these only come when bidding has stopped. The sale is hammer, a pause, buyer, then price, both read from the recorded result.
- **One voice.** The clip list is built into the page and each recording's length is checked, so files kept from an older version are fetched again. The device voice is used only to introduce an uploaded player with no recording. After recording new clips, rebuild the web app.
- The recordings are in `apps/web/public/commentary`, one MP3 per set, `p1` to `p4` for prices, `talk.mp3` for remarks about teams and contests, `end.mp3` for the goodbyes, and `common.mp3`, with `index.json` giving each clip's position. They were made with Kokoro, an open (Apache 2.0) speech model. Nothing is sent to an outside service while playing.
- Uploaded players in a custom pool have no recorded name. The device's own voice reads those lines if there is one. Otherwise the name is left out and shown in the caption.
- Speech never holds up the bidding. A newer price replaces one still waiting, and a result cuts off bid talk. Lines are shorter at 4x, and at 15x commentary is text only.
- It is on by default, can be switched off, and affects only that device. Browsers need one tap or key press before they allow sound.

To re-record after changing players or wording:

```
pip install kokoro-onnx soundfile
node scripts/commentary/script.mjs > clips.json
python3 scripts/commentary/record.py clips.json kokoro-v1.0.onnx voices-v1.0.bin work apps/web/public/commentary
```

The two model files are on the kokoro-onnx releases page on GitHub. Pronunciations are in `scripts/commentary/pronounce.txt`, one word and its phonetic spelling per line. Finished clips are reused only while their words are unchanged, so delete the work folder after editing a pronunciation.

## Player photos

Every player in the official list has the organiser's own picture. `scripts/photos/from_pdf.py LIST.pdf` takes them out of the organiser's PDF. A row's name and its list number must both match the player, or the script stops. Each picture shows as much as the document shows and never less: a picture that is not square is first extended with more of itself, and only the rest is filled from its own edge. The result is one sheet of squares for each set in `public/photos`, with `index.json` saying who is where. A set's sheet loads when its first player comes on stage. The installed app and the standalone file carry them all, so they show offline too.

`apps/web/src/lib/photo.ts` uses these sheets for anyone on them and never looks elsewhere. A player from an uploaded list who is not on them is looked up while the app runs:

1. If the server has `PHOTO_URL`, that address is tried first. These pictures are shown as they are, cropped to the box.
2. Otherwise the player's Wikipedia page is found. It must describe a cricketer, and the birth year must fit the player's age (or, with no age, the country must match), so a namesake is not shown. Only freely licensed pictures with a credit are used, and the credit appears at the top of the card.
3. `face.ts` looks for one clear front-facing face, using the small pico detector (MIT) in `public/faces.bin`, and crops to head and shoulders. It finds faces and does not identify anyone. Side-on, distant and group pictures are turned down.
4. Anything else, including being offline or a picture that fails to load, leaves the initials showing. They sit under the photo in the same box, so the size never changes.

The box sits beside the name at every screen size and in every mode. Its top is level with the top of the name. It is a square, 152 on each side on wide cards, and scales down in the same shape on phones and tablets. The version inside Claude may not load pictures from other sites, so there only the organiser's pictures show.

## Multiplayer

- Clients connect to `/ws` and send a signed seat token first. Tokens are HMAC-signed and carry a version, so the host can revoke them.
- Every message is validated and rate limited. Message ids only go up, so a resent bid is refused.
- The server brings its clock to the current instant before handling a bid. Arrival order is therefore exact and nothing is accepted after zero.
- Host actions carry the marker of the lot they were made on. A double click, or a click on a screen that is out of date, is refused.
- After each change the server sends only the changed sections. Tests hold these under 4 KB. A client receives the full state once, when it connects.
- The AI seed is hidden from shared rooms until the auction ends, because it could be used to work out AI ceilings.

SQLite stores the room state plus participants, invitations, custom pools, results, bids and audit rows. After a restart a live room comes back paused, with the same seats, and the host resumes it.

## Limits

One server process owns each room in memory. A single process handles many rooms, but running several processes needs routing by room code.

## Team colours during bidding

`apps/web/src/ui/wash.tsx` paints the page and the player card in the highest bidder's colour, taken from `data/official/franchises.json`. Each change fades a new layer in over the old one, so only opacity animates. Changes are at least 350 ms apart, so a fast bidding war never flashes, and the latest bid always wins. The card uses a darker shade of the same colour so its text stays readable. On the sold screen the green graphic is fixed and only the winner's banner (`.v-to` in `live.css`) takes the team colour. After changing a team's `color` or `ink`, run `node scripts/build-data.mjs`; a unit test checks that the two are readable together.

## Spectators and viewer links

`apps/web/src/screens/watch.tsx` is the only screen a spectator gets. It is built without bidding, host or management controls, and shows live auction information, subtitles, a separate voice switch and volumes, and one Leave auction button. Spectators who join by room code, people on a viewer link and the host's own preview all use it.

| Where the auction runs | Viewer link | Who carries the feed |
| --- | --- | --- |
| Multiplayer room | `/watch/CODE?token=…` | The room itself (`Room.watch`) |
| Single player, with the server | `/watch/CODE?token=…` | `Relay` in `packages/server/src/relay.ts`, fed by the host's browser |
| Single player, inside Claude | `…/artifact/ID#watch-code` | The artifact's live room (`viaClaude` in `share.ts`, `roomwatch.ts`) |
| Standalone HTML file | None | Only the preview on the same screen |

- **Read-only by construction.** A viewer holds no seat. `app.ts` answers a viewer's ping and request for finished results, and refuses everything else before it reaches an auction. In Claude, the platform lets only the artifact's owner and editors send; a viewer can only ask for the picture again.
- **Links.** Server links are signed, are removed from the address bar on opening, and stop working when the host replaces them. The same link works again after a reload or a server restart.
- **Hidden from viewers.** The random seed (it would reveal the AI teams' limits), the audit log and host actions.
- **Staying in step.** The host sends what changed, a clock message every one to two seconds, and the whole picture to newcomers or anyone who missed a message. If the host drops out, viewers see the auction paused until they return.

`LSG`'s shield is filled with artwork (`#lsg-art` in `index.html`), and `RCB` and `PBKS` with gradients (`#rcb-art`, `#pbks-art`), in place of a flat colour. `ART` in `crest.tsx` lists such teams.

## Late bids

In about 40% of sales, a bid lands after "going once". `mayLurk` in `engine.ts` lets a team go quiet, still shown as in: usually the last AI challenger, sometimes a sniper that has not bid yet, and `strike` places its bid at a random moment before the hammer. A team may also be tempted by a player it had judged slightly too dear (`tempt`), or go 10 to 28% past its limit once, depending on its nerve and never past its spending cap. Purse, squad and pass rules apply as usual, and the bid restarts the countdown. `LATE` sets how often teams try; `late.test.ts` plays full auctions at every countdown length and fails if the result drifts from 33 to 48%. Any bid after "going once", a person's included, is marked `late`, which only gives the auctioneer her surprised line ("Wait, wait! A late bid!"), in the voice and the subtitles. The owner asked that nothing else on screen calls a bid late, so there is no badge and the bid's logged reason does not mention it.

## Sizing

`anniversary/fit.css` sizes the bidding card and the sold screen from their own box with container queries, so they fit any window shape. On the sold screen everything is measured in `--u`, taken from the tighter of height and width. The striped panel takes its size from the logo inside it, whatever the logo's proportions, and repeats its pattern a whole number of times.

## Voice in the one-file version

App previews can block pages from fetching `data:` addresses, which silenced the packed recordings. `packed()` in `platform.ts` unpacks them in the page.

`anniversary/blend.css` gives three teams a gradient in place of a flat colour: Lucknow from its stripe blue into its base red, Bengaluru from navy into scarlet, and Punjab from red into royal blue. It shows on the page, player card, highest bid and sold banner. To give another team one, add a `[data-kit=ID]` rule with `--blend` and `--blend-deep`; a unit test checks that text stays readable along the whole of each.

The highest bid, amount and team name are pure white for every team, during bidding and when sold. `band()` in `ui/wash.tsx` sets the strip behind them: the team colour as it is when white reads at 4.5:1 or better on it, otherwise a deeper shade. Chennai, Hyderabad and Rajasthan are listed in `PLAIN`: the exact official colour with plain white text, by the owner's choice. White on them measures 1.5:1, 3.2:1 and 3.9:1, below the 4.5:1 of WCAG AA. The sold outline uses the same colour. No line is drawn above the strip. When a player is sold the card has one outline on all four sides in the winner's colour (`rim()`), drawn over the content so nothing covers it.

## Audiences of any size

**View Auction** shows the room code and the link together (`Invite` in `share.tsx`, used by both modes). In single player, opening it starts sharing. In a room, the host opening it creates the link, and from then on every participant gets the same link from the same button. Only the host can replace it. Nobody approves viewers, and they can arrive before the start or at any point after it. `POST /api/rooms/CODE/watch` gives the same access to someone who has only the code, for rooms and shared single-player auctions alike. Replacing the link in single player also gives a new code, because the old link has the old code in it. A room keeps its code, since players join with it. Inside Claude the code is the end of the link (`#watch-code`) in capitals, and Spectate accepts it there too.

`packages/server/src/audience.ts` carries the feed for rooms and shared single-player auctions, with no limit in the code:

1. **Live connections.** An update is turned into bytes once and sent in slices of 1,000. A viewer whose line stalls is skipped, then given the whole picture once it clears.
2. **Cached feed.** `GET /api/watch/CODE/state` is one small answer, rebuilt at most once a second and the same for everybody, with cache headers. `PollWatch` uses it when the server is at its live connection limit (`LIVE_VIEWERS`, it closes with 4006) or the viewer's network blocks live connections. It runs one to two seconds behind.

`node scripts/load.mjs 5000` measures it after `npm run build`. The auction itself still runs in one server process; only the audience scales out.

## Refreshing

`apps/web/src/lib/keep.ts` remembers the open page, its scroll position and the choices on it (`useKept`) in `sessionStorage`, so they last for the tab and a new tab starts fresh. `intro.js` skips the opening on a refresh. As a page closes, `LocalSession.hide` writes the whole auction, clock included, and `reopen` carries on from it without pausing. A copy also goes to IndexedDB every 1.5 seconds while things change, in case the browser is killed. Rooms and viewers reconnect to the server and get the current picture. Browsers may ask for one tap before sound plays again after a refresh.

## Sold and unsold

`ui/finale.tsx` draws the stage around a result (fireworks and streamers, or dust, ash and embers) on one canvas behind the words. `finale.css` has the lights and the movement. The same hammer comes down for both: at 0.44 seconds for SOLD and 0.5 for UNSOLD. The tick or cross comes out of the blow, and the word follows it. `HIT`, `FALL` and `--hit` hold these moments, and `sound.ts` uses the same ones. Neither file changes the logo, fonts, names or banner. People who ask for reduced motion get the still picture.

## Emblem and app icons

`scripts/logo.mjs` draws the auction emblem (crowned shield, laurels, gavel, ball and 2027 ribbon) and writes it into `index.html` as the `mark` symbol. `scripts/icons.mjs` turns the same drawing into every app icon and splash screen for the web, desktop, Android and iOS. After a change to the drawing, run `node scripts/logo.mjs && node scripts/icons.mjs`. It is an original design and uses no official logo.

## Invite links and the Android app

`readDesk` in `lib/links.ts` reads what is pasted under Join as auctioneer: the code, the link, or a message with the link in it. Any other link gets a sentence saying what it is.

A team's invite link is for one person. The first to open it gets the franchise. After that it leads back only from a device that already holds that seat, which it proves with its seat token. **New link** lets the next person who opens it take the seat over and signs the old device out. A franchise the host gave, by link or from the list, can only be changed by the host. Before the start the host can also give away a franchise somebody picked. Shared franchises have no such limit.

Every link to the portal opens the installed Android app, the home page included. An app installed from Chrome takes every link inside the manifest's `scope`. The packaged app takes them through the intent filter in `AndroidManifest.xml`, and `MainActivity` opens the same path inside the app. For that the server publishes `/.well-known/assetlinks.json` with the published app's key, or the one in `ANDROID_CERT_SHA256`. The Claude version's links are claude.ai addresses, so they cannot open the app.

## Sound before the auction, and buttons

`lib/music.ts` plays ten hard-rock tracks of about two minutes, in a random order that changes each time round, on every page before an auction. It fades out when the auction itself starts and carries on afterwards. The tracks are written and rendered by `scripts/music/rock.py`, with sounds from `compose.py` and `matchday.py`, so they belong to this project; run it to change them. `lib/taps.ts` computes the button sounds (a knock, the gavel, a chip, bat on ball) and picks one from the kind of control pressed. Each has its own switch in the top bar (`ui/sounds.tsx`), and button sounds can also be switched in the menu during an auction. "Enter without sound" turns both off for that visit.

## Music while a franchise thinks

`lib/tension.ts` plays a heartbeat that quickens under music while an AI franchise has stopped to talk (`lot.thinking`), or three seconds after a person who has bid on the player is outbid. It takes two tracks in turn, ends with a blow when somebody bids, fades for anything else, and always rests for at least five seconds. It has its own audio output and only reads `voice.speaking` to step back while the auctioneer talks, so it cannot stop or delay her. It follows the auction's Sound button and plays at normal speed only. `scripts/music/tension.py` makes the recordings.

## The artwork

The emblem, trophy, bat, ball, stumps, hammer, floodlights, stadium and ground share the look of the auction logo: a dark brown outline, gold sheen, soft shade and white glints. They are drawn in code in `scripts/art/kit.py` and `scenes.py`. `shoot.mjs` turns the drawings into pictures, and `place.py` writes `public/art/*.webp` and one `<symbol>` for each in `index.html`. The ball is the white one of limited-overs cricket: six rows of stitches, green outside and white beside the join. The trophy, stickers and patterns are our own designs, with no brand or maker's name. `ground_m` is the footer picture for narrow screens. In the single-file version each picture is folded in once.

    python3 scripts/art/scenes.py /tmp/art && node scripts/art/shoot.mjs /tmp/art && python3 scripts/art/place.py /tmp/art

## The strike

`Tick` in `screens/stage.tsx` holds the block, the hammer and the mark together. `Finale` measures the card and sets the hammer's size and the way from the mark's place to the middle, so the hammer is never cut off and the tick or cross always springs from the blow.

## Bringing a player or a set forward

The host's "All sets" menu searches every player and set, and can show one set alone. **Bring up** sends `bringUp` with a `pid` or a `set`; `takeBack` undoes it. Both are host-only.

- `AuctionState.up` holds what is waiting, soonest first. `openNext()` empties it before it looks at the running order. `setIdx` does not move, so the auction returns to the set it was in without having to remember it.
- The open lot is never dropped. The entry opens when that lot ends, or at once on **Next player**.
- A set stays at the front until its players run out. Anything brought up meanwhile goes ahead of a set that has started, and behind entries that have not.
- A set that was brought forward gets its own first and last announcements. A single player from another set gets none.
- **Next set** leaves only the set that was brought forward. **Go**, the acceleration round, a restart and the finish clear the list.
- `selectPlayer` still opens a player at once. The acceleration round uses it.

## Back, Home and leaving an auction

`lib/route.ts` keeps every page as a step in the browser's own history, so a phone's Back, the browser's Back and the Back buttons on the pages all go one page back. The single-file and Claude versions have one address, so there the page is stored in the step.

- A page's choices (`k:` in `lib/keep.ts`) and scroll position are put away as somebody moves on and brought back when they return.
- A page opened from a link gets the home page placed behind it, so Back leads there and not out of the portal.
- The menu has the same three choices on every page: Home, Player list and Installation guide.
- While an auction runs, Home and Back ask first. `Live` in `main.tsx` leaves the question in `guard`. A yes from the host sends `quit`, waits for the results to be saved and goes home. A player, viewer or auctioneer leaves alone. In the lobby and on the results nobody is asked.
- **Closing the app.** Back on the home page asks "Quit the game?". In the Android app, `MainActivity` hands every press of Back to `window.appBack`, and `AppShell.quit()` closes the app. The installed web app has a step behind the home page that catches Back; a web page may not always close itself, so if it stays open it says to press Back once more. An ordinary browser tab is left alone. A new Android app file has to be built for this to reach the Android app.

## The top bar at every width

`anniversary/bar.css` keeps the bar full as the screen narrows. The floodlights shrink with the room beside the anniversary name. Where they do not fit, the name grows instead. The two sound buttons sit in the bar from 560 to 640 pixels and from 901 up, and just below it at other widths. A test checks every 13 pixels for gaps over 50 and for overlaps.
