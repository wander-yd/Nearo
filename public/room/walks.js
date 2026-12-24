// Getting from one place to another on foot. Plain numbers with no 3D library.
// A person is either settled on a spot or working through a list of steps.
import { spots, spotFor } from './places.js';

const SPEED = 3; // units a second: the longest way takes about four seconds
const STRIDE = 2.1; // how far two steps go
const HOP = 380; // milliseconds to get up or sit down
export const DRINK = 4000;

// Points on the floor and the free ways between them. Nothing stands on these lines.
const points = {
  fireLeft: [2.8, 1.2], fireRight: [2.7, 3.95], table: [3.75, 4.6], shelf: [2.35, 7.95], // places to stand
  hearth: [3.6, 2.9], middle: [3.6, 5.6], corner: [3.3, 6.65], byChair: [3.1, 6.1], passage: [3, 7.7],
  sofaLeft: [5.15, 2.9], sofaRight: [7.25, 2.9], side: [7.6, 4.4], sideFront: [7.4, 6.2],
  deskLeft: [3.95, 6.75], deskRight: [6.05, 6.75],
};
const ways = `fireLeft-hearth fireRight-hearth fireRight-middle hearth-table table-middle hearth-middle hearth-sofaLeft sofaLeft-sofaRight
  sofaRight-side side-sideFront sideFront-deskRight deskRight-deskLeft deskLeft-corner corner-middle corner-byChair byChair-middle
  byChair-passage passage-shelf`.split(/\s+/).map(way => way.split('-'));
const front = { chair: 'byChair' }; // the point in front of a seat; the others have the seat's own name

// Short visits for people who are just here. at: a point, turn: which way they face there.
export const visits = {
  warm: { at: 'fireLeft', turn: -.3, ms: 6000 },
  sip: { at: 'table', turn: Math.PI / 2, ms: DRINK },
  read: { at: 'shelf', turn: -.35, ms: 9000 },
  tune: { at: 'shelf', turn: -1.06, ms: 5000 },
};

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

// Off a seat to the point in front of it (door), or back onto it. low: how high they start.
function hop(spot, up, carry, from = up ? onSeat(spot) : points[doorOf(spot)], low = up ? .3 : 0) {
  const door = doorOf(spot), to = up ? points[door] : onSeat(spot), a = low, b = up ? 0 : .3, turn = Math.atan2(to[0] - from[0], to[1] - from[1]);
  return { ms: HOP, seat: spot, pose: carry ? 'carry' : 'walk', walks: true, where: k => ({ at: [from[0] + (to[0] - from[0]) * k, a + (b - a) * k + 1.6 * k * (1 - k), from[1] + (to[1] - from[1]) * k], turn, phase: 0 }) };
}
function walk({ length, line }, carry) {
  return { ms: length / SPEED * 1000, pose: carry ? 'carry' : 'walk', walks: true, where: k => {
    const at = along(line, length * k), ahead = along(line, Math.min(length, length * k + .4)), behind = along(line, Math.max(0, length - .1));
    const [from, to] = gap(at, ahead) > .05 ? [at, ahead] : [behind, line.at(-1)];
    return { at: [at[0], 0, at[1]], turn: Math.atan2(to[0] - from[0], to[1] - from[1]), phase: length * k / STRIDE % 1 };
  } };
}

// One person's moves. Times are Date.now(), which every window shares.
export function createWalker(index) {
  let spot = null, pose = null, steps = [], began = 0, drank = -Infinity;
  const settled = () => ({ pose, where: { ...spots[spot] }, walks: false });
  function now(t) {
    let left = t - began;
    for (const step of steps) {
      if (left < step.ms) return { seat: step.seat, pose: step.pose, where: { ...step.where(left / step.ms), standing: true }, walks: step.walks };
      left -= step.ms;
    }
    steps = [];
    return settled();
  }
  // Steps from wherever they are now to a point on the floor.
  function leave(t, goal, carry) {
    const busy = steps.length ? now(t) : null;
    if (busy?.seat) {
      const [x, h, y] = busy.where.at, door = doorOf(busy.seat);
      return [hop(busy.seat, true, carry, [x, y], h), walk(route(points[door], [door], goal), carry)];
    }
    if (busy && steps.length) { const [x, , y] = busy.where.at; return [walk(route([x, y], nearby([x, y]), goal), carry)]; }
    const door = doorOf(spot);
    return [...(standing(spot) ? [] : [hop(spot, true, carry)]), walk(route(points[door], [door], goal), carry)];
  }
  const arrive = (to, carry) => (standing(to) ? [] : [hop(to, false, carry)]);
  const start = (t, list) => { steps = list.filter(step => step.ms > 1); began = t; };

  return {
    // The pose they should end up in. animate: go there on foot instead of being there at once.
    want(next, t, animate) {
      const to = spotFor(index, { pose: next });
      if (next === pose && to === spot) return;
      if (animate && spot && to !== spot) {
        const carry = pose === 'cook' && next === 'eat';
        start(t, [...leave(t, doorOf(to), carry), ...arrive(to, carry)]);
      } else if (animate && steps.length) start(t, [...leave(t, doorOf(to)), ...arrive(to)]); // called back from a visit
      else steps = [];
      spot = to; pose = next;
    },
    // A short visit and back. late: how long ago it should have begun.
    visit(name, t, late = 0) {
      if (steps.length || !spot || standing(spot)) return false;
      const { at, turn, ms } = visits[name], [x, y] = points[at], there = { at: [x, 0, y], turn };
      const home = doorOf(spot);
      start(t - late, [...leave(t, at), { ms, pose: name, where: k => ({ ...there, phase: name === 'sip' ? k : undefined }) }, walk(route(points[at], [at], home)), ...arrive(spot)]);
      return true;
    },
    drink(t) { drank = t; },
    settle() { steps = []; },
    leaveRoom() { spot = pose = null; steps = []; },
    busy: () => steps.length > 0,
    // { pose, where: { at: [x, height, y], turn, phase }, walks }
    now(t) {
      const found = now(t), k = (t - drank) / DRINK;
      if (steps.length || k < 0 || k >= 1) return found;
      return { pose: standing(spot) ? 'sip' : 'drink', where: { ...found.where, phase: k }, walks: true }; // drawn as often as walking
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
