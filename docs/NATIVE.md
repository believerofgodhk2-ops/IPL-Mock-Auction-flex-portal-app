# Android, iOS and desktop

First build the web app with your server address, so multiplayer works inside the native apps:

```
VITE_SERVER_URL=https://auction.example.com npm run build
```

Without it the apps still play single player offline, and multiplayer is switched off. Pushing to GitHub with the repository variable `SERVER_URL` set makes CI build every package below.

The apps carry the whole portal inside them, so single player works with no connection. Inside the app the opening sequence plays by itself, the screen stays awake during an auction, exports open the share sheet, and Android's back button asks before leaving an auction. That code is `apps/web/src/lib/mobile.ts`. Icons and launch screens come from `node scripts/icons.mjs`, which uses the emblem in `scripts/logo.mjs`.

## Android (7.0 or newer)

Needs JDK 21 and the Android SDK.

```
cd apps/mobile && npm install
npm run android:debug       # android/app/build/outputs/apk/debug
npm run android:release     # APK and AAB
```

CI installs the debug build on virtual phones and a tablet and plays an auction in it (`e2e/android-app.mjs`).

Create a signing key once, and keep it safe. Google Play needs the same key for every update.

```
keytool -genkey -v -keystore release.jks -alias auction -keyalg RSA -keysize 2048 -validity 10000
```

Set `ANDROID_KEYSTORE` (full path), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` before the release build. CI also needs the key as the secret `ANDROID_KEYSTORE_BASE64`. Raise `versionCode` in `android/app/build.gradle` for each release, then upload the AAB in Play Console.

### Links that open the app

Tapping any link to the portal opens the installed app instead of the browser, the home page included. If the app is already open, the home page link only brings it forward, so an auction is not interrupted. Without the app, the link opens in the browser. Links to `/install` and `/download/` go on to the browser, because that is where the app is updated. Three things have to match:

1. **The app file has this feature.** Version 3.1.0 of 27 December 2026 does not, and it also has the old logo and the old look. Any release built from this code has it. The key of 3.1.0 is lost, so newer apps have a new key from January 2027. Android refuses them over 3.1.0: people remove the old app once, which also deletes the auctions saved in it. Later versions install over each other.
2. **The address.** Set `VITE_SERVER_URL` for the Android build as well as the web build. The app only takes links to that address.
3. **The key.** The server publishes `/.well-known/assetlinks.json`, which Android checks when the app is installed. It already names the key of the published app, `A3:30:C6:9A…50:BE`. For another key, set `ANDROID_CERT_SHA256` on the server. Read a fingerprint with `keytool -list -v -keystore release.jks -alias auction`. If Google Play signs the app, use the one in Play Console. Separate several with commas.

The copy that Chrome installs (Add to Home screen) cannot be confirmed this way, so newer Android versions may open the browser first. Open supported links in its App info settings turns that off. The app file is the sure way.

Check it on a phone with `adb shell pm get-app-links com.mockauction.app`. The address should say `verified`.

If you already published an app with another ID, change `appId` in `capacitor.config.json` and `applicationId` in `build.gradle` to match before building.

### The app file on the install page

The website offers `downloads/IPL-2027-Mock-Auction.apk`. Every build writes `build.json` with a stamp that changes when the portal changes, and the app carries the same file. The server compares the two at `/api/app`. If the app file is an older portal, the install page holds it back and leads with the browser version, which is always the newest.

`.github/workflows/android-release.yml` renews the app file by itself. After every change on `main` it builds the app, gives it a higher `versionCode`, signs it, checks the key, the links and the stamp, and commits it to `downloads/`. It needs four repository secrets, made from the signing key. Keep a copy of the key file somewhere safe, because GitHub never shows a secret again:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The key file as text: `base64 -w0 release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | The password of the key file |
| `ANDROID_KEY_ALIAS` | `auction` |
| `ANDROID_KEY_PASSWORD` | The password of the key |

Without them the workflow stops with a message and the website keeps working. If that key is lost, make a new one, change `APP_KEY` in the workflow and in `packages/server/src/index.ts` to its fingerprint, and ask people to remove the old app before installing the new one.

An installed app asks the website whether a newer app is offered, and shows **Update the app** when there is one.

If Android still opens a room, viewer or auctioneer link in the browser, that page has an **Open in the app** button.

## iOS and iPadOS (16.2 or newer)

Needs a Mac with Xcode and an Apple Developer account. CocoaPods is not used.

```
cd apps/mobile && npm install && npm run ios:open
```

Choose your team under Signing & Capabilities, then Product, Archive, Distribute App. That produces the `.ipa` or uploads to App Store Connect.

## Desktop

```
cd apps/desktop && npm install
npm run dist:win      # on Windows: .exe and .msi
npm run dist:mac      # on a Mac: .dmg
npm run dist:linux    # .AppImage
```

For signed builds set `CSC_LINK` and `CSC_KEY_PASSWORD`. For macOS notarisation also set `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. Unsigned installers run, but Windows and macOS show a warning.

## Before a store release

The app uses its own crests and icon and says it is unofficial. Franchise and tournament names are trademarks, so check store rules and get permission or legal advice before publishing under them.
