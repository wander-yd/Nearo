// The room: live 3D where a device manages it, stored pictures where it does not.
// Screenshots go to test-output/ for a person to look at; they are not compared.
// npm test runs this file by itself after the others: drawing 3D without a graphics chip
// keeps every processor core busy, and next to other browsers it runs out of time.
// GitHub shares the tests out over several computers: SCENE_SHARE=2/4 runs every fourth one, from the second on.
import { after, afterEach, before, test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { spotFor } from '../public/room/places.js';
import { strollAt } from '../public/room/walks.js';
import { groupOf, closePanel, launch, newUser, openPanel, output, pickStatus, roomPath, sleep, startFocus, startServer, until } from './helpers.js';

const [share, shares] = (process.env.SCENE_SHARE || '1/1').split('/').map(Number);
assert.ok(share >= 1 && share <= shares, 'SCENE_SHARE is like 2/4');
let counted = 0;
const test = (...test) => { if (counted++ % shares === share - 1) nodeTest(...test); };

let server, plain, withGl;

before(async () => {
  server = await startServer();
  plain = await launch();
  withGl = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
});

after(async () => {
  await plain?.close();
  await withGl?.close();
  await server?.stop();
});

// A 3D page left open keeps drawing, and without a graphics chip that starves the tests after it.
afterEach(async () => {
  for (const browser of [plain, withGl]) for (const context of browser.contexts()) await context.close();
});

const drawn = page => page.evaluate(() => Number(document.getElementById('scene').dataset.drawn ?? 0));
// How many different colours the room shows: an empty canvas has one.
const colours = page => page.evaluate(() => {
  const canvas = document.querySelector('#scene canvas');
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return new Set(new Uint32Array(data.buffer)).size;
});
async function open(browser, kind, path = roomPath()) {
  const page = await newUser(browser, { viewport: { width: 420, height: 800 } });
  if (kind) await page.addInitScript(kind => { window.roomForce = kind; }, kind);
  await page.goto(server.url + path);
  await until(page, 'the room to be drawn', () => document.getElementById('scene').dataset.drawn, undefined, 60_000);
  return page;
}
const drag = async (page, dx) => {
  const box = await page.locator('#scene').boundingBox(), x = box.x + box.width / 2, y = box.y + 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 4 });
  await page.mouse.move(x + dx, y, { steps: 4 });
  await sleep(120); // held still before letting go, so it does not keep spinning
  await page.mouse.up();
};
// A room where nobody gets up by themselves within the next minute: strolls follow from the room's code and the time.
const calmRoom = () => {
  for (;;) {
    const path = roomPath(), now = Date.now();
    if ([now, now + 300_000].every(time => { const { start } = strollAt(path, time); return start < now - 40_000 || start > now + 60_000; })) return path;
  }
};
const look = page => page.evaluate(() => document.querySelector('#scene canvas').toDataURL());
// The clock on the wall moves every five minutes, which draws the room once: wait until that is not about to happen.
const awayFromClock = async () => {
  const left = 300_000 - Date.now() % 300_000;
  if (left < 3000) await sleep(left + 500);
};

// Each part draws on its own page and has its own time limit: a slow machine takes over a second per picture.
const parts = {
  'every status, and every way of moving': async add => {
    const { presets } = await import('/looks.js'), { visits } = await import('/room/walks.js');
    for (const [name, look] of Object.entries(presets)) for (const pose of ['sit', 'focus', 'rest', 'eat', 'cook', 'phone', 'laptop', 'sleep', 'out', 'gym', 'yoga']) add(name + ' ' + pose, { look, pose });
    for (const pose of ['walk', 'carry', 'drink', ...Object.keys(visits)]) add(pose, { look: presets.white, pose }, { at: [5, 0, 6.4], turn: .8, phase: .2 });
  },
  'every look': async add => {
    const { cleanLook, extras, hairColours, hairs, hoodEars, shirts, tops } = await import('/looks.js');
    // A hood hides all of a ponytail and a bun, so under it they are the same as a bob.
    for (const hair of hairs) for (const hood of ['pony', 'bun'].includes(hair) ? [false] : [false, true]) add([hair, hood].join(' '), { look: cleanLook({ hair, hood, shirt: 0 }), pose: 'sit' });
    for (const top of tops.slice(1)) add(top, { look: cleanLook({ hair: 'short', top, shirt: 0 }), pose: 'sit' });
    for (const extra of extras) add('with ' + extra, { look: cleanLook({ hair: 'short', shirt: 0, hood: hoodEars.includes(extra), extras: [extra] }), pose: 'sit' });
    hairColours.forEach((_, hairColour) => { if (hairColour !== 2) add('hair colour ' + hairColour, { look: cleanLook({ hair: 'short', shirt: 0, hairColour }), pose: 'sit' }); }); // 2 is the usual one, seen above
    for (let shirt = 1; shirt < shirts.length; shirt++) add('shirt ' + shirt, { look: cleanLook({ hair: 'short', shirt }), pose: 'sit' });
  },
  'the newer animals and every coat': async add => {
    const { animals, coats } = await import('/pets.js');
    for (const cat of animals.slice(2)) for (const [asleep, plans] of [[true, ''], [true, 'sleep'], [false, 'out']]) add([cat, asleep, plans].join(' '), { cat, asleep, plans });
    for (const cat of animals) for (const coat of coats[cat]) add([cat, coat].join(' '), { cat, asleep: false, plans: '', style: { coat, wear: [] } });
  },
  'what animals carry and wear': async add => {
    const { loads, wears } = await import('/pets.js');
    for (const cat of ['cat', 'rabbit']) {
      for (const load of loads[cat]) add([cat, load].join(' '), { cat, asleep: false, plans: '', style: { load, wear: [] } });
      for (const thing of wears) add([cat, thing].join(' '), { cat, asleep: false, plans: '', style: { load: 'none', wear: [thing] } });
    }
    add('a duck on a hat', { cat: 'capybara', asleep: true, plans: '', style: { load: 'duck', wear: ['straw', 'bow', 'scarf'] } });
  },
  'what animals do by themselves and when petted': async (add, view, shot, seen) => {
    const { petActs } = await import('/room/pets.js');
    for (const [cat, acts] of Object.entries(petActs)) for (const asleep of [false, true]) {
      view.seat(0, { cat, asleep, plans: '' });
      for (const act of ['', ...(asleep ? [] : new Set(acts)), 'happy']) {
        view.play(0, act);
        view.moveAll(1.5, 0, true); // from here on
        view.moveAll(act === 'ear' ? 1.55 : 2.5, 0, true);
        seen[[cat, asleep, act].join(' ')] = shot();
      }
    }
  },
  'faces, waves, hearts, animals, weather and every time of day': async (add, view, shot, seen) => {
    const { presets } = await import('/looks.js');
    for (const mood of ['happy', 'surprised', 'sleepy']) add(mood, { look: presets.black, pose: 'sit', mood });
    for (const gesture of ['wave', 'heart']) add(gesture, { look: presets.white, pose: 'sit', gesture });
    for (const cat of ['cat', 'capybara']) for (const [asleep, plans] of [[false, ''], [true, ''], [true, 'sleep'], [false, 'out']]) add([cat, asleep, plans].join(' '), { cat, asleep, plans });
    view.seat(0, null); view.seat(1, null);
    for (const radio of ['boombox', 'wooden']) { view.showRadio(radio); seen['radio ' + radio] = shot(); }
    view.showRadio('tapes');
    const { parts, usual, sets } = await import('/decor.js');
    for (const [part, choices] of Object.entries(parts)) for (const choice of choices.slice(1)) { view.showDecor({ ...usual, [part]: choice }); seen[part + ' ' + choice] = shot(); }
    for (const set of ['blue', 'newyear', 'valentine']) { view.showDecor(sets[set]); seen['everything ' + set] = shot(); }
    view.showDecor(usual);
    if (shot() !== seen.empty) seen['the usual decor again'] = seen.empty; // fails below: it should look as at first
    view.showOutdoor(1, false); seen['someone is out'] = shot(); view.showOutdoor(1, true);
    for (const [time, lampOn] of [['evening', true], ['day', false], ['day', true]]) { view.setLight(time, lampOn); seen[time + lampOn] = shot(); }
    for (const time of ['night', 'evening', 'day']) for (const weather of ['rain', 'snow']) for (const beat of [1, 2]) { // falling outside the window
      view.setLight(time, true); view.setWeather(weather); view.breathe(beat); seen[[time, weather, beat].join(' ')] = shot();
    }
  },
  'the yard': async (add, view, shot, seen) => {
    const { presets } = await import('/looks.js');
    const { objectCount } = await import('/room/shapes.js'), cabin = objectCount();
    await view.showYard(true); seen.yard = shot();
    if (objectCount() > cabin) throw new Error('the yard needs more numbers than the cabin');
    for (const weather of ['rain', 'snow']) {
      view.setWeather(weather); view.breathe(2); seen['only ' + weather] = shot();
      for (const pose of ['sit', 'focus', 'cook', 'out']) add('umbrella ' + weather + pose, { look: presets.black, pose }); // dry
      view.showUmbrella(0, false); view.showUmbrella(1, false); add('umbrella away ' + weather, { look: presets.black, pose: 'sit' }); view.showUmbrella(0, true); view.showUmbrella(1, true);
      add('an animal in ' + weather, { cat: 'cat' });
    }
    view.seat(0, null); view.seat(1, null); view.setWeather('clear');
    await view.showYard(false); view.breathe(1);
    if (shot() !== seen.empty) seen['the cabin again'] = seen.empty; // fails below: it should look as at first
  },
};
// Every hair with every height of fringe and face, in three parts because there are so many.
for (const third of [0, 1, 2]) parts[`every fringe and face, ${third + 1} of 3`] = `async add => {
  const { cleanLook, hairs, heights } = await import('/looks.js');
  for (const hair of hairs.filter((_, i) => i % 3 === ${third})) for (const fringe of heights) for (const face of heights) add([hair, fringe, face].join(' '), { look: cleanLook({ hair, fringe, face, shirt: 0 }), pose: 'sit' });
}`;
for (const [name, part] of Object.entries(parts)) test(name + ': each draws and looks different', { timeout: 120_000 }, async () => {
  const page = await newUser(withGl);
  await page.route('**/__room', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__room');
  const result = await page.evaluate(async part => {
    const view = await import('/room/view.js');
    if (!view.start()) return { report: view.report };
    const shot = () => {
      view.draw({ angle: Math.PI / 4, near: false, width: 244, height: 236 });
      return view.canvas.toDataURL();
    };
    const seen = {};
    const add = (name, who, where) => { for (const i of [0, 1]) { view.seat(i, who, where); view.seat(1 - i, null); view.breathe(1); seen[name + ' in seat ' + i] = shot(); } };
    view.setLight('night', true);
    view.seat(0, null); view.seat(1, null); view.breathe(1);
    seen.empty = shot();
    await (0, eval)('(' + part + ')')(add, view, shot, seen);
    return { report: view.report, same: Object.keys(seen).filter((name, i, all) => all.findIndex(other => seen[other] === seen[name]) !== i) };
  }, String(part));
  assert.match(result.report.at(-1), /^0:1{7}$/, 'the full 3D version works: ' + result.report);
  assert.deepEqual(result.same, [], 'each of these looks different from the ones before it');
  assert.deepEqual(page.errors, []);
});

test('drawing only what moved gives the same picture as drawing everything', { timeout: 120_000 }, async () => {
  const page = await newUser(withGl);
  await page.route('**/__room', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__room');
  const result = await page.evaluate(async () => {
    const view = await import('/room/view.js'), { presets } = await import('/looks.js'), wrong = [];
    if (!view.start(0, true)) return { report: view.report };
    const whole = { angle: Math.PI / 4, width: 232, height: 226, rough: true, shadows: false };
    let tested = 0, moved = 0;
    for (const [time, weather, yard, one, two] of [
      ['evening', 'clear', false, { look: presets.black, pose: 'sit' }, { look: presets.white, pose: 'rest' }],
      ['day', 'snow', false, { look: presets.white, pose: 'eat', mood: 'happy' }, { cat: 'cat', asleep: false, plans: '' }],
      ['night', 'rain', false, { look: presets.black, pose: 'cook', gesture: 'wave' }, { cat: 'capybara', asleep: true, plans: 'sleep' }],
      ['night', 'clear', true, { look: presets.black, pose: 'phone' }, { look: presets.white, pose: 'drink' }],
      ['day', 'rain', true, { look: presets.black, pose: 'sit' }, { cat: 'rabbit', asleep: false, plans: '' }],
    ]) {
      await view.showYard(yard);
      view.setLight(time, true); view.setWeather(weather); view.showPot(one.pose === 'cook');
      view.seat(0, one); view.seat(1, two); view.breathe(0);
      view.draw({ ...whole, shadows: true });
      let last = '';
      for (let beat = 1; beat < 13; beat++) {
        view.burn(beat);
        view.moveAll(100 + beat * .7, beat);
        view.draw({ ...whole, part: true });
        const part = view.canvas.toDataURL();
        if (part !== last) moved++;
        last = part;
        if (beat % 4) continue; // a few in a row, so a mistake left behind by one of them is seen as well
        view.draw(whole);
        tested++;
        if (view.canvas.toDataURL() !== part) wrong.push([time, weather, yard, beat].join(' '));
      }
    }
    return { wrong, tested, moved };
  });
  assert.deepEqual(result.wrong, [], 'the same pixels');
  assert.equal(result.tested, 15);
  assert.ok(result.moved > 40, 'something moves in nearly every picture: ' + result.moved);
  assert.deepEqual(page.errors, []);
});

test('seen straight on, the room has clean sides', { timeout: 60_000 }, async () => {
  const page = await newUser(withGl);
  await page.route('**/__sides', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__sides');
  const steps = await page.evaluate(async () => {
    const view = await import('/room/view.js'), w = 244, h = 236;
    if (!view.start()) return view.report;
    const canvas = document.createElement('canvas'), ink = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = w; canvas.height = h;
    return [0, 1, 2, 3].map(side => {
      view.draw({ angle: side * Math.PI / 2, near: false, width: w, height: h });
      ink.clearRect(0, 0, w, h);
      ink.drawImage(view.canvas, 0, 0);
      const { data } = ink.getImageData(0, 0, w, h), edges = [];
      for (let y = 60; y < 170; y++) { // the walls, below the beam and above the floor
        const row = Array.from({ length: w }, (_, x) => data[(y * w + x) * 4 + 3] > 0);
        edges.push([row.indexOf(true), row.lastIndexOf(true)]);
      }
      return edges.filter((edge, i) => i && String(edge) !== String(edges[i - 1])).length;
    });
  });
  for (const jumps of steps) assert.ok(jumps < 20, 'the outline jumps only at the leaves of the plant: ' + steps); // jagged walls jumped at every row
  assert.deepEqual(page.errors, []);
});

test('two people never share a spot', () => {
  const poses = ['sit', 'focus', 'rest', 'eat', 'cook', 'phone', 'laptop', 'sleep', 'out', 'gym', 'yoga', 'walk'];
  for (const a of poses) for (const b of poses) assert.notEqual(spotFor(0, { pose: a }), spotFor(1, { pose: b }), a + ' and ' + b);
});

test('the live room turns, comes closer, and rests in power saving', { timeout: 120_000 }, async () => {
  const page = await open(withGl, 'live');
  assert.equal(await page.getAttribute('#scene', 'data-kind'), 'live');
  assert.ok(await colours(page) > 30);
  await openPanel(page, 'graphics');
  await page.click('[data-fire=off]'); // people and the animal move, nothing burns
  await sleep(1500);
  await page.click('[data-preset=saving]');
  await closePanel(page);
  await sleep(1500);
  await awayFromClock();
  const before = await drawn(page), first = await look(page);
  await sleep(1500);
  assert.equal(await drawn(page), before, 'nothing changes, so nothing is drawn');
  await drag(page, 90);
  await sleep(1500);
  const turned = await look(page);
  assert.notEqual(turned, first, 'dragging turns the room');
  await page.click('#near');
  await sleep(1000);
  assert.notEqual(await look(page), turned, 'closer');
  await page.screenshot({ path: join(output, 'room-live-near.png') });
  await openPanel(page, 'turn');
  await page.click('[data-turn=four]');
  await page.reload();
  await until(page, 'settings kept', () => document.querySelector('[data-turn=four]').getAttribute('aria-pressed') === 'true'
    && document.getElementById('near').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-preset=saving]').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(page.errors, []);
});

test('dragging up and down looks from another height, and it is kept', { timeout: 120_000 }, async () => {
  const page = await open(withGl, 'live');
  await openPanel(page, 'graphics');
  await page.click('[data-preset=saving]');
  await closePanel(page);
  await sleep(1500);
  await awayFromClock();
  const pull = async (dx, dy) => {
    const box = await page.locator('#scene').boundingBox(), x = box.x + box.width / 2, y = box.y + 60;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await sleep(120);
    await page.mouse.up();
    await sleep(1500);
  };
  const lift = () => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:view')).lift);
  const usual = await look(page);
  await pull(8, 50);
  assert.equal(await lift(), 10, 'pulled down: from higher up, in steps of 5 degrees');
  assert.notEqual(await look(page), usual);
  await pull(0, 200);
  assert.equal(await lift(), 15, 'no higher than this');
  await pull(90, 10);
  assert.equal(await lift(), 15, 'turning does not change the height');
  await pull(-90, 0);
  await openPanel(page, 'turn');
  assert.equal(await page.getAttribute('[data-lift="15"]', 'aria-pressed'), 'true');
  await page.screenshot({ path: join(output, 'room-lift-panel.png') });
  await page.click('[data-lift="0"]');
  await closePanel(page);
  await sleep(1500);
  assert.equal(await lift(), 0, 'back at the usual height');
  await openPanel(page, 'turn');
  await page.click('[data-turn=four]');
  await closePanel(page);
  await pull(0, -60);
  assert.equal(await lift(), -15, 'in four directions a swipe goes to the next height');
  await page.reload();
  await until(page, 'the height kept', () => document.querySelector('[data-lift="-15"]').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(page.errors, []);
});

test('people walk to where a status belongs, and power saving puts them there at once', { timeout: 60_000 }, async () => {
  const page = await open(withGl, 'live', calmRoom());
  const spot = () => page.evaluate(() => (document.querySelector('.person:not([data-pet])')).style.transform);
  const start = await spot();
  await page.evaluate(() => {
    const person = document.querySelector('.person:not([data-pet])');
    window.seen = new Set();
    new MutationObserver(() => window.seen.add(person.style.transform)).observe(person, { attributes: true, attributeFilter: ['style'] });
  });
  await pickStatus(page, 'cook');
  await sleep(4500);
  const places = await page.evaluate(() => window.seen.size);
  assert.ok(places > 3, 'places on the way: ' + places); // few, because this runs without a graphics chip
  const there = await spot();
  assert.notEqual(there, start);
  await openPanel(page, 'graphics');
  await page.click('[data-preset=saving]');
  await closePanel(page);
  for (const [status, place] of [['here', start], ['cook', there]]) {
    await page.evaluate(() => window.seen.clear());
    await page.evaluate(([status, group]) => { document.querySelector(`#status-tabs [data-group=${group}]`).click(); document.querySelector(`#status-row [data-status=${status}]`).click(); }, [status, groupOf(status)]); // without the panel, which moves the whole room
    await until(page, status, place => document.querySelector('.person:not([data-pet])').style.transform === place, place);
    assert.equal(await page.evaluate(() => window.seen.size), 1, 'nowhere in between');
  }
  assert.deepEqual(page.errors, []);
});

test('a tap on the fire or the animal sends you there, and a mug goes to a friend who is not focusing', { timeout: 120_000 }, async () => {
  const path = roomPath(), a = await open(withGl, 'live', path);
  const place = seat => a.evaluate(seat => document.querySelector(`#seat${seat}-scene`).style.transform, seat);
  const moved = (label, seat, from) => until(a, label, ([seat, from]) => document.querySelector(`#seat${seat}-scene`).style.transform !== from, [seat, from], 15_000);
  const back = (label, seat, to) => until(a, label, ([seat, to]) => document.querySelector(`#seat${seat}-scene`).style.transform === to, [seat, to], 20_000);
  const mine = await a.evaluate(() => (document.querySelector('.person:not([data-pet])').id === 'seat0-scene' ? 0 : 1)), home = await place(mine);
  // Clicked by script: this is about who goes where, and the 3D room is slow without a graphics chip.
  const press = selector => a.evaluate(selector => document.querySelector(selector).click(), selector);
  await press('#hearth');
  await moved('on the way to the fire', mine, home);
  await press('#hearth');
  await back('called back', mine, home);
  await press(`#seat${1 - mine}-scene .hit`);
  await moved('on the way to the animal', mine, home);
  await until(a, 'the card makes room for the hand', () => !document.querySelector('.seat.open'), undefined, 15_000);
  await back('back from the animal', mine, home);

  const b = await newUser(plain); // draws pictures, so only one 3D room runs
  await b.goto(server.url + path);
  await until(a, 'the friend', () => document.querySelector('.seat.wavable'), undefined, 15_000);
  await press(`#seat${1 - mine}-scene .hit`);
  assert.equal(await a.isVisible('#react-menu [data-kind=toast]'), true);
  await press('#react-menu [data-kind=toast]');
  await moved('bringing a mug', mine, home);
  await back('back with the mug', mine, home);
  await press(`#seat${1 - mine}-scene .hit`);
  assert.equal(await a.isVisible('#react-menu [data-kind=toast]'), true);
  await startFocus(b);
  await until(a, 'no mug for someone who focuses, also on an open card', () => document.querySelector('.seat.open #react-menu [data-kind=toast]').hidden);
  assert.deepEqual(a.errors, []);
});

test('someone who is just here gets up by the shared clock, and nobody else does', { timeout: 60_000 }, async () => {
  const page = await newUser(withGl);
  await page.addInitScript(() => { window.roomForce = 'live'; });
  await page.route('**/__stroll', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="scene" style="width:400px;height:400px"><canvas></canvas><div id="seat0-scene"></div><div id="seat1-scene"></div></div>' }));
  for (const free of [false, true]) {
    await page.goto(server.url + '/__stroll');
    const moved = await page.evaluate(async free => {
      const { createRoom, seats } = await import('/room/room.js'), { strollAt } = await import('/room/walks.js');
      const { seat, start } = strollAt('/r/test', 0), wrap = document.getElementById('scene'), seen = [new Set(), new Set()];
      let ahead = -Date.now(); // the shared clock stands at 0 until the room is there
      const room = createRoom(wrap, { mode: 'step', near: false }, { name: '/r/test', clock: () => Date.now() + ahead });
      room.show({ time: 'night', lampOn: true, seats: seats.map(({ look }) => ({ look, pose: 'sit', free })) });
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      while (!wrap.dataset.drawn) await wait(100);
      ahead = start - 300 - Date.now();
      for (let i = 0; i < 20; i++) { await wait(150); [0, 1].forEach(j => seen[j].add(document.getElementById(`seat${j}-scene`).style.transform)); }
      return [seen[seat].size > 1, seen[1 - seat].size > 1];
    }, free);
    assert.deepEqual(moved, [free, false]);
  }
  assert.deepEqual(page.errors, []);
});

test('losing the graphics chip shows pictures, and getting it back returns to 3D', { timeout: 60_000 }, async () => {
  const page = await newUser(withGl, { viewport: { width: 420, height: 800 } });
  await page.addInitScript(() => {
    window.roomForce = 'live';
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const context = original.call(this, kind, ...rest);
      if (/webgl/.test(kind) && context) window.chip = context.getExtension('WEBGL_lose_context');
      return context;
    };
  });
  await page.goto(server.url + roomPath());
  const kind = name => until(page, name, name => document.getElementById('scene').dataset.kind === name, name, 40_000);
  await kind('live');
  await page.evaluate(() => window.chip.loseContext());
  await kind('pictures');
  await sleep(500);
  assert.ok(await colours(page) > 30);
  await page.evaluate(() => window.chip.restoreContext());
  await kind('live');
  await sleep(1000);
  assert.ok(await colours(page) > 30, 'the 3D room draws again');
});

test('without 3D the room shows stored pictures, which still turn', async () => {
  const page = await open(plain, 'pictures');
  assert.equal(await page.getAttribute('#scene', 'data-kind'), 'pictures');
  assert.ok(await colours(page) > 30);
  const corner = await page.evaluate(() => document.querySelector('#scene canvas').getContext('2d').getImageData(0, 0, 1, 1).data[3]);
  assert.equal(corner, 0, 'the sky outside is not part of the picture');
  const first = await look(page);
  await page.click('#turn-right');
  await sleep(900);
  assert.notEqual(await look(page), first);
  await awayFromClock();
  const before = await drawn(page);
  await sleep(1000);
  assert.equal(await drawn(page), before, 'pictures rest when nothing happens');
  await page.click('#turn-left'); // back to where the window is in view
  await sleep(900);
  const clear = await look(page);
  await page.evaluate(() => document.querySelector('[data-weather=snow]').click());
  await until(page, 'snow in the window', clear => document.querySelector('#scene canvas').toDataURL() !== clear, clear);
  await page.screenshot({ path: join(output, 'room-pictures.png') });
  assert.deepEqual(page.errors, []);
});

test('a device where 3D fails falls back to pictures by itself', async () => {
  const page = await newUser(plain);
  await page.addInitScript(() => {
    window.roomForce = 'auto';
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : original.call(this, kind, ...rest); };
  });
  await page.goto(server.url + roomPath());
  await until(page, 'pictures', () => document.getElementById('scene').dataset.kind === 'pictures' && document.getElementById('scene').dataset.drawn, undefined, 20_000);
  assert.ok(await colours(page) > 30);
  assert.equal(await page.locator('#notice.shown').count(), 0, 'not at once');
  await until(page, 'a word about the looks', () => document.querySelector('#notice.shown')?.textContent.startsWith('3D 没有打开，所以看到的不是你们的样子'), undefined, 20_000);
});

test('3D that fails while the page opens comes back by itself, with the small pictures of an open panel', { timeout: 90_000 }, async () => {
  const page = await newUser(withGl);
  await page.addInitScript(() => {
    window.roomForce = 'live';
    window.chipBusy = true;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) && window.chipBusy ? null : original.call(this, kind, ...rest); };
  });
  await page.goto(server.url + roomPath());
  await until(page, 'pictures', () => document.querySelector('#scene[data-kind=pictures]'), null, 20_000);
  await openPanel(page, 'look');
  await page.click('[data-tab=hair]');
  await until(page, 'only names', () => document.querySelector('#look-choices .bare'));
  await page.evaluate(() => { window.chipBusy = false; });
  await until(page, 'the 3D room', () => document.querySelector('#scene[data-kind=live]'), null, 60_000);
  await until(page, 'the small pictures', () => !document.querySelector('#look-choices .bare') && [...document.querySelectorAll('#look-choices .tiles .tile-picture')].every(picture => picture.firstChild), null, 30_000);
});

test('a slow start does not decide against 3D: it measures again, takes the lighter detail, and does it when asked', async () => {
  const page = await newUser(plain);
  await page.route('**/__start', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__start');
  const seen = await page.evaluate(async () => {
    window.roomForce = 'auto';
    const { start3d } = await import('/room/start3d.js'), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    // took: what each measured picture costs; the last one goes on for ever.
    const run = async (fine, light = [999], waits = [20, 20]) => {
      const used = [], reasons = [], view = { canvas: document.createElement('canvas'), measured: 0, start: () => true, measure(rough) { this.measured++; const list = rough ? light : fine; return list.length > 1 ? list.shift() : list[0]; } };
      const starter = start3d({ load: async () => view, prepare() {}, rough: () => false, limit: rough => (rough ? 80 : 250), use: (next, slower) => used.push(!next ? 'pictures' : slower ? 'light' : 'fine'), why: reason => reasons.push(reason), waits });
      await wait(1500);
      return { used, reasons, starter, view };
    };
    const [quick, cold, lighter, later, never, lost] = await Promise.all([run([90]), run([3000, 90]), run([400], [60]), run([400, 400, 400, 90]), run([3000], [2000], [20, 20, 20, 20]), run([90])]);
    const { measured } = never.view, before = [...never.used];
    never.starter.again();
    lost.view.canvas.dispatchEvent(new Event('webglcontextlost'));
    await wait(20);
    lost.view.canvas.dispatchEvent(new Event('webglcontextrestored'));
    await wait(50);
    return { quick: quick.used, cold: cold.used, lighter: lighter.used, later: later.used, never: before, measured, why: never.reasons[0], asked: never.used, lost: lost.used, reasons: lost.reasons };
  });
  assert.deepEqual(seen, {
    quick: ['fine'], cold: ['fine'], lighter: ['light'], later: ['pictures', 'fine'],
    never: ['pictures'], measured: 12, why: '3000 ms / 2000 ms', asked: ['pictures', 'fine'],
    lost: ['fine', 'pictures', 'fine'], reasons: ['', 'lost', ''],
  });
});

test('a device too slow for movement still shows everyone as they look, and moves once it can', async () => {
  const page = await newUser(plain);
  await page.route('**/__start', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__start');
  const seen = await page.evaluate(async () => {
    window.roomForce = 'auto';
    const { start3d } = await import('/room/start3d.js'), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const run = async (light, waits = [20, 20]) => {
      const used = [], reasons = [], view = { canvas: document.createElement('canvas'), start: () => true, measure: () => (light.length > 1 ? light.shift() : light[0]) };
      const starter = start3d({ load: async () => view, prepare() {}, rough: () => true, limit: () => 80, calm: 1000, use: (next, slower, calm) => used.push(!next ? 'pictures' : calm ? 'calm' : 'moving'), why: reason => reasons.push(reason), waits });
      await wait(1000);
      return { used, reasons, starter, view };
    };
    const [slow, later, never, asked, lost] = await Promise.all([run([600]), run([600, 600, 600, 50]), run([1500]), run([600]), run([600])]);
    asked.starter.again();
    lost.view.canvas.dispatchEvent(new Event('webglcontextlost'));
    await wait(50);
    return { slow: slow.used, why: slow.reasons[0], later: later.used, laterWhy: later.reasons.at(-1), never: never.used, asked: asked.used, lost: lost.used };
  });
  assert.deepEqual(seen, { slow: ['calm'], why: '600 ms', later: ['calm', 'moving'], laterWhy: '', never: ['pictures'], asked: ['calm', 'moving'], lost: ['calm', 'pictures'] });
});

test('on a slow device your own clothes and animal are in the room, at rest, and a button asks for movement', { timeout: 90_000 }, async () => {
  const page = await newUser(withGl, { viewport: { width: 420, height: 800 } });
  await page.route('**/room/view.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('export function measure(rough = false) {', '$& if (window.slowChip) return 600;') });
  });
  await page.addInitScript(() => {
    window.roomForce = 'auto';
    window.slowChip = true;
    localStorage.setItem('body-doubling:look', JSON.stringify({ hair: 'buzz', hairColour: 1, top: 'hoodie', shirt: 10, hood: true, extras: ['ears'], pet: { animal: 'penguin', styles: {} } }));
  });
  await page.goto(server.url + roomPath());
  await until(page, 'the real room', () => document.querySelector('#scene[data-kind=live][data-calm]')?.dataset.drawn, null, 40_000);
  await sleep(500);
  const hood = await page.evaluate(() => { // how much of the left half is as yellow as the hood
    const canvas = document.querySelector('#scene canvas'), { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width / 2, canvas.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 1] > 100 && data[i + 1] < data[i] && data[i + 2] < 70) n++;
    return n / data.length * 4;
  });
  await page.screenshot({ path: join(output, 'room-calm.png') });
  assert.ok(hood > .005, 'the yellow hood is there: ' + hood);
  await awayFromClock();
  const before = await drawn(page);
  await sleep(1500);
  assert.equal(await drawn(page), before, 'nothing is drawn while nothing changes');
  await page.click('#turn-right');
  await until(page, 'the room turns', before => Number(document.getElementById('scene').dataset.drawn) > before, before);
  await openPanel(page, 'view');
  await page.click('[data-open=decor]');
  await until(page, 'the reason', () => /^3D 太慢，先不动 \(600 ms/.test(document.getElementById('decor-note').textContent));
  await page.click('#decor-3d');
  await until(page, 'movement', () => document.querySelector('#scene[data-kind=live]:not([data-calm])'), null, 40_000);
  await until(page, 'nothing left to say', () => document.getElementById('decor-3d').hidden);
  assert.deepEqual(page.errors, []);
});

test('the decor panel says that 3D is off and why, and a button brings it back', { timeout: 60_000 }, async () => {
  const page = await newUser(withGl, { viewport: { width: 420, height: 800 } });
  await page.addInitScript(() => {
    window.roomForce = 'auto';
    window.chipBusy = true;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) && window.chipBusy ? null : original.call(this, kind, ...rest); };
  });
  await page.goto(server.url + roomPath());
  await until(page, 'pictures', () => document.querySelector('#scene[data-kind=pictures]'), null, 20_000);
  await openPanel(page, 'view');
  await page.click('[data-open=decor]');
  assert.match(await page.textContent('#decor-note'), /^3D 没有打开 \(.*WebGL/);
  await page.screenshot({ path: join(output, 'decor-3d-off.png') });
  await page.evaluate(() => { window.chipBusy = false; });
  await page.click('#decor-3d');
  await until(page, 'the 3D room', () => document.querySelector('#scene[data-kind=live]'), null, 40_000);
  await until(page, 'nothing left to say', () => document.getElementById('decor-note').hidden && document.getElementById('decor-3d').hidden);
});

test('the look panel shows you and your pet wearing each choice', { timeout: 120_000 }, async () => {
  const page = await newUser(withGl);
  await page.addInitScript(() => { window.roomForce = 'live'; });
  await page.goto(server.url + roomPath());
  await until(page, 'the 3D room', () => document.querySelector('[data-kind=live]'), null, 60_000);
  await openPanel(page, 'look');
  for (const tab of ['outfits', 'hair', 'face', 'clothes', 'hood', 'extras', 'animal', 'coat', 'load', 'wear']) {
    if (tab === 'animal') await page.click('#look-panel [data-side=pet]');
    await page.click(`[data-tab=${tab}]`);
    await until(page, tab + ' pictures', () => [...document.querySelectorAll('#look-choices .tiles button:not(.tile-new) .tile-picture')].every(picture => picture.firstChild), null, 30_000);
    const pictures = await page.evaluate(() => [...document.querySelectorAll('#look-choices .tile-picture canvas')].map(canvas => canvas.toDataURL()));
    // On the face tab the chosen fringe and the chosen eyes are the same picture: you as you are.
    assert.equal(new Set(pictures).size, pictures.length - (tab === 'face' ? 1 : 0), tab + ': each looks different');
  }
  assert.deepEqual(page.errors, []);
});

test('the café seats four, whatever they wear, in the same picture code', { timeout: 120_000 }, async () => {
  const page = await newUser(withGl);
  await page.route('**/__cafe', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__cafe');
  const seen = await page.evaluate(async () => {
    const view = await import('/cafe/room/view.js'), { presets } = await import('/looks.js');
    if (!view.start()) throw new Error('no 3D here: ' + view.report);
    const shoot = () => {
      view.moveAll(1);
      view.draw({ angle: Math.PI / 4, width: 244, height: 236 });
      const copy = Object.assign(document.createElement('canvas'), { width: view.canvas.width, height: view.canvas.height });
      copy.getContext('2d').drawImage(view.canvas, 0, 0);
      return copy.toDataURL();
    };
    view.setLight('evening', true);
    const pictures = [shoot()];
    for (const i of [0, 1, 2, 3]) { // Wander has the most parts, and every part needs a number of its own
      view.seat(i, { look: presets.wander, pose: ['eat', 'laptop', 'phone', 'focus'][i], gesture: 'wave' });
      pictures.push(shoot());
    }
    const [black, white] = [presets.black, presets.white];
    [black, white, presets.wander, { ...black, hood: false }].forEach((look, i) => view.seat(i, { look, pose: ['focus', 'laptop', 'eat', 'sit'][i] }));
    pictures.push(shoot());
    return pictures;
  });
  assert.equal(new Set(seen).size, seen.length, 'each person who sits down changes the picture');
  await writeFile(join(output, 'cafe.png'), Buffer.from(seen.at(-1).split(',')[1], 'base64'));
  assert.deepEqual(page.errors, []);
});

test('the yard: out by the door together, and already there after a reload', { timeout: 120_000 }, async () => {
  const page = await open(withGl, 'live');
  const cabin = await page.evaluate(async () => (await import('/room/shapes.js')).objectCount());
  const things = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#scene [data-object]')].map(thing => [thing.dataset.object, !thing.hidden])));
  const outside = label => until(page, label, () => document.querySelector('#scene [data-object=clock]').hidden, undefined, 40_000);
  assert.equal((await things()).clock, true);
  await openPanel(page, 'view');
  await page.click('#yard-go');
  await outside('the yard');
  const seen = await things();
  assert.equal(seen.fire, true);
  assert.equal(seen.album, false);
  assert.ok(await colours(page) > 40);
  assert.ok(await page.evaluate(async () => (await import('/room/shapes.js')).objectCount()) < cabin + 25, 'the yard uses the numbers of the cabin again');
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => new MutationObserver(() => { window.dimmed ||= document.getElementById('scene').classList.contains('dark'); }).observe(document.getElementById('scene'), { attributes: true })));
  await page.reload();
  await outside('the yard again');
  assert.ok(!await page.evaluate(() => window.dimmed), 'nobody walks out again');
  await openPanel(page, 'view');
  await page.click('#yard-go');
  await until(page, 'the cabin', () => !document.querySelector('#scene [data-object=clock]').hidden, undefined, 40_000);
  assert.deepEqual(page.errors, []);
});

test('both in nearly everything they can wear, doing every thing: the room still has numbers for it', { timeout: 120_000 }, async () => {
  const page = await newUser(withGl);
  await page.route('**/__room', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__room');
  const kinds = await page.evaluate(async () => {
    const view = await import('/room/view.js'), { cleanLook, extras } = await import('/looks.js');
    view.start();
    for (const hair of ['braids', 'long']) for (const top of ['jacket', 'hoodie']) for (const pose of ['sit', 'focus', 'rest', 'eat', 'phone', 'laptop', 'cook', 'sleep', 'out']) {
      for (const seat of [0, 1]) view.seat(seat, { look: cleanLook({ hair, top, shirt: 6, hood: false, extras }), pose });
    }
    view.breathe(1);
    view.draw({ angle: Math.PI / 4, near: false, width: 244, height: 236 });
    return view.report.at(-1);
  });
  assert.match(kinds, /^0:1{7}$/);
  assert.deepEqual(page.errors, []);
});
