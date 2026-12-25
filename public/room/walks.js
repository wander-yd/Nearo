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
  doorLeft: [9.1, 7.35], doorRight: [9.1, 8.1], yardLeft: [2.95, .55], yardRight: [3.6, .55], // the way out, and where it leads
  deskLeft: [3.95, 6.75], deskRight: [6.05, 6.75], outLeft: [7.9, 5.4], lane: [7.6, 5.4], byStool: [6.9, 7.05], outRight: [7.95, 7.6], fitLeft: [7.65, 7.25], fitRight: [8.3, 4.35],
  // round the table, as far from the seats as it goes; the nook is the way to the fire past someone who cooks
  backLeft: [3.95, 2.9], backRight: [7.6, 2.9], frontRight: [7.6, 6.25], frontLeft: [3.95, 6.25], front: [6.05, 6.25], nook: [3.64, 2.61],
};
const ways = `fireLeft-hearth fireRight-hearth fireRight-middle hearth-table table-middle hearth-middle hearth-sofaLeft sofaLeft-sofaRight
  sofaRight-side side-lane lane-outLeft sideFront-outRight deskRight-byStool byStool-outRight byStool-fitLeft sideFront-fitLeft side-fitRight sideFront-deskRight deskRight-deskLeft deskLeft-corner corner-middle corner-byChair byChair-middle
  outRight-doorLeft outRight-doorRight yardLeft-hearth yardRight-hearth byChair-passage passage-shelf sofaLeft-bySofa bySofa-sofaRight sofaLeft-byPetSofa byPetSofa-sofaRight middle-byChairSide middle-byPetChair
  hearth-backLeft backLeft-sofaLeft sofaRight-backRight backRight-side lane-frontRight frontRight-sideFront frontRight-front front-frontLeft front-deskRight frontLeft-deskLeft
  frontLeft-corner frontLeft-middle frontLeft-byChair frontLeft-backLeft fireLeft-nook nook-hearth nook-backLeft nook-sofaLeft`.split(/\s+/).map(way => way.split('-'));
const front = { chair: 'byChair' }; // the point in front of a seat; the others have the seat's own name

// Short visits for people who are just here. at: a point, turn: which way they face there.
export const visits = {
  warm: { at: 'fireLeft', turn: -.3, ms: 6000 },
  sip: { at: 'table', turn: Math.PI / 2, ms: DRINK },
  read: { at: 'shelf', turn: -.35, ms: 9000 },
  tune: { at: 'shelf', turn: -1.06, ms: 5000 },
};

// Walking about goes along this loop round the table.
const loop = ['backLeft', 'backRight', 'frontRight', 'frontLeft'], looks = { backLeft: .1, backRight: .3, frontRight: .6, frontLeft: 1.2 }; // which way they look there
const AMBLE = 1.5, PAUSE = 6000; // slower than going somewhere, and how long they stop
// How far apart two people stay, so their big heads don't touch. An animal is smaller.
export const CLEAR = 1.93, CLEAR_OF_ANIMAL = 1.6;

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// How near a straight line comes to a point.
function nearest(at, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1], k = Math.min(1, Math.max(0, ((at[0] - a[0]) * x + (at[1] - a[1]) * y) / (x * x + y * y || 1)));
  return gap(at, [a[0] + x * k, a[1] + y * k]);
}
// The points at both ends of the way this position is on.
function nearby(at) {
  const off = ([a, b]) => gap(at, points[a]) + gap(at, points[b]) - gap(points[a], points[b]);
  return ways.reduce((a, b) => (off(a) <= off(b) ? a : b));
}
// The shortest way from the position `from` to `to`, each the name of a point or a position on one of the ways.
// avoid: a position to go round if there is another way.
function route(from, to, avoid = null) {
  const place = at => (typeof at === 'string' ? points[at] : at), ends = at => (typeof at === 'string' ? [at] : nearby(at));
  const costs = (a, b) => { const near = avoid ? nearest(avoid, a, b) : CLEAR; return gap(a, b) + (near < CLEAR ? 2 + 14 * (CLEAR - near) : 0); };
  const start = place(from), goal = place(to), last = ends(to), best = {}, open = new Set();
  const offer = (name, cost, line) => { if (cost < (best[name]?.cost ?? Infinity) - 1e-9) { best[name] = { cost, line }; open.add(name); } };
  for (const name of ends(from)) offer(name, costs(start, points[name]), [start, points[name]]);
  let found = typeof from !== 'string' && typeof to !== 'string' && ends(from).join() === last.join() ? { cost: costs(start, goal), line: [start, goal] } : null;
  while (open.size) {
    const name = [...open].reduce((a, b) => (best[a].cost <= best[b].cost ? a : b)), { cost, line } = best[name];
    open.delete(name);
    if (last.includes(name)) { const total = cost + (goal === points[name] ? 0 : costs(points[name], goal)); if (!found || total < found.cost) found = { cost: total, line: goal === points[name] ? line : [...line, goal] }; }
    for (const way of ways) if (way.includes(name)) {
      const next = way[way[0] === name ? 1 : 0];
      offer(next, cost + costs(points[name], points[next]), [...line, points[next]]);
    }
  }
  return measured(found.line);
}
const measured = line => ({ line, length: line.slice(1).reduce((sum, at, i) => sum + gap(line[i], at), 0) });
function along(line, length) {
  for (let i = 1; i < line.length; i++) {
    const part = gap(line[i - 1], line[i]);
    if (length <= part && part) { const k = length / part; return line[i - 1].map((v, axis) => v + (line[i][axis] - v) * k); }
    length -= part;
  }
  return line.at(-1);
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

// Someone who walks about, as steps that go on for ever: stands at a stop, then walks to the next one.
// Round the loop, or there and back on the longest part that is clear of `other`, { at: [x, y], clear }.
const tours = new Map();
function tourPast(other) {
  const key = JSON.stringify(other);
  if (!tours.has(key)) tours.set(key, makeTour(other));
  return tours.get(key);
}
function makeTour(other) {
  const corners = loop.map(name => points[name]), { line, length } = measured([...corners, corners[0]]), step = .05, count = Math.floor(length / step);
  const free = Array.from({ length: count }, (_, i) => !other || gap(along(line, i * step), other.at) >= other.clear + .5); // no need to stand right beside them
  let stops = [], legs = [];
  if (free.every(Boolean)) {
    stops = loop.map(name => [points[name], looks[name]]);
    legs = corners.map((at, i) => measured([at, corners[(i + 1) % 4]]));
  } else {
    let first = 0, most = 0;
    for (let i = 0; i < count; i++) if (free[i] && !free[(i + count - 1) % count]) {
      let n = 1;
      while (free[(i + n) % count]) n++;
      if (n > most) [first, most] = [i, n];
    }
    const from = first * step, long = (most - 1) * step, twice = [...line, ...line.slice(1)];
    const passed = [0, 1, 2, 3, 4, 5, 6, 7].map(i => measured(twice.slice(0, i + 1)).length), at = far => along(twice, from + far);
    const piece = (a, b) => measured([at(a), ...twice.filter((_, i) => passed[i] > from + a + .01 && passed[i] < from + b - .01), at(b)]);
    const back = ({ line, length }) => ({ line: [...line].reverse(), length });
    const look = far => looks[loop.reduce((a, b) => (gap(points[a], at(far)) <= gap(points[b], at(far)) ? a : b))];
    const half = long / 2, [there, on] = [piece(0, half), piece(half, long)];
    stops = [0, half, long, half].map(far => [at(far), look(far)]);
    legs = [there, on, back(on), back(there)];
  }
  const list = stops.flatMap(([[x, y], turn], i) => [
    { stop: [x, y], turn, ms: PAUSE, pose: 'stand', where: () => ({ at: [x, 0, y], turn }) },
    walk(legs[i], false, turn, stops[(i + 1) % 4][1], AMBLE)]);
  return { list, ms: list.reduce((sum, step) => sum + step.ms, 0) };
}
// Where a tour is at this time, the same on both devices; the second person is half a tour behind.
function onTour({ list, ms }, index, t) {
  let left = (t + index * ms / 2) % ms;
  for (const step of list) { if (left < step.ms) return { step, left }; left -= step.ms; }
  return { step: list[0], left: 0 };
}

// One person's moves. Times are Date.now(), which every window shares.
// beside(t): where the other one is at a time, now or later, as { at: [x, y], clear }, or null.
export function createWalker(index, beside = () => null) {
  let spot = null, pose = null, tour = null, tourKey = '', steps = [], began = 0, load = false, drank = -Infinity, toasts = -Infinity;
  const lasts = list => list.reduce((sum, step) => sum + step.ms, 0);
  const about = () => Boolean(tour && pose === 'walk'); // else they stand on their spot
  function settled(t) {
    if (!about()) return { pose, where: { ...spots[spot] }, walks: false };
    const { step, left } = onTour(tour, index, t);
    return { pose: step.pose, where: { ...step.where(left / step.ms), standing: true }, walks: Boolean(step.walks), about: true };
  }
  // Where they are at this time if they take these steps.
  function during(list, from, t) {
    let left = t - from;
    for (const step of list) {
      if (left < step.ms) return step.waits ? { ...step.waits, seat: undefined, held: step.held } : { seat: step.seat, pose: step.pose, where: { ...step.where(left / step.ms), standing: true }, walks: step.walks };
      left -= step.ms;
    }
    return settled(t);
  }
  function now(t) {
    if (steps.length && t - began >= lasts(steps)) steps = [];
    return during(steps, began, t);
  }
  const floor = ({ where: { at, turn, forward = 0, standing } }) => (standing ? [at[0], at[2]] : [at[0] + Math.sin(turn) * forward, at[2] + Math.cos(turn) * forward]);
  // Where they are now, as a way out: gives the steps from there to a point on the floor. last: which way they face there.
  function leaving(t, carry) {
    let busy = steps.length || about() ? now(t) : null;
    const was = busy?.held ?? spot;
    if (busy?.held) busy = null;
    if (busy?.seat) {
      const door = doorOf(busy.seat);
      return (goal, last, avoid) => [rises(busy.seat, true, carry, busy.where.rise), walk(route(door, goal, avoid), carry, busy.where.turn, last)];
    }
    if (busy && (steps.length || busy.about)) { const [x, , y] = busy.where.at; return (goal, last, avoid) => [walk(route([x, y], goal, avoid), carry, busy.where.turn, last)]; }
    const door = doorOf(was);
    return (goal, last, avoid) => [...(standing(was) ? [] : [rises(was, true, carry)]), walk(route(door, goal, avoid), carry, spots[was].turn, last)];
  }
  const arrive = (to, carry) => (standing(to) ? [] : [rises(to, false, carry)]);
  const start = (t, list) => { steps = list.filter(step => step.ms > 1); began = t; };
  // Steps from a point to where they belong: their spot, or the first stop of the tour they can reach in time, to go on from there.
  // way: gives the steps to a point, facing some way. skip: how many of those stops to leave out.
  function home(t, way, carry, avoid, skip = 0) {
    if (!about()) return [...way(doorOf(spot), spots[spot].turn, avoid), ...arrive(spot, carry)];
    for (let at = t; ; ) {
      const { step, left } = onTour(tour, index, at), end = at - left + step.ms;
      if (step.stop) {
        const list = way(step.stop, step.turn, avoid).filter(step => step.ms > 1), there = t + lasts(list);
        if (there < end && !skip--) return [...list, { ms: end - there, pose: 'stand', where: step.where }];
      }
      at = end + 1;
    }
  }
  // Takes the way that stays clear of the other one: round them, or a little later. make(begins, avoid): the steps of one way.
  // Gives back whether they still come too close. pause: waits exactly this long instead.
  function choose(t, before, make, pause = null) {
    const other = beside(t);
    if (!other) return void start(t, make(t, null));
    const from = floor(before), later = beside(t + 12_000), ways = [null, later.at, other.at];
    let best = null;
    const track = [], them = i => (track[i] ??= beside(t + i * 200).at);
    for (let wait = pause ?? 0; wait <= (pause ?? 9000) && !(best?.short <= 0); wait += 500) for (const avoid of ways) for (let skip = 0; skip < (about() ? 4 : 1) && !(best?.short <= 0); skip++) {
      const list = make(t + wait, avoid, skip).filter(step => step.ms > 1), until = Math.max(t + wait + lasts(list), t + 20_000), end = floor(during(list, t + wait, until));
      const enough = Math.min(other.clear, gap(from, other.at), about() ? Infinity : gap(end, beside(until).at)) - .03; // they may start or end closer than that
      let near = Infinity;
      for (let i = 0, at = t; at < until && !(best && enough - near >= best.short); at = t + ++i * 200) near = Math.min(near, gap(at < t + wait ? from : floor(during(list, t + wait, at)), them(i)));
      const short = Math.max(0, enough - near) + (near < enough ? wait / 30_000 : 0);
      if (!best || short < best.short) best = { short, wait, list };
    }
    const waits = before.where.standing && before.where.rise === undefined ? { ...before, pose: 'stand', walks: false } : before;
    start(t, [...(best.wait ? [{ ms: best.wait, waits, held: before.held ?? (before.seat || before.where.standing ? undefined : before.spot) }] : []), ...best.list]);
    return best.short > .2;
  }
  const present = t => ({ ...now(t), spot: now(t).held ?? spot });

  return {
    // The pose they should end up in. animate: go there on foot instead of being there at once.
    want(next, t, animate) {
      const to = spotFor(index, { pose: next });
      if (next === pose && to === spot) return;
      // on foot too when called back from a visit, and to or from walking about
      const carry = pose === 'cook' && next === 'eat', goes = animate && spot && (to !== spot || steps.length || tour && [pose, next].includes('walk'));
      const before = goes && present(t), way = goes && leaving(t, carry);
      spot = to; pose = next; load = carry;
      if (goes) choose(t, before, (at, avoid, skip) => home(at, way, carry, avoid, skip)); else steps = [];
    },
    // Whether someone who walks about may do so, and past whom: { at: [x, y], clear }, or null for nobody in the way.
    roam(may, past, t) {
      const key = may ? JSON.stringify(past) : '';
      if (key === tourKey) return;
      const goes = tour && may && pose === 'walk', before = goes && present(t), way = goes && leaving(t);
      tourKey = key;
      tour = may ? tourPast(past) : null;
      return Boolean(goes && choose(t, before, (at, avoid, skip) => home(at, way, false, avoid, skip)));
    },
    // The other one changed their mind: looks for a better way to where they are going.
    rethink(t, pause) {
      if (!steps.length || !spot) return false;
      const before = present(t), way = leaving(t, load);
      return choose(t, before, (at, avoid, skip) => home(at, way, load, avoid, skip), pause);
    },
    // A short visit and back. late: how long ago it should have begun.
    visit(name, t, late = 0) {
      if (steps.length || !spot || standing(spot) || t < toasts + TOAST) return false;
      const { at, turn, ms } = visits[name], [x, y] = points[at], there = { at: [x, 0, y], turn }, way = leaving(t);
      choose(t - late, present(t), (_, avoid) => [...way(at, turn, avoid), { ms, pose: name, where: k => ({ ...there, phase: name === 'sip' ? k : undefined }) }, walk(route(at, doorOf(spot), avoid), false, turn, spots[spot].turn), ...arrive(spot)]);
      return true;
    },
    // Someone tapped something: goes to a point from wherever they are, does it, and goes back. after: does not begin before then.
    // Gives back when they begin.
    go(goal, turn, pose, ms, t, { carry, after = 0 } = {}) {
      const [x, y] = points[goal], there = { at: [x, 0, y], turn }, avoid = beside(t)?.at, way = leaving(t, carry)(goal, turn, avoid);
      const waits = Math.max(0, after - t - lasts(way.filter(step => step.ms > 1)));
      const list = [...way, { ms: waits, pose, where: () => ({ ...there, phase: 0 }) }, { ms, pose, where: k => ({ ...there, phase: k }) }];
      const begins = t + lasts(list.filter(step => step.ms > 1)) - ms;
      start(t, [...list, ...home(begins + ms, (to, last) => [walk(route(goal, to, avoid), carry, turn, last)], carry)]);
      return begins;
    },
    // Back to their own spot from a walk or a visit. Gives back when they are there.
    back(t) {
      if (!steps.length || !now(t).where || !steps.length) return t;
      start(t, home(t, leaving(t), false, beside(t)?.at));
      return t + lasts(steps);
    },
    // Where their middle is on the floor at a time, now or later, unless they start something else.
    floor: t => (spot ? floor(during(steps, began, t)) : null),
    // To the door, and waits there. late: begins that much later. Gives back how long it takes.
    exit(goal, turn, t, late = 0) {
      if (!spot) return 0;
      const [x, y] = points[goal], here = now(t), way = leaving(t)(goal, turn).filter(step => step.ms > 1);
      start(t, [{ ms: late, pose: here.pose, where: () => here.where }, ...way, { ms: 60_000, pose: 'walk', where: () => ({ at: [x, 0, y], turn, phase: 0 }) }]);
      return late + lasts(way);
    },
    // In by the other door and on to their spot.
    enter(from, turn, t, late = 0) {
      if (!spot) return 0;
      const [x, y] = points[from];
      start(t, [{ ms: late, pose: 'walk', where: () => ({ at: [x, 0, y], turn, phase: 0 }) }, ...home(t + late, (to, last, avoid) => [walk(route(from, to, avoid), false, turn, last)])]);
      return lasts(steps);
    },
    toast(t) { toasts = t; }, // raises a mug from where they sit
    where: () => spot,
    drink(t) { drank = t; },
    settle() { steps = []; },
    // The middle of the spot they are on or going to.
    rest: () => (spot ? floor({ where: spots[spot] }) : null),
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

// One who walks about is in the way of the other: that one waits a moment, so the first can step aside.
export function giveWay(walker, other, t) {
  if (!other.rethink(t)) return;
  for (const pause of [1500, 3000, 4500, 6000]) {
    other.rethink(t, pause);
    if (!walker.rethink(t)) return;
  }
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
