// Walking between places: plain numbers, so no browser is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWalker, giveWay, strollAt, visits, CLEAR } from '../public/room/walks.js';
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

// Two people who know of each other, as room.js has them. roam: what it does whenever it looks at them.
function pair(...poses) {
  const walkers = [0, 1].map(i => createWalker(i, t => { const at = walkers[1 - i].floor(t); return at && { at, clear: CLEAR }; }));
  const roam = t => walkers.forEach((walker, i) => { if (walker.roam(true, poses[1 - i] === 'walk' ? null : { at: walkers[1 - i].rest(), clear: CLEAR }, t)) giveWay(walker, walkers[1 - i], t); });
  walkers.forEach((walker, i) => walker.want(poses[i], 0, false));
  roam(0);
  return { walkers, poses, roam, apart: t => { const [a, b] = walkers.map(walker => walker.floor(t)); return Math.hypot(a[0] - b[0], a[1] - b[1]); } };
}

test('walking about goes on for ever, clear of the furniture and of the other one, whatever they do', () => {
  for (const seat of [0, 1]) for (const does of poses) {
    const { walkers, apart } = pair(...(seat ? [does, 'walk'] : ['walk', does])), name = `seat ${seat} past ${does}`, far = new Set();
    let last = null;
    for (let t = 0; t < 90_000; t += 40) {
      assert.ok(apart(t) > CLEAR - .07, `${name}: ${apart(t)}`);
      const [x, y] = walkers[seat].floor(t);
      if (last) assert.ok(Math.hypot(x - last[0], y - last[1]) < .2, name + ' jumps');
      last = [x, y];
      far.add(Math.round(x) + ',' + Math.round(y));
      for (const [thing, [x0, y0, x1, y1]] of Object.entries(furniture)) assert.ok(x < x0 - .3 || x > x1 + .3 || y < y0 - .3 || y > y1 + .3, `${name} walks into the ${thing}`);
    }
    assert.ok(far.size > 6, name + ' goes far');
  }
});

test('on the way to something else people go round each other, or wait', () => {
  let count = 0, close = 0;
  for (const other of poses) for (const from of poses) for (const to of poses) if (from !== to) for (const seat of [0, 1]) for (const t of [1000, 9000]) {
    const two = pair(...(seat ? [other, from] : [from, other])), before = two.apart(t);
    two.poses[seat] = to;
    two.walkers[seat].want(to, t, true);
    two.roam(t);
    let near = Infinity;
    for (let at = t; at < t + 25_000; at += 100) near = Math.min(near, two.apart(at));
    count++;
    if (near < Math.min(1.6, before - .05, two.apart(t + 25_000) - .05)) close++;
    assert.ok(near > .8, `other ${other}: ${from} to ${to}, seat ${seat}: ${near}`);
  }
  assert.ok(close < count / 100, close + ' of ' + count + ' come too close');
});

test('from anything to walking about and back is on foot, without a jump', () => {
  for (const seat of [0, 1]) for (const pose of poses) for (let from = 1000; from < 40_000; from += 3700) {
    const walker = createWalker(seat), name = `seat ${seat} ${pose} at ${from}`;
    walker.want(pose, 0, false);
    walker.roam(true, null, 0);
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
    walker.roam(true, { at: [7.65, 7.25], clear: CLEAR }, from + 30_000);
    jumps(from + 30_000, from + 60_000);
    walker.go('fireLeft', 0, 'warm', 3000, from + 60_000);
    jumps(from + 60_000, from + 90_000);
    walker.want(pose, from + 90_000, true);
    follow(walker, from + 90_000, name + ' and back');
    if (pose !== 'walk') assert.deepEqual(walker.now(from + 100_000).where.at, spots[spotFor(seat, { pose })].at);
  }
});

test('from anywhere they reach the door, and from the other door their spot', () => {
  for (const seat of [0, 1]) for (const from of poses) for (const [out, back] of [[['doorLeft', 'doorRight'][seat], ['yardLeft', 'yardRight'][seat]], [['yardLeft', 'yardRight'][seat], ['doorLeft', 'doorRight'][seat]]]) {
    const walker = createWalker(seat), name = `seat ${seat} ${from} to ${out}`;
    walker.want(from, 0, false);
    const way = walker.exit(out, 1, 1000, 250);
    assert.ok(way > 250 && way < 6500, name + ' ' + way);
    const { where } = walker.now(1000 + way + 100);
    assert.equal(where.turn, 1);
    const left = walker.enter(back, 0, 9000, 200);
    assert.ok(follow(walker, 9000, name + ' and in') < left + 100);
    assert.equal(walker.now(60_000).pose, from);
  }
  const nobody = createWalker(0);
  assert.equal(nobody.exit('doorLeft', 1, 0), 0);
  assert.equal(nobody.enter('yardLeft', 1, 0), 0);
});
