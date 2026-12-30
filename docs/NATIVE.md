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

1. **The app file has this feature.** Version 3.1.0 of 27 December 2026 does not. Build a new release from this code, raise `versionCode` above 8, sign it with the same key, and replace the file the website offers. People then install it over the old one.
2. **The address.** Set `VITE_SERVER_URL` for the Android build as well as the web build. The app only takes links to that address.
3. **The key.** The server publishes `/.well-known/assetlinks.json`, which Android checks when the app is installed. It already names the key of the published app, `D6:1C:52:B8…58:1F`. For another key, set `ANDROID_CERT_SHA256` on the server. Read a fingerprint with `keytool -list -v -keystore release.jks -alias auction`. If Google Play signs the app, use the one in Play Console. Separate several with commas.

The copy that Chrome installs (Add to Home screen) cannot be confirmed this way, so newer Android versions may open the browser first. Open supported links in its App info settings turns that off. The app file is the sure way.

Check it on a phone with `adb shell pm get-app-links com.mockauction.app`. The address should say `verified`.

If you already published an app with another ID, change `appId` in `capacitor.config.json` and `applicationId` in `build.gradle` to match before building.

To offer the signed app on the website, save it as `downloads/IPL-2027-Mock-Auction.apk`. The install page then shows the download button.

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
