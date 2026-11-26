// One seat: the cushion, every pose (CSS shows one), the bubble and reactions.
import { body, seats, shirts } from './layout.js';
import { poses, tableHands } from './poses.js';
import { cushion, bubble, heart } from './props.js';
import { pet } from './pet.js';

// Every part uses var(--shirt), and CSS picks the hairstyle from data-hair, so
// the app changes a look by setting these two on #seatN-scene and #seatN-hands.
const drawn = seat => ({ ...seat, shirt: 'var(--shirt)' });
const lookAttrs = seat => `data-hair="${seat.look.hair}" style="--shirt:${shirts[seat.look.shirt]}"`;

const lifted = inner => `<g transform="translate(0,${body.lift})">${inner}</g>`;
const poseGroups = (table, seat) => Object.entries(table)
  .map(([state, draw]) => `<g class="pose pose-${state}">${lifted(draw(seat))}</g>`).join('');

export function person(index) {
  const seat = seats[index];
  const [x, y] = seat.spot;
  return `<g id="seat${index}-scene" class="person" data-state="idle" ${lookAttrs(seat)} transform="translate(${x},${y})">
    ${cushion()}
    ${pet(seat.dir)}
    ${poseGroups(poses, drawn(seat))}
    ${bubble()}
    ${heart(seat.dir)}
    <rect class="hit" x="-50" y="-170" width="100" height="190" fill="transparent"/>
  </g>`;
}

// The hands on the table, drawn as a separate layer after the table.
export function personHands(index) {
  const seat = seats[index];
  const [x, y] = seat.spot;
  return `<g id="seat${index}-hands" class="person person-hands" data-state="idle" ${lookAttrs(seat)} transform="translate(${x},${y})">${poseGroups(tableHands, drawn(seat))}</g>`;
}
