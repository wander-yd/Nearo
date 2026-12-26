# Nearo: guide for AI assistants

A shared cabin where two people keep each other company while they focus. Node 24, plain JavaScript, no build step and no framework. `README.md` says what everything does. This repository is public: commit no secrets, keys, or anything private about the people who use it.

## Read this first

| Before you change | Read |
|---|---|
| Anything people see or touch: panels, buttons, words, the floating room, the desktop panel | [docs/ui.md](docs/ui.md) |
| The room, people, animals, things, movement, light | [docs/art.md](docs/art.md) |
| The phone app | [android/README.md](android/README.md) |
| The Windows program | [desktop/README.md](desktop/README.md) |

Nearo's interface exists three times: the page, the phone's floating room and the Windows program. A change to one is not finished before you have looked at the other two.

## Commands

| Task | Command |
|---|---|
| Install | `npm ci`, then `npx playwright install chromium` |
| Run | `npm start`, then open http://localhost:3000 |
| All tests | `npm test` (set `TEST_DATABASE_URL` for the account tests) |
| The interface rules | `node --test test/panels.test.js` (a few seconds) |
| Stored pictures, after a change to the room | `npm run pictures` |

## Rules

- Reply in the language the owner writes in (English, Traditional or Simplified Chinese).
- Every text exists in all three languages in `public/strings.js`.
- A bug gets a test that fails first. Never skip or delete a test to get green.
- One concern for each pull request, with pictures of what changed for the eye.
