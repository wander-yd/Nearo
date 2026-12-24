# Nearo on the Windows desktop

The room without a frame or background, at the bottom right, on top of other windows. You sign in once with the 8 digits from "Link another device"; it then shows the real looks and statuses, and shares your seat with an open page (`?desk=1` in `server.js`).

- `page/` and `build-page.mjs`: the page it shows. It is made from the site's own `public/room/`, with a few changes in the copy, so a change to the room reaches the desktop at the next build. If the room's code moves, the build stops and names the line it missed.
- `main.cpp`: the window, the mouse and the menu, in plain C++ with Windows' own WebView2. `link.h` talks to Nearo, `card.h` draws the card that opens under the mouse. Status names and poses are copied from `public/status.js` and `app.js`: change both. Settings, stored pictures and the sign-in (encrypted for this Windows user) are in `%LOCALAPPDATA%\NearoDesk`; delete that folder and the program to remove everything.
- `try.ps1`: runs it on Windows against a real server with a pretend friend (`try-server.mjs`) and checks signing in, choosing on the card, the mouse, the taskbar, power saving and memory. `server=` in `settings.ini` points it at another server.
- The "Desktop trial" workflow builds, tries and prints the program as base64 in its log.
