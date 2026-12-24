# Camera test
Measures what live video would cost next to Nearo's room, before any of it goes into Nearo. Not part of the app and not meant to be merged.

Three parts of five minutes: the room alone, with a small picture (320×240, 15 a second, 250 kbps), with a large one (640×480, 24 a second, 800 kbps). The page sends the camera to itself, so one device does the packing and the unpacking. Not covered: the cost of the real network.

- `phone/`: a separate Android app with the page inside. It also reads the battery's current and heat.
- `laptop/`: `start.cmd` opens the page in Edge with a temporary profile and writes `result-*.txt`.
- `node build.mjs` makes the page for both.
