// The café's seats and measures. What does not depend on the furniture comes from the home.
import { STEP, TAU, camera as homeCamera } from '../../room/places.js';
export { CAT, DIAGONAL, SHEET, STEP, TAU, TILE, objectBox, overHead, project } from '../../room/places.js';
export const FULL = { width: 232, height: 234 }; // the roof is a little higher than at home

// Where the two tables stand, and what can be tapped; see ../../room/places.js.
export const plan = { window: [6.9, 3.6], wall: [5.9, 7.2] };
export const objects = { clock: { wall: 1, at: [.1, 4.45, 2.3], size: [1.8, 1.8] } };

// Four stools: two under the window, two by the counter. The two from one home sit at the window.
export const seats = [0, 1, 2, 3];
const stool = { forward: .35, top: .92 };
export const spots = {
  seat0: { at: [5.55, 0, 2.25], turn: 0, ...stool },
  seat1: { at: [8.25, 0, 2.25], turn: 0, ...stool },
  seat2: { at: [4.55, 0, 8.55], turn: TAU / 4, ...stool },
  seat3: { at: [4.55, 0, 5.85], turn: TAU / 4, ...stool },
};
export const spotFor = index => 'seat' + index; // everyone keeps their stool, whatever they do
export const atDesk = () => true;
export const facing = spot => TAU / 4 - spots[spot].turn + (spots[spot].turn ? 2 : -2) * STEP;

export const camera = (angle, near, around) => {
  const spot = spots[around];
  return homeCamera(angle, near, spot ? [spot.at[0], 2.05, spot.at[2]] : around);
};
// The small pictures of someone doing each thing, as at home.
export const tiles = { here: { pose: 'sit' }, drink: { pose: 'drink' }, eat: { pose: 'eat' }, laptop: { pose: 'laptop' }, phone: { pose: 'phone' }, read: { pose: 'read' } };
