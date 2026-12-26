// Nobody and nothing they hold stands inside the furniture, whatever they do and wherever they sit. This works on the
// shapes themselves, not on pictures, so it also finds what is hidden from the usual side. Hair and clothes that go
// through each other are not looked at.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPage } from '../desktop/build-page.mjs';
import { launch, newUser } from './helpers.js';

let browser;
beforeEach(async () => { browser = await launch(); }); // one each: the 3D room gets five times slower in a browser that had others
afterEach(async () => { await browser?.close(); });

const LEAST = .16; // two of the room's pixels, about: a hand on the desk or a boot against the tub is less
const MOMENTS = [0, 7, 18, 33]; // of what they do, in quarters of a second
// What may go in further: someone's weight and long hair in a soft seat, a ladle in the soup, and arms, knees and a cushion in the
// thin top of the desk, which hides them. What stands on the desk may not.
const SOFT = .4;
const fine = (name, deep) => /^ladle in (pot|soup|detail)$/.test(name)
  || /^(arm|cuff|hand|leg|lock)-?1 in desktop$|^(cushion|pocket|detail) in desktop$/.test(name)
  || deep <= SOFT && (/^(body|blanket|hem|pillow) in ((sofa|chair)(back|seat)|blanket)/.test(name) || /^(blanket|hem|hairback) in (sofa|chair)/.test(name));

// The room as the desktop program has it, with a page that only loads the pieces (blank) or the whole of it.
async function open(address) {
  const { files } = buildPage(), page = await newUser(browser);
  files['/room/shapes.js'] += '\nexport const names = () => Object.fromEntries(Object.entries(ids).map(([name, number]) => [number, name]));\n';
  files['/inside.js'] = readFileSync(new URL('inside.js', import.meta.url), 'utf8');
  files['/blank.html'] = files['/index.html'].replace('<script type="module" src="/desk.js"></script>', '');
  await page.route('http://desk.test/**', route => {
    const name = new URL(route.request().url()).pathname, body = files[name];
    return route.fulfill(body === undefined ? { status: 404 } : { contentType: name.endsWith('.js') ? 'text/javascript' : 'text/html', body });
  });
  await page.goto('http://desk.test' + address);
  return page;
}
// found: { 'who, doing what': { 'part in thing': depth } }
function none(found) {
  const wrong = Object.entries(found).flatMap(([who, parts]) => Object.entries(parts).filter(([name, deep]) => !fine(name, deep)).map(([name, deep]) => `${who}: ${name}, ${deep} deep`));
  assert.deepEqual(wrong, []);
}

test('the check finds a laptop that stands in the desk', { timeout: 60_000 }, async () => {
  const page = await open('/blank.html?look=floor&saver=1&key=k&opacity=1&angle=1&scene={}');
  const found = await page.evaluate(async least => {
    const view = await import('/room/view.js'), { furniture, inside } = await import('/inside.js'), { scene } = await import('/room/shapes.js');
    if (!view.start()) throw new Error('no 3D: ' + view.report);
    const { seats } = await import('/room/places.js');
    view.seat(0, { look: seats[0].look, pose: 'laptop' });
    view.draw({ angle: 1, near: false, width: 232, height: 226 });
    furniture();
    scene.children.find(one => one.userData.person).children[0].position.y -= .2;
    return inside(least)[0];
  }, LEAST);
  assert.ok(Object.entries(found).some(([name, deep]) => name.startsWith('laptop in') && !fine(name, deep)), JSON.stringify(found));
});

test('in the cabin nobody sits or stands inside the furniture', { timeout: 240_000 }, async () => {
  const page = await open('/blank.html?look=floor&saver=1&key=k&opacity=1&angle=1&scene={}');
  none(await page.evaluate(async ([least, beats]) => {
    const view = await import('/room/view.js'), { furniture, inside } = await import('/inside.js');
    const { seats, spots, spotFor, tiles } = await import('/room/places.js'), { animals, loads, styleOf } = await import('/pets.js'), { tops, cleanLook } = await import('/looks.js');
    if (!view.start()) throw new Error('no 3D: ' + view.report);
    const found = {};
    const look = (name, i) => {
      view.draw({ angle: 1, near: false, width: 232, height: 226, shadows: false }); // puts them in their place
      for (const beat of beats) {
        view.breathe(beat);
        for (const [part, deep] of Object.entries(inside(least)[i])) (found[`${name}, seat ${i + 1}`] ??= {})[part] = Math.max(found[`${name}, seat ${i + 1}`][part] ?? 0, deep);
      }
    };
    let n = 0;
    for (const pose of new Set([...Object.values(tiles).map(tile => tile.pose), 'stretch'])) {
      view.showPot(pose === 'cook');
      furniture();
      for (const i of [0, 1]) for (let k = 0; k < 2; k++) {
        const top = tops[n++ % tops.length];
        view.seat(1 - i, null);
        view.seat(i, { look: k ? cleanLook({ ...seats[i].look, top }) : seats[i].look, pose, stands: spots[spotFor(i, { pose })].standing ?? false });
        look(pose + (k ? ' in ' + top : ''), i);
      }
    }
    view.showPot(false);
    furniture();
    for (const animal of animals) for (const plans of ['', 'sleep', 'out']) for (const asleep of plans === 'sleep' ? [true] : [false, true]) for (const i of [0, 1]) {
      const load = loads[animal][n++ % loads[animal].length];
      view.seat(1 - i, null);
      view.seat(i, { cat: animal, asleep, plans, style: { ...styleOf({ animal, styles: {} }), load } });
      look([animal, asleep ? 'asleep' : 'awake', plans && 'plans ' + plans, 'with ' + load].filter(Boolean).join(' '), i);
    }
    return found;
  }, [LEAST, MOMENTS]));
  assert.deepEqual(page.errors, []);
});

test('in "just the two of us" neither, also when the other one makes the sofa, the desk or a tub appear', { timeout: 240_000 }, async () => {
  const does = kind => ({ look: null, state: 'idle', kind }), scene = seats => JSON.stringify({ time: 'day', lampOn: false, decor: null, seats });
  const page = await open('/index.html?look=duo&saver=0&key=k&opacity=1&angle=1.57&scene=' + encodeURIComponent(scene([does('rest'), does('eat')])));
  await page.waitForFunction(() => window.told?.includes('ready'), null, { timeout: 60_000 });
  const kinds = await page.evaluate(async () => Object.keys((await import('/status.js')).statuses).filter(kind => kind !== 'custom'));
  const pet = { pet: true, mine: null, asleep: false, plans: '' }, scenes = [];
  // One keeps doing the same while the other one changes, so the furniture changes under them.
  for (const kind of kinds) for (const other of ['eat', 'laptop', 'bath']) scenes.push([kind, other, false], [kind, other, true]);
  const steps = [...scenes.map(([kind, other, turned]) => ({ name: `${kind} beside ${other}`, turned, seats: [does(kind), does(other)] })),
    ...kinds.map(kind => ({ name: `${kind} beside an animal`, turned: false, seats: [does(kind), pet] }))]
    .map(step => ({ ...step, text: scene(step.turned ? step.seats.toReversed() : step.seats) }));
  none(await page.evaluate(async ([steps, least, beats]) => {
    const view = await import('/room/view.js'), { furniture, inside } = await import('/inside.js'), found = {};
    for (const { name, turned, text } of steps) {
      await hear('scene ' + text);
      await new Promise(requestAnimationFrame);
      furniture();
      for (const beat of [0, 8]) view.breathe(beat); // the third of a second in which they move over from what they did before
      for (const beat of beats) {
        view.breathe(beat);
        inside(least).forEach((parts, i) => { for (const [part, deep] of Object.entries(parts)) { const at = found[`${name}${turned ? ', the other way round' : ''}, seat ${i + 1}`] ??= {}; at[part] = Math.max(at[part] ?? 0, deep); } });
      }
    }
    return found;
  }, [steps, LEAST, MOMENTS]));
  assert.deepEqual(page.errors, []);
});
