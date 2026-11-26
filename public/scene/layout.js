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

// dir is 1 when the person faces right (toward +b), -1 when facing left.
export const seats = [
  { spot: F(.56, .27), dir: 1, cup: onTable(.6, .53), shirt: '#8fb06a', hair: '#5b3b2e', long: false },
  { spot: F(.27, .56), dir: -1, cup: onTable(.53, .6), shirt: '#b48aa8', hair: '#4a2f28', long: true },
];

export const seatSpots = seats.map(s => s.spot);
export const views = { full: [80, 40, 640, 610], close: [228, 226, 344, 304] };
export { onTable };
