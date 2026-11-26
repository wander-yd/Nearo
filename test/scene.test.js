// The drawing itself: every pose, both hairstyles and every shirt colour.
// Screenshots go to test-output/ for a person to look at; they are not compared.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launch, newUser, output, startServer } from './helpers.js';

const shirts = ['#8fb06a', '#b48aa8', '#7fa6c9', '#e0a066'];
const states = ['idle', 'focus', 'break', 'phone', 'wave'];
let server, browser, page;

before(async () => {
  server = await startServer();
  browser = await launch();
  page = await newUser(browser, { viewport: { width: 700, height: 640 }, deviceScaleFactor: 2 });
  // A bare page with only the scene, so the app does not reset the poses.
  await page.route(server.url + '/__scene', route => route.fulfill({
    contentType: 'text/html',
    body: `<link rel=stylesheet href=/style.css><style>*{animation:none!important;transition:none!important}</style>
      <div id=scene class=scene-wrap></div>
      <script type=module>import { sceneMarkup } from '/scene.js'; scene.innerHTML = sceneMarkup(); window.ready = true;</script>`,
  }));
  await page.goto(server.url + '/__scene');
  await page.waitForFunction(() => window.ready);
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

// Puts both seats in a state (wave = idle with the waving arm) with the given looks.
const show = (state, looks) => page.evaluate(([state, looks]) => {
  for (const i of [0, 1]) {
    const pose = state === 'wave' ? 'idle' : state;
    for (const el of [document.getElementById('seat' + i + '-scene'), document.getElementById('seat' + i + '-hands')]) {
      el.dataset.state = pose;
      el.dataset.hair = looks[i].hair;
      el.style.setProperty('--shirt', looks[i].shirt);
    }
    const scene = document.getElementById('seat' + i + '-scene');
    if (state === 'wave') scene.dataset.wave = ''; else delete scene.dataset.wave;
  }
}, [state, looks]);

for (const state of states) {
  test(`pose ${state} draws in both seats with both hairstyles`, async () => {
    for (const [name, looks] of [
      ['default', [{ hair: 'short', shirt: shirts[0] }, { hair: 'long', shirt: shirts[1] }]],
      ['swapped', [{ hair: 'long', shirt: shirts[2] }, { hair: 'short', shirt: shirts[3] }]],
    ]) {
      await show(state, looks);
      const seats = await page.evaluate(() => [0, 1].map(i => {
        const scene = document.getElementById('seat' + i + '-scene');
        const pose = scene.querySelector('.pose-' + (scene.dataset.state));
        const visible = sel => [...scene.querySelectorAll(sel)].filter(el => el.getBoundingClientRect().width > 0).length;
        return {
          poseHeight: pose.getBoundingClientRect().height,
          long: visible('.hair-long'),
          short: visible('.hair-short'),
          torso: getComputedStyle(pose.querySelector('path[style*="fill"]')).fill,
          wave: getComputedStyle(scene.querySelector('.wave-arm') ?? scene).display,
        };
      }));
      for (const [i, seat] of seats.entries()) {
        assert.ok(seat.poseHeight > 30, `${state}/${name}: seat ${i} pose is drawn (height ${seat.poseHeight})`);
        if (looks[i].hair === 'long') assert.ok(seat.long > 0 && seat.short === 0, `${state}/${name}: seat ${i} shows only long hair`);
        else assert.ok(seat.short > 0 && seat.long === 0, `${state}/${name}: seat ${i} shows only short hair`);
        const [r, g, b] = looks[i].shirt.slice(1).match(/../g).map(hex => parseInt(hex, 16));
        assert.equal(seat.torso, `rgb(${r}, ${g}, ${b})`, `${state}/${name}: seat ${i} shirt colour`);
      }
      await page.locator('svg').screenshot({ path: join(output, `scene-${state}-${name}.png`) });
    }
  });
}

test('every arm takes the shirt colour', async () => {
  await show('break', [{ hair: 'short', shirt: shirts[3] }, { hair: 'long', shirt: shirts[2] }]);
  const strokes = await page.evaluate(() => [...document.querySelectorAll('#seat0-scene .pose-break path[stroke-width="12"]')]
    .map(path => getComputedStyle(path).stroke));
  assert.ok(strokes.length >= 2, 'break pose has two arms');
  for (const stroke of strokes) assert.equal(stroke, 'rgb(224, 160, 102)');
});

for (const state of ['idle', 'focus', 'break']) {
  test(`the cat (${state}) replaces the person on either seat`, async () => {
    await show('idle', [{ hair: 'short', shirt: shirts[0] }, { hair: 'long', shirt: shirts[1] }]);
    for (const i of [0, 1]) {
      const seen = await page.evaluate(([i, state]) => {
        for (const j of [0, 1]) for (const el of [document.getElementById('seat' + j + '-scene'), document.getElementById('seat' + j + '-hands')]) {
          if (j === i) el.dataset.pet = state; else delete el.dataset.pet;
        }
        const scene = document.getElementById('seat' + i + '-scene');
        const height = sel => scene.querySelector(sel).getBoundingClientRect().height;
        return {
          cat: height('.pet-' + state),
          others: ['idle', 'focus', 'break'].filter(s => s !== state).map(s => height('.pet-' + s)),
          person: height('.pose-idle'),
          hands: document.getElementById('seat' + i + '-hands').getBoundingClientRect().height,
          otherSeatCat: document.querySelector('#seat' + (1 - i) + '-scene .pet').getBoundingClientRect().height,
        };
      }, [i, state]);
      assert.ok(seen.cat > 20, `seat ${i}: cat drawn (${seen.cat})`);
      assert.deepEqual(seen.others, [0, 0], `seat ${i}: only one cat pose`);
      assert.equal(seen.person, 0, `seat ${i}: person hidden`);
      assert.equal(seen.hands, 0, `seat ${i}: hands on the table hidden`);
      assert.equal(seen.otherSeatCat, 0, `seat ${i}: no cat on the other seat`);
    }
    await page.locator('svg').screenshot({ path: join(output, `scene-cat-${state}.png`) });
    await page.evaluate(() => document.querySelectorAll('[data-pet]').forEach(el => delete el.dataset.pet));
  });
}

test('drawing the scene logs no errors', () => {
  assert.deepEqual(page.errors, []);
});
