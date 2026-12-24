# Nearo on the Windows desktop (trial)

The room without a frame or background, at the bottom right, on top of other windows. Statuses are pretend; it does not talk to Nearo yet.

- `page/` and `build-page.mjs`: the page it shows. It is made from the site's own `public/room/`, with a few changes in the copy, so a change to the room reaches the desktop at the next build. If the room's code moves, the build stops and names the line it missed.
- `main.cpp`: the window, the mouse and the menu, in plain C++ with Windows' own WebView2. Settings and stored pictures are in `%LOCALAPPDATA%\NearoDesk`; delete that folder and the program to remove everything.
- `try.ps1`: runs it on Windows and checks pictures, clicks through empty places, dragging and memory.
- The "Desktop trial" workflow builds, tries and prints the program as base64 in its log.
