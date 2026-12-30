// Statuses and being together without a timer: your status reaches the friend
// and the room list, how long it has lasted stays on your own screen, and the
// clock shows only during a focus and its break.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanCustom, cleanStatus, emojiFor, fitsFocus, fromWords, groups, motions, ownDoes, poseOf, statuses } from '../public/status.js';
import { closePanel, launch, mySeat, newUser, openPanel, output, pickLook, pickStatus as pick, roomPath, roomReady, setMyName, startFocus, startServer, toBreak, until } from './helpers.js';

let server, browser;
const users = [];
const user = async options => { const page = await newUser(browser, options); users.push(page); return page; };
const friendHere = page => until(page, 'friend online', () => document.querySelectorAll('.seat.wavable').length === 1);
const statusIs = (page, seat, text) => until(page, 'status ' + text, ([i, text]) =>
  document.getElementById('seat' + i + '-status').textContent === text, [seat, text]);

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

test('the Android card offers the same things under the same tabs', () => {
  const card = readFileSync(new URL('../android/app/src/main/java/app/nearo/FloatActs.java', import.meta.url), 'utf8');
  const list = card.slice(card.indexOf('KINDS = {'), card.indexOf('  };', card.indexOf('KINDS = {'))).split(/^    \{/m).slice(1);
  assert.deepEqual(list.map(tab => Object.fromEntries([...tab.matchAll(/new Kind\("(\w+)", "([^"]+)"/g)].map(([, kind, icon]) => [kind, icon]))), Object.values(groups));
  const stops = /STOPS = Set\.of\(([^)]*)\)/.exec(card)[1].match(/\w+/g);
  assert.deepEqual(stops.toSorted(), Object.keys(statuses).filter(kind => !fitsFocus(kind)).toSorted());
});

test('a status reaches the friend and the room list, without how long it has lasted', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  const received = [];
  b.on('websocket', ws => ws.on('framereceived', frame => received.push(String(frame.payload))));
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(a, '小明');
  const seat = await mySeat(a);

  for (const [kind, label, emoji, pose] of [
    ['gym', '健身', '💪', 'idle'], ['yoga', '瑜伽', '🧘', 'idle'],
    ['walk', '走走', '🚶', 'idle'], ['rest', '休息', '🛋️', 'idle'], ['eat', '吃东西', '🍜', 'idle'], ['cook', '煮饭', '🍲', 'idle'], ['phone', '玩手机', '📱', 'phone'], ['laptop', '用电脑', '💻', 'idle'],
  ]) {
    await pick(a, kind);
    assert.equal(await a.getAttribute(`[data-status=${kind}]`, 'aria-pressed'), 'true');
    for (const page of [a, b]) {
      await statusIs(page, seat, label);
      assert.equal(await page.textContent(`#seat${seat}-scene .bubble-emoji`), emoji);
      assert.equal(await page.getAttribute(`#seat${seat}-scene`, 'data-state'), pose);
    }
  }

  // 12 minutes ago: shown to A after a reload, never to B.
  await a.evaluate(() => {
    const status = JSON.parse(localStorage.getItem('body-doubling:status'));
    localStorage.setItem('body-doubling:status', JSON.stringify({ ...status, since: Date.now() - 12.5 * 60_000 }));
  });
  await a.reload();
  await statusIs(a, seat, '用电脑');
  assert.equal(await a.textContent(`#seat${seat}-left`), '12 分钟');
  await friendHere(b);
  await statusIs(b, seat, '用电脑');
  assert.ok(await b.isHidden(`#seat${seat}-left`), 'the friend sees no minutes');
  assert.ok(received.length && !received.some(text => text.includes('since')), 'and the server does not send them');

  await b.goto(server.url + '/?list');
  await until(b, 'status in the room list', () => document.querySelector('#room-list .presence')?.textContent === '小明 在线 · 用电脑');
  await pick(a, 'here');
  await until(b, 'plain presence', () => document.querySelector('#room-list .presence')?.textContent === '小明 在线', undefined, 15_000);
});

test('your own words and emoji reach the friend, the room list and your next visit', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(a, '小明');
  const seat = await mySeat(a), tag = page => page.evaluate(i => ['emoji', 'words'].map(part => document.querySelector(`#seat${i}-scene .bubble-${part}`).textContent), seat);
  await openPanel(a, 'status');
  await a.click('#status-tab-own');
  await a.click('#own-new');
  await a.fill('#own-words', '画 <b>小屋</b>'); // finds its own emoji
  await a.press('#own-words', 'Enter');
  for (const page of [a, b]) {
    await statusIs(page, seat, '画 <b>小屋</b>');
    assert.deepEqual(await tag(page), ['🎨', '画 <b>小屋</b>']);
  }
  await a.reload();
  await statusIs(a, seat, '画 <b>小屋</b>');
  await pick(a, 'rest');
  await statusIs(b, seat, '休息');
  await pick(a, 'custom');
  await statusIs(b, seat, '画 <b>小屋</b>');
  await b.goto(server.url + '/?list');
  await until(b, 'in the room list', () => document.querySelector('#room-list .presence')?.textContent === '小明 在线 · 画 <b>小屋</b>');
});

test('the bubble shows the words for a moment, then its icon, and stays off the things on the walls', async () => {
  const a = await user();
  await a.goto(server.url + roomPath());
  await roomReady(a);
  const seat = await mySeat(a), bubble = `#seat${seat}-scene .bubble`;
  assert.equal(await a.isVisible(bubble), false, 'just being here needs none');
  await pick(a, 'rest');
  await a.waitForSelector(bubble + '-label:visible');
  assert.equal(await a.textContent(bubble + '-label'), '休息');
  await a.waitForSelector(bubble + '-label', { state: 'hidden' });
  assert.ok(await a.isVisible(bubble + '-emoji'));

  await openPanel(a, 'status');
  await a.click('#status-tab-own');
  await a.click('#own-new');
  await a.fill('#own-words', 'qwerty'); // no emoji fits, so it gets 💬 and keeps its words
  await a.press('#own-words', 'Enter');
  await statusIs(a, seat, 'qwerty');
  await a.waitForTimeout(5600);
  assert.ok(await a.isVisible(bubble + '-words'));
  assert.equal(await a.isVisible(bubble + '-emoji'), false);
  await closePanel(a);
  await a.waitForTimeout(700); // the room moves back down
  const covered = await a.evaluate(at => {
    const box = document.querySelector(at).getBoundingClientRect();
    return [...document.querySelectorAll('[data-object]:not([data-object=fire])')].map(el => [el.dataset.object, el.getBoundingClientRect()])
      .filter(([, el]) => el.width && box.left < el.right && box.right > el.left && box.top < el.bottom && box.bottom > el.top).map(([name]) => name);
  }, bubble);
  assert.deepEqual(covered, []);
});

test('own statuses are cleaned: 20 characters, one emoji, nothing else', () => {
  assert.deepEqual(cleanCustom({ words: ' a\nb ' + 'x'.repeat(40), emoji: 'hello 👩‍👩‍👧 🎨' }), { words: 'a b ' + 'x'.repeat(16), emoji: '👩‍👩‍👧' });
  assert.deepEqual(cleanCustom({ words: 'reading', emoji: 'no' }), { words: 'reading', emoji: '💬' });
  assert.deepEqual(cleanCustom({ emoji: '🎨' }), { words: '', emoji: '🎨' });
  for (const bad of [null, 'text', {}, { words: 5, emoji: [] }, { words: '  ' }]) assert.equal(cleanCustom(bad), null);
  assert.equal(cleanStatus('custom', null), 'here');
  assert.equal(cleanStatus('toString'), 'here');
});

test('an emoji alone is a status, picked or typed', async () => {
  assert.deepEqual(['🔥', ' 🔥 🐱', '🔥 hot'].map(words => fromWords(words, '💬')), [{ emoji: '🔥', words: '' }, { emoji: '🔥', words: '🐱' }, { emoji: '💬', words: '🔥 hot' }]);
  const path = roomPath(), a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  const seat = await mySeat(a);
  const use = async act => { await openPanel(a, 'status'); await a.click('#status-tab-own'); await a.click('#own-new'); await act(); await a.click('#own-form .primary'); };
  const shows = emoji => until(b, emoji + ' and nothing else', ([i, emoji]) => ['emoji', 'words', 'label'].map(part => document.querySelector(`#seat${i}-scene .bubble-${part}`).textContent).join('|') === emoji + '||', [seat, emoji]);
  await use(() => a.click('#own-motions [data-motion=guitar]'));
  await shows('🎸');
  await use(() => a.fill('#own-words', '🐸'));
  await shows('🐸');
  assert.equal(await a.locator('#own-row [data-own]').count(), 2);
});

test('your own words find their emoji and what you are seen doing', () => {
  for (const [words, emoji] of [['shower', '🛁'], ['洗澡', '🛁'], ['reading a book', '📚'], ['看書', '📚'], ['Coffee', '☕'], ['喝茶', '☕'], ['健身', '💪'], ['yoga', '🧘'], ['跑步', '🏃'], ['calling mum', '📱'], ['視訊', '📱'], ['散步', '🚶'], ['🔥', '🔥'], ['party', '💬'], ['', '💬']]) assert.equal(emojiFor(words), emoji, words);
  assert.deepEqual(['📚', '☕', '🧘', '🛁', '🔥'].map(ownDoes), ['read', 'drink', 'yoga', 'bath', 'here']);
  // Any words can go with any motion.
  assert.equal(motions.length, Object.keys(statuses).length - 2, 'all but sleeping and going out');
  for (const [kind, emoji] of motions) assert.equal(ownDoes(emoji), kind);
});

test('words of your own go with the motion you choose, whatever they say', async () => {
  const path = roomPath(), a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  const seat = await mySeat(a), pressed = () => a.evaluate(() => [...document.querySelectorAll('#own-motions [aria-pressed=true]')].map(one => one.dataset.motion).join());
  await openPanel(a, 'status');
  await a.click('#status-tab-own');
  await a.click('#own-new');
  assert.equal(await pressed(), 'here');
  await a.fill('#own-words', 'coffee');
  assert.equal(await pressed(), 'drink', 'the words choose one');
  await a.click('#own-motions [data-motion=phone]');
  await a.fill('#own-words', 'coffee with mum');
  assert.equal(await pressed(), 'phone', 'until you do');
  await a.locator('#stage').screenshot({ path: join(output, 'status-own-motion.png') });
  await a.click('#own-form .primary');
  await statusIs(b, seat, 'coffee with mum');
  assert.equal(poseOf('idle', await a.evaluate(() => { const { kind, custom } = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.endsWith(':status')))); return { kind, ...custom }; })).pose, 'phone');
});

test('statuses you wrote are all kept, and can be changed and removed', async () => {
  const page = await user(), names = () => page.evaluate(() => [...document.querySelectorAll('#own-row [data-own] .label')].map(el => el.textContent));
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await openPanel(page, 'status');
  await page.click('#status-tab-own');
  for (const words of ['看书', '洗澡']) {
    await page.click('#own-new');
    await page.fill('#own-words', words);
    await page.press('#own-words', 'Enter');
  }
  assert.ok(await page.isVisible('#status-panel'), 'the panel stays open');
  assert.deepEqual(await names(), ['洗澡', '看书']);
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'status');
  assert.deepEqual(await names(), ['洗澡', '看书']);
  await page.click('#own-row [data-own="1"]');
  assert.equal(await page.textContent('#now-label'), '看书');
  await page.click('#own-row [aria-pressed=true]');
  await page.fill('#own-words', '看小说');
  await page.click('#own-motions [data-motion=read]');
  await page.press('#own-words', 'Enter');
  assert.deepEqual(await names(), ['洗澡', '看小说']);
  await page.click('#own-row [aria-pressed=true]');
  await page.click('#own-remove');
  assert.deepEqual(await names(), ['洗澡']);
  assert.equal(await page.textContent('#now-label'), '在这里');
});

test('waves wait until the focus ends, and the sender is told', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await friendHere(b);
  const seat = await mySeat(a), friend = 1 - seat;
  await startFocus(a);
  await statusIs(b, seat, '专注中 · 晚点回');
  await b.click('.person.wavable .hit');
  await b.click('[data-kind=wave]');
  await until(b, 'told it waits', () => document.getElementById('notice').textContent === '朋友专注结束后才会看到');
  await until(a, 'the wave is kept', () => Object.keys(localStorage).some(key => key.endsWith(':held')));
  assert.equal(await a.getAttribute(`#seat${friend}-scene`, 'data-wave'), null);
  await a.reload(); // a new version may reload the page
  await friendHere(a);
  assert.equal(await a.getAttribute(`#seat${friend}-scene`, 'data-wave'), null);
  await a.click('#start');
  await until(a, 'shown afterwards', () => document.getElementById('notice').textContent === '专注时，朋友挥了 1 次手 👋');

  // Asked for them at once: no waiting.
  await startFocus(a);
  await openPanel(a, 'view');
  await a.click('[data-see=now]');
  await statusIs(b, seat, '专注中');
  await until(b, 'can wave again', () => !document.querySelector('[data-kind=wave]').disabled);
  await b.click('.person.wavable .hit');
  await b.click('[data-kind=wave]');
  await a.waitForSelector(`#seat${friend}-scene[data-wave]`, { state: 'attached' });
});

test('what you see is chosen per status and stays on this device', async () => {
  const page = await user();
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await pick(page, 'laptop');
  await openPanel(page, 'view');
  assert.ok(await page.isHidden('[data-see=now]'), 'waves only wait during a focus');
  await page.click('[data-see=time]');
  assert.ok(await page.isHidden('#wall'));
  await page.click('[data-see=room]');
  assert.ok(await page.isHidden('#scene') && await page.isVisible('#plain'));
  assert.equal(await page.textContent('#plain-mine'), '用电脑');
  await pick(page, 'rest');
  assert.ok(await page.isVisible('#scene') && await page.isHidden('#plain'));
  await page.reload();
  await roomReady(page);
  await pick(page, 'laptop');
  assert.ok(await page.isVisible('#plain'), 'remembered');
  await page.click('#show-room');
  assert.ok(await page.isVisible('#scene'));
});

test('what someone said before leaving stays with the one who is still here', async () => {
  const path = roomPath(), a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(b, '小红');
  const seat = await mySeat(b), scene = `#seat${seat}-scene`;
  await pick(b, 'sleep');
  await statusIs(a, seat, '去睡觉');
  await b.goto('about:blank');
  await until(a, 'the animal acts it out', i => document.getElementById('seat' + i + '-scene').dataset.said === 'sleep', seat);
  assert.equal(await a.textContent(`${scene} .bubble-emoji`), '🌙');
  assert.ok(await a.isVisible(`${scene} .bubble`));
  assert.match(await a.textContent(`#seat${seat}-sub`), /^小红 离线 · 说要去睡觉 · .*\d:\d\d/);

  await a.reload(); // the server remembers, not the page
  await until(a, 'still there', i => document.getElementById('seat' + i + '-scene').dataset.said === 'sleep', seat);

  await b.goto(server.url + path); // back, so no longer off to bed
  await friendHere(a);
  await statusIs(a, seat, '在这里');
  assert.equal(await a.getAttribute(scene, 'data-said'), null);
  await b.goto('about:blank');
  await until(a, 'nothing said', i => 'pet' in document.getElementById('seat' + i + '-scene').dataset, seat);
  assert.equal(await a.getAttribute(scene, 'data-said'), null);
  assert.equal(await a.textContent(`#seat${seat}-sub`), '小红 离线');

  await b.goto(server.url + path); // your own words are kept too, and the animal does nothing special
  await friendHere(a);
  await openPanel(b, 'status');
  await b.click('#status-tab-own');
  await b.click('#own-new');
  await b.fill('#own-words', '洗澡');
  await b.click('#own-form .primary');
  await statusIs(a, seat, '洗澡');
  await b.goto('about:blank');
  await until(a, 'own words', i => document.getElementById('seat' + i + '-scene').dataset.said === 'custom', seat);
  assert.equal(await a.textContent(`${scene} .bubble-words`), '洗澡');
  assert.match(await a.textContent(`#seat${seat}-sub`), /^小红 离线 · 说「洗澡」 · /);
});

test('you pick the animal that keeps you company, and it stays yours', async () => {
  const a = await user();
  await a.goto(server.url + roomPath());
  await roomReady(a);
  const other = 1 - await mySeat(a), named = text => until(a, text, ([i, text]) => document.getElementById('seat' + i + '-name').textContent === text, [other, text]);
  await named('小猫');
  await openPanel(a, 'look');
  await pickLook(a, 'pet', 'capybara');
  await closePanel(a);
  await named('水豚');
  await a.reload();
  await named('水豚');
});

test('you dress the animal from its card, each keeps its own things, and all can be taken back', async () => {
  const a = await user();
  await a.goto(server.url + roomPath());
  await roomReady(a);
  const other = 1 - await mySeat(a), on = part => a.$$eval(`#look-panel [data-${part}][aria-pressed=true]`, (buttons, part) => buttons.map(button => button.dataset[part]), part);
  const saved = () => a.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:look')).pet);
  await a.click(`#seat${other}-scene .hit`);
  await a.click('#pet-menu [data-open=look]');
  await a.waitForSelector('#look-panel [data-side=pet][aria-pressed=true]');
  assert.deepEqual(await on('pet'), ['cat']);
  await pickLook(a, 'coat', 'orange');
  await pickLook(a, 'load', 'pudding');
  for (const thing of ['beret', 'bow', 'crown']) await pickLook(a, 'wear', thing);
  assert.deepEqual(await on('wear'), ['crown', 'bow'], 'a new hat takes the place of the old one');
  await pickLook(a, 'pet', 'penguin');
  await a.click('[data-tab=wear]');
  assert.deepEqual(await on('wear'), ['none']);
  await a.click('#look-dice');
  assert.equal((await saved()).animal, 'penguin', 'by chance only the things change');
  assert.deepEqual((await saved()).styles.cat, { coat: 'orange', load: 'pudding', wear: ['crown', 'bow'] });
  await a.click('#look-undo');
  await a.click('#look-undo');
  await until(a, 'the cat is back', () => JSON.parse(localStorage.getItem('body-doubling:look')).pet.animal === 'cat');
  assert.deepEqual(await on('wear'), ['crown', 'bow']);
  await a.click('#look-panel [data-side=me]');
  assert.ok(await a.isHidden('#look-dice'));
  await pickLook(a, 'hair', 'long');
  assert.deepEqual((await saved()).styles.cat.coat, 'orange', 'your own changes leave the pet as it is');
});

test('the animal picked before it could be dressed stays', async () => {
  const a = await user();
  await a.addInitScript(() => localStorage.setItem('body-doubling:pet', 'capybara'));
  await a.goto(server.url + roomPath());
  const other = 1 - await mySeat(a);
  await until(a, 'the capybara', i => document.getElementById('seat' + i + '-name').textContent === '水豚', other);
});

test('the cards: yours leaves the status to the bubble, the friend\'s shows it, the animal can be petted', async () => {
  const path = roomPath(), a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  const mine = await mySeat(a), open = seat => a.click(`#seat${seat}-scene .hit`);
  // What shows, not what is only read out.
  const card = () => a.$$eval('.seat.open :is(strong, .status > span, .gone > span)', els => els.filter(el => el.offsetWidth > 1).map(el => el.dataset.emoji ?? el.textContent).filter(Boolean));
  const bubble = seat => a.$eval(`#seat${seat}-scene .bubble`, el => getComputedStyle(el).visibility);
  await pick(a, 'rest');
  await pick(b, 'eat');
  await statusIs(a, 1 - mine, '吃东西');
  await open(mine);
  assert.deepEqual(await card(), [], 'no name and no status');
  assert.equal(await bubble(mine), 'visible');
  assert.equal(await a.isVisible('.seat.open [data-open=status]'), false);
  await open(1 - mine);
  assert.ok((await card()).includes('吃东西'));
  assert.equal(await bubble(1 - mine), 'hidden', 'the card takes the place of the bubble');
  await b.close();
  await until(a, 'the animal', seat => document.querySelector(`#seat${seat}-scene`).dataset.pet, 1 - mine);
  await open(1 - mine);
  await a.click('#pat');
  assert.ok(await a.$eval(`#seat${1 - mine}-scene`, el => 'heart' in el.dataset));
  assert.ok(await a.isVisible('#pat'), 'the card stays open');
});

test('a sip shows on both screens for a moment, then the status is back', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  const seat = await mySeat(a), bubble = [`#seat${seat}-scene .bubble-emoji`];
  await pick(a, 'rest');
  await statusIs(b, seat, '休息');
  await a.click('.person:not(.wavable) .hit');
  await a.click('#drink');
  assert.ok(await a.isDisabled('#drink'));
  for (const page of [a, b]) await until(page, 'a sip', ([at]) => document.querySelector(at).textContent === '🥤', bubble);
  await statusIs(b, seat, '休息');
  for (const page of [a, b]) await until(page, 'the status again', ([at]) => document.querySelector(at).textContent === '🛋️', bubble);
  await until(a, 'another sip is possible', () => !document.getElementById('drink').disabled);
});

test('the clock shows only for a focus and its break, then the status comes back', async () => {
  const page = await user({ viewport: { width: 390, height: 844 } });
  const path = roomPath();
  await page.goto(server.url + path);
  await roomReady(page);
  assert.ok(await page.isHidden('#timer'), 'no clock before a focus');
  await pick(page, 'rest');
  await page.screenshot({ path: join(output, 'ui-status-phone.png'), fullPage: true });

  await startFocus(page);
  await page.waitForSelector('#timer:visible');
  assert.equal(await page.textContent('#now-label'), '写字', 'during a focus the button says what you do meanwhile');
  await toBreak(page);
  await until(page, 'break', () => document.getElementById('phase').textContent === '休息中');
  assert.ok(await page.isVisible('#timer') && await page.isVisible('#now'));

  // Two minutes after the break ended, an hour after the status was picked.
  await page.goto(server.url + '/?list');
  await page.evaluate(p => {
    const key = 'body-doubling:' + p;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), end: Date.now() - 7.5 * 60_000 }));
    localStorage.setItem('body-doubling:status', JSON.stringify({ kind: 'rest', since: Date.now() - 60 * 60_000 }));
  }, path);
  await page.goto(server.url + path);
  await page.waitForSelector('[data-status=rest][aria-pressed=true]', { state: 'attached' });
  assert.ok(await page.isHidden('#timer'));
  const times = await page.$$eval('.seat .left', els => els.filter(el => !el.hidden).map(el => el.textContent));
  assert.deepEqual(times, ['2 分钟'], 'focus and break time is not counted');
});

test('picking a status during a break ends the break', async () => {
  const page = await user();
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await startFocus(page);
  await toBreak(page);
  await until(page, 'break', () => document.getElementById('phase').textContent === '休息中');
  await pick(page, 'eat');
  await page.waitForSelector('[data-status=eat][aria-pressed=true]', { state: 'attached' });
  assert.ok(await page.isHidden('#timer'));
  assert.equal(await page.textContent('#start'), '开始专注');
});

test('no console errors', () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});
