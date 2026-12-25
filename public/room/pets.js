// What the animals do by themselves: one small thing now and then, then still again. animals.js draws them and
// names their moving parts; everything they have in common is here. Like people, they hold, move quickly and
// hold again, see motion.js.
import { T, group, shape } from './shapes.js';
import { hold } from './motion.js';

const TURN = Math.PI * 2, PIXEL = 1 / 12.4; // breathing moves by whole pixels, so nothing shimmers
const EVERY = 18, START = 6; // one thing every 18 seconds, 6 seconds in
const SECONDS = { look: 4.6, ear: .6, yawn: 2.8, stretch: 4.4, chew: 6.4, flap: 1.4, happy: 2.6 };
export const petActs = {
  cat: ['look', 'ear', 'yawn', 'look', 'ear', 'stretch'],
  capybara: ['look', 'chew', 'ear', 'yawn', 'chew', 'ear'],
  shiba: ['look', 'ear', 'yawn'], rabbit: ['look', 'ear', 'yawn'],
  penguin: ['look', 'flap', 'yawn'], // no ears to flick
};

// at(s, few) gives [name, seconds into it], or ['', 0] while nothing happens.
function turnsOf(kind, slot, asleep) {
  let asked = null;
  return {
    // Something to do now. still: nobody moves on this device, so it stays in the middle of it until play('').
    // touch: a finger strokes it until the next play(): { x, y } from -1 to 1 to the right of and above the middle of
    // its head, back: true on its back. from: seconds into it to begin at.
    play(name, still = false, touch = null, from = 0) { asked = name ? { name, still, touch, from } : null; },
    touch: () => asked?.touch,
    at(s, few) {
      if (asked) {
        if (asked.still) return [asked.name, 1.2];
        asked.start ??= s - asked.from;
        const into = s - asked.start;
        if (asked.touch) return ['happy', into];
        if (into >= 0 && into < SECONDS[asked.name]) return [asked.name, into];
        asked = null;
      }
      if (few) return ['', 0];
      const mine = s + slot * 9, round = Math.floor(mine / EVERY), into = mine % EVERY - START, acts = petActs[kind];
      // asleep: only an ear, about once a minute
      const name = !asleep ? acts[round % acts.length] : round % 3 || !acts.includes('ear') ? '' : 'ear';
      return name && into >= 0 && into < SECONDS[name] ? [name, into] : ['', 0];
    },
  };
}

const blinks = (s, slot) => (s + 3 + slot * 1.6) % 6 < .25;
const flick = into => (into < .13 || into > .26 && into < .39 ? 1 : 0);
// Something loose that swings and comes to rest, in steps so single pixels do not shimmer.
export const swing = (into, size) => (into < 0 || into > 1.8 ? 0 : Math.round(Math.sin(into * 10) * Math.exp(-into * 1.5) * 4) / 4 * size);
const within = (value, most) => Math.max(-most, Math.min(most, value));
const BEHIND = 2.4; // whoever looks at the room is behind its back

// The heart that comes up when someone pets it: beside the head, because the card opens above it.
function heartFor(slot, to) {
  const heart = group(to);
  ['.#.#.', '#####', '#####', '.###.', '..#..'].forEach((row, y) => [...row].forEach((c, x) => c === '#' && shape(new T.BoxGeometry(.105, .105, .1), y === 1 && x === 1 ? '#ff9a92' : '#e5484d', [(x - 2) * .1, (2 - y) * .1, 0], { to: heart, id: 'c' + slot + 'heart', flat: true })));
  return (into, you, [x, y, z]) => { // into: seconds since the tap, or -1
    heart.visible = into >= .2 && into < 2.4;
    const right = .94, up = Math.min(6, Math.floor(Math.max(0, into - .2) * 5)) * .08;
    heart.position.set(x + Math.cos(you) * right, y + up, z - Math.sin(you) * right);
    heart.rotation.y = you;
    heart.scale.setScalar(into < .35 ? .7 : 1);
  };
}

// The three ways its eyes can be; happy is optional. Only one shows at a time.
export const eyesOn = to => ({ open: group(to), shut: group(to), happy: group(to) });
// An open mouth, only seen in a yawn. at: its upper edge.
export function mouthOn(to, at, depth = .05) {
  const mouth = group(to, at);
  shape(new T.BoxGeometry(.2, .24, depth), '#7c2f35', [0, -.12, 0], { to: mouth, id: 'detail' });
  shape(new T.BoxGeometry(.12, .09, depth), '#e58a86', [0, -.18, .02], { to: mouth, id: 'detail' });
  return mouth;
}

// Gives { move, play } for an animal. parts, all of them groups:
//   to: what the heart belongs to; head; eyes: see eyesOn; ears: [{ ear, s: 1 or -1, turn, far }], turned around their base, far: how much a flick is;
//   mouth: see mouthOn, or false; loose: what it carries, low: how far under its middle that rests, 0 on the back.
//   ahead: which way the head looks at rest. back: how far the head leans back in a yawn.
// extra({ act, into, during, yawn, happy, s, moving }): what only this animal does. It may give back { lean, shut, sway }:
// more leaning of the head, closed eyes, and the swing of what it carries.
export function lively(kind, slot, asleep, { to, head, eyes, ears = [], mouth, loose, low = 0, ahead = 0, back = .3, extra = () => {} }) {
  const turns = turnsOf(kind, slot, asleep), heart = heartFor(slot, to), side = slot ? -1 : 1;
  const [x, high, z] = head.position.toArray();
  // s: seconds. few: only breathing. you: which way whoever looks at the room is, as a turn of the body.
  // Gives back 2 while something moves quickly, else 0.
  function move({ s = 0, few = false, you = 0 } = {}) {
    let quick = 0;
    const moving = () => { quick = 2; }, [act, into] = turns.at(s, few), during = name => (act === name ? into : -1);
    const yawn = act === 'yawn' ? hold(into, .2, 2.1, moving) : 0, happy = act === 'happy', touch = turns.touch(), blink = !asleep && blinks(s, slot);
    const nuzzle = touch ? Math.min(1, into * 5) : happy ? hold(into, 0, 2.1, moving) : 0, tilt = act === 'look' ? hold(into, 2, 3.6, moving) : 0;
    if (blink || happy || act === 'ear') moving();
    const { lean = 0, shut = false, sway = 0 } = extra({ act, into, during, yawn, happy, touch, s, moving }) ?? {};

    head.position.y = high - (Math.sin(s * TURN / 6) > 0 ? 0 : PIXEL * .99);
    let turn = ahead;
    if (act === 'look') { // away first, then at whoever is looking
      const away = ahead ? -ahead * .7 : side * .5, seen = Math.abs(you) > BEHIND ? away : within(you, 1.2);
      turn += (away - ahead) * hold(into, 0, 1.1, moving) + (seen - ahead) * hold(into, 1.1, 4.2, moving);
    } else if (!asleep && Math.abs(you) < BEHIND) turn += (within(you, 1) - ahead) * nuzzle;
    head.rotation.set(-back * yawn - lean, turn, side * (.16 * tilt + (asleep ? .05 : .13) * nuzzle));
    if (touch) { // leans into the hand, and lifts its chin when the hand is under it
      head.rotation.z = -Math.round(touch.x * 2) * .13 * (asleep ? .4 : 1);
      if (!asleep) head.rotation.x -= touch.back ? 0 : Math.round(Math.max(-1, Math.min(1, -touch.y * 1.4)) * 2) * .11;
    }
    for (const { ear, s, turn, far = .45 } of ears) ear.rotation.z = turn - (s > 0 && act === 'ear' ? far * flick(into) : 0) - s * (.2 * yawn + .15 * nuzzle);
    if (mouth) {
      mouth.visible = yawn > .15;
      mouth.scale.y = Math.max(.2, yawn);
    }
    if (loose) {
      loose.rotation.z = sway || (low && (swing(during('look') - 1.2, .2) || swing(during('ear') - .1, .16) || swing(during('yawn') - 2.2, .22))) || swing((touch ? into % 2.2 : during('happy')) - .1, low ? .24 : .1);
      loose.position.x = -loose.rotation.z * low; // rolls around its lowest point
      if (loose.rotation.z) moving();
    }
    // a slow blink is how a cat smiles
    const closed = asleep || blink || yawn > .5 || shut || during('look') > 2.4 && during('look') < 3.1, smiles = happy && !asleep && eyes.happy.children.length > 0;
    eyes.happy.visible = smiles;
    eyes.shut.visible = (closed || happy) && !smiles;
    eyes.open.visible = !closed && !happy;
    heart(touch ? -1 : during('happy'), you, [x, high + .1, z]);
    return quick;
  }
  return { move, play: turns.play };
}
