// The clock on the chimney. Tapping it opens the wheel of your day (day-wheel.js),
// so its face has a ring in the same colours. The hands show this device's time.
import { T, box, drum, group, joinParts, onWall, scene, shape } from './shapes.js';
import { objects } from './places.js';

const face = group(scene, objects.clock.at), hands = [];
face.rotation.z = -Math.PI / 2; // lying drums, turned to look into the room
onWall(1, () => {
  const to = face, flat = true;
  drum(.86, .86, .16, 16, '#6a4030', [0, 0, 0], { to, id: 'clock' });
  ['#5d8fb8', '#d9a54a', '#5f9f86', '#c4708a'].forEach((colour, i) =>
    shape(new T.CylinderGeometry(.74, .74, .18, 5, 1, false, i * Math.PI / 2, Math.PI / 2), colour, [0, .01, 0], { to, id: 'clockring', flat }));
  drum(.52, .52, .2, 14, '#fff3d8', [0, .02, 0], { to, id: 'clockface', flat });
  for (const [length, wide] of [[.34, .11], [.5, .08]]) {
    const hand = group(face);
    box(-length, -wide / 2, .12, length + .05, wide, .03, '#33201c', { to: hand, id: 'detail', flat });
    hands.push(hand);
  }
});
joinParts(face);

// minutes since midnight
export function setClock(minutes) {
  hands.forEach((hand, i) => { hand.rotation.y = -minutes / (i ? 60 : 720) * Math.PI * 2; });
}
setClock(10 * 60 + 10); // on the stored pictures it always says ten past ten
