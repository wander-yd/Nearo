// Getting from one place to another on foot. Plain numbers with no 3D library.
// A person is either settled on a spot or working through a list of steps.
import { spots, spotFor } from './places.js';

const SPEED = 2.8; // units a second: the longest way takes about four seconds
const STRIDE = 2.1; // how far two steps go
const RISE = 800; // milliseconds to get up or sit down
const TURNING = .7; // how far before and after a corner they already turn
export const DRINK = 4000;
export const TOAST = 5400, PET = 4600; // milliseconds for clinking mugs and for petting the animal
const onTheWay = carry => (carry === true ? 'carry' : carry || 'walk'); // carry: true for the bowl, 'bring' for a mug

// Points on the floor and the free ways between them. Nothing stands on these lines.
const points = {
  fireLeft: [2.8, 1.2], fireRight: [2.7, 3.95], table: [3.75, 4.6], shelf: [2.35, 7.95], // places to stand
  bySofa: [5.6, 3.1], byPetSofa: [6.3, 3.2], byChairSide: [3.3, 4.7], byPetChair: [3.3, 5.2], // next to whoever sits there
  hearth: [3.6, 2.9], middle: [3.6, 5.6], corner: [3.3, 6.65], byChair: [3.1, 6.1], passage: [3, 7.7],
  sofaLeft: [5.15, 2.9], sofaRight: [7.25, 2.9], side: [7.6, 4.4], sideFront: [7.4, 6.2],
  deskLeft: [3.95, 6.75], deskRight: [6.05, 6.75], outLeft: [7.6, 5.6], outRight: [7.6, 7.6], fitLeft: [7.65, 7.25], fitRight: [8.3, 4.35],
};
const ways = `fireLeft-hearth fireRight-hearth fireRight-middle hearth-table table-middle hearth-middle hearth-sofaLeft sofaLeft-sofaRight
  sofaRight-side side-outLeft outLeft-sideFront sideFront-outRight sideFront-fitLeft side-fitRight sideFront-deskRight deskRight-deskLeft deskLeft-corner corner-middle corner-byChair byChair-middle
  byChair-passage passage-shelf sofaLeft-bySofa bySofa-sofaRight sofaLeft-byPetSofa byPetSofa-sofaRight middle-byChairSide middle-byPetChair`.split(/\s+/).map(way => way.split('-'));
const front = { chair: 'byChair' }; // the point in front of a seat; the others have the seat's own name

// Short visits for people who are just here. at: a point, turn: which way they face there.
export const visits = {
  warm: { at: 'fireLeft', turn: -.3, ms: 6000 },
  sip: { at: 'table', turn: Math.PI / 2, ms: DRINK },
  read: { at: 'shelf', turn: -.35, ms: 9000 },
  tune: { at: 'shelf', turn: -1.06, ms: 5000 },
};

// Walking about: round the room, or there and back while the other one needs the floor by the door.
// Stops: [point, which way they look there].
const tours = {
  round: [['hearth', .1], ['sofaRight', .3], ['sideFront', .6], ['deskLeft', 1.2]],
  short: [['hearth', .1], ['sofaRight', .3], ['hearth', .9], ['deskRight', 1.2]],
};
const AMBLE = 1.5, PAUSE = 6000; // slower than going somewhere, and how long they stop

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// The shortest list of points from any of `starts` to `goal`, beginning at the position `from`.
function route(from, starts, goal) {
  const best = Object.fromEntries(starts.map(name => [name, { length: gap(from, points[name]), line: [from, points[name]] }]));
  const open = new Set(starts);
  while (open.size) {
    const name = [...open].reduce((a, b) => (best[a].length <= best[b].length ? a : b)), { length, line } = best[name];
    open.delete(name);
    if (name === goal) return { length, line };
    for (const way of ways) if (way.includes(name)) {
      const next = way[way[0] === name ? 1 : 0], total = length + gap(points[name], points[next]);
      if (total < (best[next]?.length ?? Infinity) - 1e-9) { best[next] = { length: total, line: [...line, points[next]] }; open.add(next); }
    }
  }
  throw new Error('no way to ' + goal);
}
function along(line, length) {
  for (let i = 1; i < line.length; i++) {
    const part = gap(line[i - 1], line[i]);
    if (length <= part && part) { const k = length / part; return line[i - 1].map((v, axis) => v + (line[i][axis] - v) * k); }
    length -= part;
  }
  return line.at(-1);
}
// The points at both ends of the way this position is on.
function nearby(at) {
  const off = ([a, b]) => gap(at, points[a]) + gap(at, points[b]) - gap(points[a], points[b]);
  return ways.reduce((a, b) => (off(a) <= off(b) ? a : b));
}

const standing = spot => Boolean(spots[spot].standing);
// Where a seated person's middle is, and where they stand in front of the seat.
const onSeat = spot => { const { at, turn, forward } = spots[spot]; return [at[0] + Math.sin(turn) * forward, at[2] + Math.cos(turn) * forward]; };
const doorOf = spot => (standing(spot) ? spot : front[spot] ?? spot);

const soften = k => k * k * (3 - 2 * k);
// Between two directions, the short way round.
function between(a, b, k) {
  const off = b - a;
  return a + (off - Math.round(off / (2 * Math.PI)) * 2 * Math.PI) * k;
}

// Off a seat to the point in front of it (door), or back onto it, facing away from the seat's back.
// from: how far up they are already, 0 sitting to 1 standing.
function rises(spot, up, carry, from = up ? 0 : 1) {
  const door = points[doorOf(spot)], seat = onSeat(spot), { turn, top } = spots[spot], to = up ? 1 : 0;
  return { ms: RISE * Math.abs(to - from), seat: spot, pose: onTheWay(carry), walks: true, where: k => {
    const rise = from + (to - from) * k, out = soften(Math.min(1, Math.max(0, (rise - .3) / .7))); // first bow, then leave the seat
    return { at: [seat[0] + (door[0] - seat[0]) * out, (top - .8) * (1 - out), seat[1] + (door[1] - seat[1]) * out], turn, phase: 0, rise };
  } };
}
// first and last: which way they face before and after it.
function walk({ length, line }, carry, first, last, speed = SPEED) {
  const near = Math.min(TURNING, length / 2);
  return { ms: length < .01 ? 0 : length / speed * 1000 + 200, pose: onTheWay(carry), walks: true, where: k => {
    const gone = length * (k * .7 + soften(k) * .3), at = along(line, gone); // a gentle start and stop
    const back = along(line, Math.max(0, gone - near)), ahead = along(line, Math.min(length, gone + near));
    let turn = Math.atan2(ahead[0] - back[0], ahead[1] - back[1]);
    if (gone < near && first !== undefined) turn = between(first, turn, soften(gone / near));
    if (length - gone < near && last !== undefined) turn = between(last, turn, soften((length - gone) / near));
    return { at: [at[0], 0, at[1]], turn, phase: gone / STRIDE % 1 };
  } };
}

// Each tour as steps that go on for ever: stands at a stop, then walks to the next one.
const loops = Object.fromEntries(Object.entries(tours).map(([name, stops]) => {
  const list = stops.flatMap(([stop, turn], i) => {
    const [next, faces] = stops[(i + 1) % stops.length], [x, y] = points[stop];
    return [{ stop, turn, ms: PAUSE, pose: 'stand', where: () => ({ at: [x, 0, y], turn }) }, walk(route(points[stop], [stop], next), false, turn, faces, AMBLE)];
  });
  return [name, { list, ms: list.reduce((sum, step) => sum + step.ms, 0) }];
}));
// Where the tour is at this time, the same on both devices; the second person is half a tour behind.
function onTour(name, index, t) {
  const { list, ms } = loops[name];
  let left = (t + index * ms / 2) % ms;
  for (const step of list) { if (left < step.ms) return { step, left }; left -= step.ms; }
  return { step: list[0], left: 0 };
}

// One person's moves. Times are Date.now(), which every window shares.
export function createWalker(index) {
  let spot = null, pose = null, tour = '', steps = [], began = 0, drank = -Infinity, toasts = -Infinity;
  const lasts = list => list.reduce((sum, step) => sum + step.ms, 0);
  const about = () => Boolean(tour && pose === 'walk'); // else they stand on their spot
  function settled(t) {
    if (!about()) return { pose, where: { ...spots[spot] }, walks: false };
    const { step, left } = onTour(tour, index, t);
    return { pose: step.pose, where: { ...step.where(left / step.ms), standing: true }, walks: Boolean(step.walks), about: true };
  }
  // Steps from a point to where they belong: their spot, or the first stop of the tour they can reach in time, to go on from there.
  function home(t, way, carry) { // way: gives the steps to a point, facing some way
    if (!about()) return [...way(doorOf(spot), spots[spot].turn), ...arrive(spot, carry)];
    for (let at = t; ; ) {
      const { step, left } = onTour(tour, index, at), end = at - left + step.ms;
      if (step.stop) {
        const list = way(step.stop, step.turn).filter(step => step.ms > 1), there = t + lasts(list);
        if (there < end) return [...list, { ms: end - there, pose: 'stand', where: step.where }];
      }
      at = end + 1;
    }
  }
  function now(t) {
    let left = t - began;
    for (const step of steps) {
      if (left < step.ms) return { seat: step.seat, pose: step.pose, where: { ...step.where(left / step.ms), standing: true }, walks: step.walks };
      left -= step.ms;
    }
    steps = [];
    return settled(t);
  }
  // Where they are now, as a way out: gives the steps from there to a point on the floor. last: which way they face there.
  function leaving(t, carry) {
    const busy = steps.length || about() ? now(t) : null, was = spot, up = !busy && !standing(was) ? [rises(was, true, carry)] : [];
    if (busy?.seat) {
      const door = doorOf(busy.seat);
      return (goal, last) => [rises(busy.seat, true, carry, busy.where.rise), walk(route(points[door], [door], goal), carry, busy.where.turn, last)];
    }
    if (busy && (steps.length || busy.about)) { const [x, , y] = busy.where.at; return (goal, last) => [walk(route([x, y], nearby([x, y]), goal), carry, busy.where.turn, last)]; }
    const door = doorOf(was);
    return (goal, last) => [...up, walk(route(points[door], [door], goal), carry, spots[was].turn, last)];
  }
  const arrive = (to, carry) => (standing(to) ? [] : [rises(to, false, carry)]);
  const start = (t, list) => { steps = list.filter(step => step.ms > 1); began = t; };

  return {
    // The pose they should end up in. animate: go there on foot instead of being there at once.
    want(next, t, animate) {
      const to = spotFor(index, { pose: next });
      if (next === pose && to === spot) return;
      // on foot too when called back from a visit, and to or from walking about
      const carry = pose === 'cook' && next === 'eat', goes = animate && spot && (to !== spot || steps.length || tour && [pose, next].includes('walk'));
      const way = goes && leaving(t, carry);
      spot = to; pose = next;
      if (goes) start(t, home(t, way, carry)); else steps = [];
    },
    // Which tour someone who walks about is on: 'round' or 'short', or '' to stand still.
    roam(name, t) {
      if (name === tour) return;
      const way = tour && name && pose === 'walk' && leaving(t);
      tour = name;
      if (way) start(t, home(t, way));
    },
    // A short visit and back. late: how long ago it should have begun.
    visit(name, t, late = 0) {
      if (steps.length || !spot || standing(spot) || t < toasts + TOAST) return false;
      const { at, turn, ms } = visits[name], [x, y] = points[at], there = { at: [x, 0, y], turn };
      const home = doorOf(spot);
      start(t - late, [...leaving(t)(at, turn), { ms, pose: name, where: k => ({ ...there, phase: name === 'sip' ? k : undefined }) }, walk(route(points[at], [at], home), false, turn, spots[spot].turn), ...arrive(spot)]);
      return true;
    },
    // Someone tapped something: goes to a point from wherever they are, does it, and goes back. after: does not begin before then.
    // Gives back when they begin.
    go(goal, turn, pose, ms, t, { carry, after = 0 } = {}) {
      const [x, y] = points[goal], there = { at: [x, 0, y], turn }, way = leaving(t, carry)(goal, turn);
      const waits = Math.max(0, after - t - lasts(way.filter(step => step.ms > 1)));
      const list = [...way, { ms: waits, pose, where: () => ({ ...there, phase: 0 }) }, { ms, pose, where: k => ({ ...there, phase: k }) }];
      const begins = t + lasts(list.filter(step => step.ms > 1)) - ms;
      start(t, [...list, ...home(begins + ms, (to, last) => [walk(route(points[goal], [goal], to), carry, turn, last)], carry)]);
      return begins;
    },
    // Back to their own spot from a walk or a visit. Gives back when they are there.
    back(t) {
      if (!steps.length || !now(t).where || !steps.length) return t;
      start(t, home(t, leaving(t)));
      return t + lasts(steps);
    },
    toast(t) { toasts = t; }, // raises a mug from where they sit
    where: () => spot,
    drink(t) { drank = t; },
    settle() { steps = []; },
    leaveRoom() { spot = pose = null; steps = []; },
    busy: () => steps.length > 0,
    // { pose, where: { at: [x, height, y], turn, phase, rise }, walks }
    now(t) {
      const found = now(t), k = (t - drank) / DRINK, clinks = (t - toasts) / TOAST;
      if (!steps.length && clinks >= 0 && clinks < 1) return { pose: 'toast', where: { ...found.where, phase: clinks }, walks: false };
      if (steps.length || k < 0 || k >= 1 || found.walks) return found;
      return { pose: standing(spot) ? 'sip' : 'drink', where: { ...found.where, phase: k }, walks: false };
    },
  };
}

// Now and then someone who is just here gets up. Both devices work out the same
// walk from the room and the time, so nothing needs to be sent.
const EVERY = 5 * 60_000;
export function strollAt(room, time) {
  const slot = Math.floor(time / EVERY);
  let hash = 2166136261;
  for (const c of room + ':' + slot) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  hash = Math.imul(hash ^ hash >>> 15, 2246822507) >>> 0;
  hash = (hash ^ hash >>> 13) >>> 0;
  const names = Object.keys(visits);
  return { seat: hash & 1, visit: names[(hash >>> 1) % names.length], start: slot * EVERY + (hash >>> 4) % (EVERY - 40_000) };
}
