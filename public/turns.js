// A turn of focus and its break. Used by the page and the server.
//   end   when the focus runs out, 0 without one
//   up    when a focus without a set length began, else 0. Its end is only a
//         limit, for someone who forgets to stop.
//   rest  how long the break after it is
//   from  when a focus with a set length would have begun, 0 when nobody said
//   act   what you are seen doing during it: write, laptop or read
const minute = 60_000;
export const longest = 120 * minute, longestUp = 240 * minute;
export const noTurn = Object.freeze({ end: 0, up: 0, rest: 5 * minute, from: 0, act: 'write' });
export const cleanAct = value => (['laptop', 'read'].includes(value) ? value : 'write');

const whole = (value, most) => Number.isSafeInteger(value) && value >= 0 && value <= most;

// A checked copy, or null when the end makes no sense. Pages from before the
// rhythms send only the end; their break is five minutes.
export function cleanTurn(turn, now) {
  const up = whole(turn?.up, now + minute) ? turn.up : 0;
  if (!whole(turn?.end, now + (up ? longestUp : longest) + minute)) return null;
  return { end: turn.end, up, rest: whole(turn.rest, 30 * minute) ? turn.rest : noTurn.rest, from: whole(turn.from, turn.end) && turn.end - turn.from <= longestUp ? turn.from : 0, act: cleanAct(turn.act) };
}

export function stateOf(turn, now) {
  if (!turn?.end) return 'idle';
  if (turn.end > now) return 'focus';
  return now < overAt(turn) ? 'break' : 'idle';
}
export const overAt = turn => (turn.end ? turn.end + (turn.rest ?? noTurn.rest) : 0);

// ---- Rhythms: [minutes of focus, minutes of break]. No focus minutes means counting up.
export const rhythms = [[25, 5], [50, 10], [0, 0]];
export const focusRange = [5, 120], restRange = [5, 30];
const inRange = (value, [least, most]) => Number.isInteger(value) && value % 5 === 0 && value >= least && value <= most;
export const cleanRhythm = value => (Array.isArray(value) && inRange(value[0], focusRange) && inRange(value[1], restRange) ? [value[0], value[1]] : null);

// Only a rhythm that fills the hour exactly can follow it.
export const fitsHour = ([focus, rest]) => focus > 0 && 60 % (focus + rest) === 0;

// Following the hour, a focus stops at the next break that is at least 10 minutes
// away, so 50/10 always rests from ten to the hour.
export function stopAt([focus, rest], now, onHour) {
  if (!onHour || !fitsHour([focus, rest])) return now + focus * minute;
  const hour = new Date(now).setMinutes(0, 0, 0), round = (focus + rest) * minute;
  let stop = hour + focus * minute;
  while (stop - now < 10 * minute) stop += round;
  return stop;
}
export function turnFor(rhythm, now, onHour) {
  if (!rhythm[0]) return { end: now + longestUp, up: now, rest: noTurn.rest, from: 0 };
  const end = stopAt(rhythm, now, onHour);
  return { end, up: 0, rest: rhythm[1] * minute, from: end - rhythm[0] * minute };
}

// ---- Music that stops to say it is time for a break: `every` minutes of music and `stop` minutes
// without, over and over during a focus (small), and all of the break after it (breaks).
// Returns { until, next }: when the music goes on, 0 while it plays, and when this changes again, 0 for never.
export function quiet(turn, now, { breaks, small, every, stop }) {
  const state = stateOf(turn, now), from = turn.up || turn.from;
  if (state === 'break') return breaks ? { until: overAt(turn), next: overAt(turn) } : { until: 0, next: 0 };
  if (state !== 'focus' || !small || !from || now < from) return { until: 0, next: state === 'focus' && breaks ? turn.end : 0 };
  const round = (every + stop) * minute, begun = now - (now - from) % round, silent = begun + every * minute, over = begun + round;
  // Right before the break there is none: the music would come back for a moment only.
  if (!turn.up && turn.end - over < 5 * minute) return { until: 0, next: breaks ? turn.end : 0 };
  return now < silent ? { until: 0, next: silent } : { until: over, next: over };
}

// All of these times in one turn: [[from, to], ...].
export function rests(turn, options) {
  const all = [];
  for (let at = turn.end && (turn.up || turn.from || turn.end - 1); at;) {
    const { until, next } = quiet(turn, at, options);
    if (until) all.push([at, until]);
    at = until || next;
  }
  return all;
}

// The break after counting up: longer after a longer focus.
export const restAfter = ms => (ms <= 25 * minute ? 5 : ms <= 50 * minute ? 8 : 10) * minute;
