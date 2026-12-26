// The rules of docs/ui.md that a test can check. Every panel is found by itself, so a new one is checked too.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strings } from '../public/strings.js';
import { launch, newUser, output, panelStill, roomPath, roomReady, startServer } from './helpers.js';
import { problems } from './ui-check.js';

const database = process.env.TEST_DATABASE_URL;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
let server, browser;
before(async () => {
  server = await startServer({ env: { DATABASE_URL: database ?? '' } }); // with accounts there are more panels
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
});

for (const lang of ['hant', 'en']) test('every panel can be read, touched and closed on a small phone: ' + lang, async () => {
  const page = await newUser(browser, { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, locale: lang === 'en' ? 'en-US' : 'zh-TW' });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  const panels = await page.evaluate(() => [...document.querySelectorAll('section.sheet')].map(panel => panel.id.replace('-panel', '')));
  assert.ok(panels.length > 15, 'found: ' + panels);
  const wrong = {};
  for (const name of panels) {
    const opened = await page.evaluate(name => {
      document.querySelector('.sheet:not([hidden]) [data-close]')?.click();
      const button = name === 'focus' ? document.getElementById('start') : document.querySelector(`[data-open="${name}"]`);
      button?.click();
      return button ? !document.getElementById(name + '-panel').hidden : null;
    }, name);
    if (opened === null && !database && name === 'books') continue; // the bookshelf is only there with accounts
    assert.ok(opened, name + ' opens');
    await panelStill(page);
    const found = await problems(page, '#' + name + '-panel');
    const head = await page.evaluate(name => {
      const panel = document.getElementById(name + '-panel'), close = panel.querySelector('.sheet-head [data-close]');
      return { close: Boolean(close?.checkVisibility()), named: Boolean(panel.getAttribute('aria-label') || panel.querySelector('h2')?.textContent) };
    }, name);
    if (!head.close) found.push('no round close button at the top right (.sheet-head [data-close])');
    if (!head.named) found.push('no name');
    if (found.length) {
      wrong[name] = found;
      await page.screenshot({ path: join(output, `panel-${lang}-${name}.png`) });
    }
  }
  assert.deepEqual(wrong, {}, 'see docs/ui.md');
  assert.deepEqual(page.errors, []);
});

// Panels show icons and names. A sentence is only for where something goes wrong without it: something
// that cannot be undone, a mistake to put right, or a choice that needs to be understood first.
const sentences = ['pairHint', 'passkeyUnknown', 'googleNew', 'googleWait', 'googleLost', 'googleTaken', 'signInNone', 'readingCancelAsk', 'signInRemoveLast', 'welcomeHint', 'keptConfirm', 'keptTold', 'albumLink', 'albumBad', 'inviteIsDevice', 'pairTaken', 'unpairHint', 'askSent', 'homeLocked', 'storedLooks', 'friendKeep', 'filmBlockedApp'];
test('no explanations: a long text needs a reason', () => {
  const long = Object.keys(strings.hant).filter(key => typeof strings.hant[key] === 'string' && strings.hant[key].length > 20 && !sentences.includes(key));
  assert.deepEqual(long, [], 'an icon and a name are enough. If something goes wrong without the sentence, add it to the list here');
});

// The phone app draws its own card.
test('the card of the floating room keeps to the colours and sizes of the page', () => {
  const card = read('android/app/src/main/java/app/nearo/FloatCard.java'), page = read('public/style.css').toLowerCase();
  const colours = [...new Set([...card.matchAll(/0xff([0-9a-f]{6})/gi)].map(([, colour]) => colour.toLowerCase()))];
  assert.deepEqual(colours.filter(colour => !page.includes('#' + colour)), [], 'use a colour of public/style.css');
  const heights = [...new Set([...card.matchAll(/setMinHeight\(dp\((\d+)\)\)/g)].map(([, high]) => Number(high)))];
  assert.deepEqual(heights.filter(high => high < 44), [], 'at least 44 dp to touch');
  // Emoji are for people: what they do, and what is sent to them. Everything else is a line icon.
  const people = ['👋', '❤️', '📱', '📖', '☕', '🙂', '💬'];
  const later = ['👆', '🧊', '🔋', '🛋️', '🏠', '👥', '📌', '🌦️']; // the page "Size and look", until it is drawn anew: take them out with it
  const emoji = [...new Set(card.match(/\p{Extended_Pictographic}\ufe0f?/gu))];
  assert.deepEqual(emoji.filter(one => !people.includes(one) && !later.includes(one)), [], 'use a line icon, as the page does');
});
