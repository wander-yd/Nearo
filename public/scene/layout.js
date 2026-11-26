// Where things are. Every other module reads positions from here, so moving the
// table or a seat keeps the people, cups and bubbles lined up with it.
import { F } from './geometry.js';

export const table = { a0: .48, a1: .74, b0: .48, b1: .74, height: 30 };
const onTable = (a, b) => F(a, b, table.height);

// Inside a person, (0,0) is the middle of the cushion. These are offsets from there.
export const body = {
  lift: -6,      // the whole person sits a little above the cushion
  headY: -62,    // centre of the head, from the lifted origin
  shoulder: { x: 18, y: -22 }, // both shoulders, at the top of the torso; arms are drawn under the head
  raisedHandY: -74, // hands held up, when stretching or waving
  bubbleY: -150, // speech bubble while someone is sitting
  awayBubbleY: -40, // speech bubble over the empty cushion
  heart: { x: 52, y: -138 }, // beside the bubble on the table side (x times dir), clear of it
};

// Shirt colours a person can pick: green, purple, blue, orange.
export const shirts = ['#8fb06a', '#b48aa8', '#7fa6c9', '#e0a066'];

// dir is 1 when the person faces right (toward +b), -1 when facing left.
// look is what the seat shows until its person picks their own.
export const seats = [
  { spot: F(.56, .27), dir: 1, cup: onTable(.6, .53), hair: '#5b3b2e', look: { hair: 'short', shirt: 0 } },
  { spot: F(.27, .56), dir: -1, cup: onTable(.53, .6), hair: '#4a2f28', look: { hair: 'long', shirt: 1 } },
];

export const seatSpots = seats.map(s => s.spot);
export const views = { full: [80, 40, 640, 610], close: [228, 226, 344, 304] };
export { onTable };
