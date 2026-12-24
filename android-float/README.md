# Nearo Float, a trial

The room without a frame, floating over other Android apps, with pretend statuses. It is a separate app (`app.nearo.floating`): it can't go online and never touches Nearo itself.

- `FloatService.java` owns the windows: drag to move, pinch to size, tap for the card (`Card.java`), drop on the ✕ to close. Everything stops while the screen is off.
- Power saving (`SheetView.java`) shows stored pictures of the room from 40 sides. Live 3D (`LiveView.java`) shows the desktop program's page, `desktop/page/`, in a see-through web view.
- `build-assets.mjs` makes both from the site's own room; run it before building.
- The "Android float trial" workflow builds it, tries it on an emulator (`check.mjs`) and prints the unsigned APK in its log. Sign it like Nearo's app, see `android/README.md`.
