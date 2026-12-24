# Nearo on the Windows desktop

The room without a frame or background, at the bottom right, on top of other windows. You sign in once with the 8 digits from "Link another device"; it then shows the real looks and statuses, and shares your seat with an open page (`?desk=1` in `server.js`).

- `page/` and `build-page.mjs`: the page it shows. It is made from the site's own `public/room/`, with a few changes in the copy, so a change to the room reaches the desktop at the next build. If the room's code moves, the build stops and names the line it missed.
- `main.cpp`: the window and the mouse, in plain C++ with Windows' own WebView2. `link.h` talks to Nearo, `card.h` draws the strip that opens under the mouse and the bubble over your friend, `panel.h` the panel of the right click (its pictures are in `looks/`). Status names and poses are copied from `public/status.js` and `app.js`: change both. Settings, stored pictures and the sign-in (encrypted for this Windows user) are in `%LOCALAPPDATA%\NearoDesk`; delete that folder and the program to remove everything.
- `try.ps1`: runs it on Windows against a real server with a pretend friend (`try-server.mjs`) and checks signing in, choosing on the strip, how long a focus is, the mouse, the panel, the taskbar, power saving and memory. `server=` in `settings.ini` points it at another server.
- The "Desktop trial" workflow builds, tries and prints the program as base64 in its log.

## A new version

The program looks at `/app/desktop.json` on the site when it connects and every six hours, and replaces itself when the build there is higher, is signed with our key, and nobody is focusing or using it.

1. Raise `BUILD` in `main.cpp` and push. The "Desktop trial" workflow tries it and prints the program in its log.
2. `node desktop/publish.mjs <that Nearo.exe> <private key>` signs it and writes `public/app/desktop.exe` and `desktop.json`. Commit both. The key is kept outside this repo; without it, computers can only be updated by hand.
3. Merging puts it on the site, and every computer picks it up by itself.
