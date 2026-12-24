// What the cat and the capybara do by themselves: one small thing now and then, then still again.
// people.js draws it. Like people, they hold, move quickly and hold again, see motion.js.
import { T, group, shape } from './shapes.js';
import { hold } from './motion.js';

const EVERY = 18, START = 6; // one thing every 18 seconds, 6 seconds in
const SECONDS = { look: 4.6, ear: .6, yawn: 2.8, stretch: 4.4, chew: 6.4, happy: 2.6 };
export const petActs = { cat: ['look', 'ear', 'yawn', 'look', 'ear', 'stretch'], capybara: ['look', 'chew', 'ear', 'yawn', 'chew', 'ear'] };

// at(s, few) gives [name, seconds into it], or ['', 0] while nothing happens.
export function petTurns(kind, slot, asleep) {
  let asked = null;
  return {
    // Something to do now. still: people do not move on this device, so it stays in the middle of it until play('').
    play(name, still = false) { asked = name ? { name, still } : null; },
    at(s, few) {
      if (asked) {
        if (asked.still) return [asked.name, 1.2];
        asked.start ??= s;
        const into = s - asked.start;
        if (into >= 0 && into < SECONDS[asked.name]) return [asked.name, into];
        asked = null;
      }
      if (few) return ['', 0];
      const mine = s + slot * 9, round = Math.floor(mine / EVERY), into = mine % EVERY - START;
      // asleep: only an ear, about once a minute
      const name = asleep ? (round % 3 ? '' : 'ear') : petActs[kind][round % petActs[kind].length];
      return name && into >= 0 && into < SECONDS[name] ? [name, into] : ['', 0];
    },
  };
}

export const blinks = (s, slot) => (s + 3 + slot * 1.6) % 6 < .25;
export const flick = into => (into < .13 || into > .26 && into < .39 ? 1 : 0);
// Something loose that swings and comes to rest, in steps so single pixels do not shimmer.
export const swing = (into, size) => (into < 0 || into > 1.8 ? 0 : Math.round(Math.sin(into * 10) * Math.exp(-into * 1.5) * 4) / 4 * size);
// Looks away first, then at whoever is looking at the room. away and you: turns of the head.
export function gaze(into, from, away, you, moving) {
  if (Math.abs(you) > 2.4) you = away; // behind its back
  const you1 = Math.max(-1.2, Math.min(1.2, you)), first = hold(into, 0, 1.1, moving), then = hold(into, 1.1, 4.2, moving);
  return from + (away - from) * first + (you1 - from) * then;
}

// The heart that comes up beside the head when someone pets it. It stays beside the head, because the card opens above it.
export function petHeart(slot, to) {
  const heart = group(to);
  ['.#.#.', '#####', '#####', '.###.', '..#..'].forEach((row, y) => [...row].forEach((c, x) => c === '#' && shape(new T.BoxGeometry(.105, .105, .1), y === 1 && x === 1 ? '#ff9a92' : '#e5484d', [(x - 2) * .1, (2 - y) * .1, 0], { to: heart, id: 'c' + slot + 'heart', flat: true })));
  heart.visible = false;
  // into: seconds since the tap, or -1. you: which way the viewer is. at: the middle of the head.
  return (into, you, [x, y, z], wide) => {
    heart.visible = into >= .2 && into < 2.4;
    const right = wide + .32, up = Math.min(6, Math.floor(Math.max(0, into - .2) * 5)) * .08;
    heart.position.set(x + Math.cos(you) * right, y + up, z - Math.sin(you) * right);
    heart.rotation.y = you;
    heart.scale.setScalar(into < .35 ? .7 : 1);
  };
}
