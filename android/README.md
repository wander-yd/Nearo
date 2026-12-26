# Nearo's Android app

Shows the live site and nothing else. Changes to the site reach it by themselves; this folder only matters when the app around it changes.

To release a new version:

1. Raise `versionCode` in `app/build.gradle` and `../public/app/version.json` together.
2. Open a pull request. The "Android app" check builds the app, tries it on an emulator and prints the unsigned APK in its log.
3. Sign that APK with the one key every version uses (kept outside this repo) and commit it as `../public/app/nearo.apk`.

Phones install it the next time Nearo is off screen with no focus running. Once merged, the "App release" workflow also puts the APK on the repo's Releases page.

The room over other apps is off until it is switched on in Nearo's settings. It runs in its own process: `Floating.java` is the switch, `FloatService.java` the window, `FloatLink.java` its line to Nearo and `FloatRoom.java` the room's page, which it shares with the desktop program (`../desktop/page`). Pushed over the left or right edge of the screen, half of them stays in sight, or only a tab (`FloatTab.java`); the other one then sits on the side in sight. `FloatCard.java` is the card that a tap opens; what it offers, with pictures of yourself, comes from the page each time Nearo is open (`FloatActs.java`, `handCard` in `../public/app.js`). The emulator cannot draw 3D, so `check-float.mjs` gives it a plain page instead.
