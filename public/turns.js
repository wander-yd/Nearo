// A turn of focus and its break. Used by the page and the server.
//   end   when the focus runs out, 0 without one
//   up    when a focus without a set length began, else 0. Its end is only a
//         limit, for someone who forgets to stop.
//   rest  how long the break after it is
const minute = 60_000;
export const longest = 120 * minute, longestUp = 240 * minute;
export const noTurn = Object.freeze({ end: 0, up: 0, rest: 5 * minute });

const whole = (value, most) => Number.isSafeInteger(value) && value >= 0 && value <= most;

// A checked copy, or null when the end makes no sense. Pages from before the
// rhythms send only the end; their break is five minutes.
export function cleanTurn(turn, now) {
  const up = whole(turn?.up, now + minute) ? turn.up : 0;
  if (!whole(turn?.end, now + (up ? longestUp : longest) + minute)) return null;
  return { end: turn.end, up, rest: whole(turn.rest, 30 * minute) ? turn.rest : noTurn.rest };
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
export const turnFor = (rhythm, now, onHour) => (rhythm[0]
  ? { end: stopAt(rhythm, now, onHour), up: 0, rest: rhythm[1] * minute }
  : { end: now + longestUp, up: now, rest: noTurn.rest });

// The break after counting up: longer after a longer focus.
export const restAfter = ms => (ms <= 25 * minute ? 5 : ms <= 50 * minute ? 8 : 10) * minute;
