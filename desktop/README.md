# Nearo on the Windows desktop

The room without a frame or background, at the bottom right, on top of other windows. You sign in once with the 8 digits from "Link another device"; it then shows the real looks and statuses, and shares your seat with an open page (`?desk=1` in `server.js`).

- `page/` and `build-page.mjs`: the page it shows, made from the site's own `public/room/` with a few changes in the copy. The site hands it out as `/app/room.json`, and the program takes the newest one by itself (`room.h`), so **a change to people, animals or furniture needs no new program**. If the room's code moves, `test/desk.test.js` fails and names the line `build-page.mjs` missed. Raise `NEEDS` there when `desk.js` starts to rely on something older programs don't have. A room that doesn't start within a minute is dropped for the copy inside the program.
- `main.cpp`: the window and the mouse, in plain C++ with Windows' own WebView2. `link.h` talks to Nearo, `card.h` draws the strip that opens under the mouse and the bubble over your friend, `media.h` the music app in use through Windows' own media controls (what plays never leaves the computer), `panel.h` the panel: what you do, the settings of the right click (its pictures are in `looks/`) and the rare things. `acts.h` holds what there is to choose: the page on the same computer hands over what was used last and what someone wrote (`choices` in `server.js`), and the room's page draws the small pictures once for every look. `install.h` puts the program in `%LOCALAPPDATA%\Programs\Nearo` and in the Start menu on its first start, answers `nearo:` links from the page's mini window button, and opens Nearo in a browser window without tabs. Status names are copied from `public/status.js` and `app.js`: change both. Settings, stored pictures and the sign-in (encrypted for this Windows user) are in `%LOCALAPPDATA%\NearoDesk`; remove Nearo in Windows' settings to delete everything.
- `write.h`: writing a status of your own in the panel, with the motion that goes with it (picked from pictures; until then the words choose). It goes into the list that Nearo's page keeps (`wrote`), as soon as that page is open.
- `tuck.h`: pushing the room into the left or right edge. Under 80% in sight half of it stays, under 35% only a paper tab with your friend's status; a click brings it back, the mouse on the tab lets it peek. Never at an edge where another screen begins.
- `try.ps1`: runs it on Windows against a real server with a pretend friend (`try-server.mjs`) and checks signing in, choosing on the strip, how long a focus is, the mouse, the panel, the taskbar, power saving and memory. `server=` in `settings.ini` points it at another server.
- The "Desktop trial" workflow builds, tries and prints the program as base64 in its log.

## A new version

The program looks at `/app/desktop.json` on the site when it connects and every six hours, and replaces itself when the build there is higher, is signed with our key, and nobody is focusing or using it.

1. Raise `BUILD` in `main.cpp` and push. The "Desktop trial" workflow tries it and prints the program in its log.
2. `node desktop/publish.mjs <that Nearo.exe> <private key>` signs it and writes `public/app/desktop.exe` and `desktop.json`. Commit both. The key is kept outside this repo; without it, computers can only be updated by hand.
3. Merging puts it on the site, and every computer picks it up by itself.
