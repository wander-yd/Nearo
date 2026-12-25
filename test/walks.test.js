// Walking between places: plain numbers, so no browser is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWalker, strollAt, visits } from '../public/room/walks.js';
import { spots, spotFor } from '../public/room/places.js';

const poses = ['sit', 'focus', 'rest', 'eat', 'phone', 'laptop', 'cook', 'sleep', 'out', 'gym', 'yoga', 'walk'];
// What stands on the floor: [left, top, right, bottom].
const furniture = {
  chair: [.35, 4.8, 2.5, 7.35], table: [4.5, 3.55, 6.9, 5.15], sofa: [3.95, .2, 8.45, 2.3], fire: [0, .8, 1.8, 4.4],
  desk: [2.8, 8.6, 7.2, 9.9], stools: [3.45, 7.4, 6.55, 8.4], cabinet: [0, 7.5, 1.4, 9.95], shoes: [8.85, 3.45, 9.75, 5.95],
};
// Follows a walk and returns how long it takes. Fails if they jump or go through something.
function follow(walker, from, name) {
  let last = null, t = from;
  for (; walker.busy() && t < from + 60_000; t += 40) {
    const { where: { at: [x, , y], rise } } = walker.now(t);
    if (!walker.busy()) break;
    if (last) assert.ok(Math.hypot(x - last[0], y - last[1]) < .3, name + ' jumps at ' + [x, y]);
    last = [x, y];
    if (rise === undefined) for (const [thing, [x0, y0, x1, y1]] of Object.entries(furniture)) assert.ok(x < x0 - .3 || x > x1 + .3 || y < y0 - .3 || y > y1 + .3, `${name} walks into the ${thing} at ${x.toFixed(2)}, ${y.toFixed(2)}`);
  }
  return t - from;
}

test('every change of status is a clear walk of a few seconds', () => {
  for (const seat of [0, 1]) for (const a of poses) for (const b of poses) {
    const walker = createWalker(seat);
    walker.want(a, 0, false);
    walker.want(b, 1000, true);
    const name = `seat ${seat} ${a} to ${b}`;
    assert.equal(walker.busy(), spotFor(seat, { pose: a }) !== spotFor(seat, { pose: b }), name);
    assert.ok(follow(walker, 1000, name) < 6500, name + ' takes too long');
    const { pose, where } = walker.now(60_000);
    assert.equal(pose, b);
    assert.deepEqual(where.at, spots[spotFor(seat, { pose: b })].at);
  }
});

test('a visit goes there and back, and a new status interrupts it anywhere', () => {
  for (const seat of [0, 1]) for (const name of Object.keys(visits)) {
    const walker = createWalker(seat);
    walker.want('sit', 0, false);
    assert.ok(walker.visit(name, 0));
    assert.ok(!walker.visit(name, 10), 'one at a time');
    const seen = new Set();
    for (let t = 0; walker.busy(); t += 100) seen.add(walker.now(t).pose);
    assert.ok(seen.has(name) && seen.has('walk'), [...seen].join());
    for (let stop = 100; stop < 12_000; stop += 700) {
      walker.want('sit', 0, false); walker.settle();
      walker.visit(name, 0);
      const before = walker.now(stop).where.at;
      if (!walker.busy()) break;
      walker.want('focus', stop, true);
      const after = walker.now(stop + 1).where.at;
      assert.ok(Math.hypot(before[0] - after[0], before[2] - after[2]) < .1, 'no jump');
      follow(walker, stop, `interrupted ${name} at ${stop}`);
      assert.equal(walker.now(60_000).pose, 'focus');
    }
  }
});

test('from cooking to eating they carry a bowl', () => {
  const walker = createWalker(1);
  walker.want('cook', 0, false);
  walker.want('eat', 0, true);
  assert.equal(walker.now(700).pose, 'carry');
});

test('a sip passes, seated or standing', () => {
  const walker = createWalker(0);
  walker.want('focus', 0, false);
  walker.drink(1000);
  assert.equal(walker.now(2000).pose, 'drink');
  assert.equal(walker.now(6000).pose, 'focus');
  walker.want('cook', 7000, false);
  walker.drink(7000);
  assert.equal(walker.now(8000).pose, 'sip');
});

test('strolls are the same on both devices, about every five minutes, for both people', () => {
  const list = Array.from({ length: 200 }, (_, i) => strollAt('/r/abc', i * 300_000 + 7));
  assert.deepEqual(list[3], strollAt('/r/abc', 3 * 300_000 + 299_999));
  assert.notDeepEqual(list, Array.from({ length: 200 }, (_, i) => strollAt('/r/abd', i * 300_000)));
  for (const seat of [0, 1]) assert.ok(list.filter(stroll => stroll.seat === seat).length > 70);
  for (const visit of Object.keys(visits)) assert.ok(list.filter(stroll => stroll.visit === visit).length > 25, visit);
  list.forEach(({ start }, i) => assert.ok(start >= i * 300_000 && start < (i + 1) * 300_000 - 30_000));
});

test('a tap sends someone there from anywhere, and a second tap calls them back', () => {
  const taps = [['fireLeft', 'warm'], ['fireRight', 'warm'], ['bySofa', 'toast'], ['byChairSide', 'toast'], ['byPetSofa', 'pet'], ['byPetChair', 'pet']];
  for (const seat of [0, 1]) for (const from of poses) for (const [goal, pose] of taps) {
    const walker = createWalker(seat), name = `seat ${seat} ${from} to ${goal}`;
    walker.want(from, 0, false);
    const begins = walker.go(goal, 1, pose, 4000, 1000, { after: 3000 });
    assert.ok(begins >= 3000 && begins < 8500, name + ' ' + begins);
    assert.equal(walker.now(begins + 10).pose, pose, name);
    assert.ok(follow(walker, 1000, name) < 18_000, name);
    assert.equal(walker.now(60_000).pose, from);
    walker.go(goal, 1, pose, 4000, 60_000);
    const home = walker.back(61_500);
    assert.ok(home < 70_000, name);
    follow(walker, 61_500, name + ' and back');
    assert.equal(walker.now(home + 1).pose, from);
  }
});

test('walking about goes on for ever, clear of the furniture and of the other one', () => {
  const lasts = 120_000;
  for (const [a, b] of [['walk', 'walk'], ['walk', 'gym'], ['cook', 'walk'], ['yoga', 'walk'], ['out', 'walk'], ['walk', 'sit']]) {
    const walkers = [0, 1].map(createWalker), name = a + ' and ' + b, far = [0, 1].map(() => new Set());
    [a, b].forEach((pose, i) => {
      const other = [a, b][1 - i];
      walkers[i].want(pose, 0, false);
      walkers[i].roam(other !== 'walk' && /^(fit|out)/.test(spotFor(1 - i, { pose: other })) ? 'short' : 'round', 0);
    });
    let last = null;
    for (let t = 0; t < lasts; t += 40) {
      const at = walkers.map(walker => walker.now(t).where.at);
      assert.ok(Math.hypot(at[0][0] - at[1][0], at[0][2] - at[1][2]) > 1.1, `${name} meet at ${at.join(' ')}`);
      at.forEach(([x, , y], i) => {
        if (last) assert.ok(Math.hypot(x - last[i][0], y - last[i][2]) < .2, name + ' jumps');
        if ([a, b][i] !== 'walk') return;
        far[i].add(Math.round(x) + ',' + Math.round(y));
        for (const [thing, [x0, y0, x1, y1]] of Object.entries(furniture)) assert.ok(x < x0 - .3 || x > x1 + .3 || y < y0 - .3 || y > y1 + .3, `${name} walks into the ${thing}`);
      });
      last = at;
    }
    [a, b].forEach((pose, i) => pose === 'walk' && assert.ok(far[i].size > 9, name + ' goes far'));
  }
});

test('from anything to walking about and back is on foot, without a jump', () => {
  for (const seat of [0, 1]) for (const pose of poses) for (let from = 1000; from < 40_000; from += 3700) {
    const walker = createWalker(seat), name = `seat ${seat} ${pose} at ${from}`;
    walker.want(pose, 0, false);
    walker.roam('round', 0);
    const jumps = (start, end) => {
      let last = walker.now(start - 1).where.at;
      for (let t = start; t < end; t += 40) {
        const { at } = walker.now(t).where;
        assert.ok(Math.hypot(at[0] - last[0], at[2] - last[2]) < .3, name + ' jumps at ' + (t - start));
        last = at;
      }
    };
    walker.want('walk', from, true);
    jumps(from, from + 30_000);
    walker.roam('short', from + 30_000);
    jumps(from + 30_000, from + 60_000);
    walker.go('fireLeft', 0, 'warm', 3000, from + 60_000);
    jumps(from + 60_000, from + 90_000);
    walker.want(pose, from + 90_000, true);
    follow(walker, from + 90_000, name + ' and back');
    if (pose !== 'walk') assert.deepEqual(walker.now(from + 100_000).where.at, spots[spotFor(seat, { pose })].at);
  }
});
