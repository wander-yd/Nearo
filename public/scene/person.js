// One seat: the cushion, every pose (CSS shows one), the bubble and reactions.
import { body, seats } from './layout.js';
import { poses, tableHands, waveArm } from './poses.js';
import { cushion, bubble, heart } from './props.js';

const lifted = inner => `<g transform="translate(0,${body.lift})">${inner}</g>`;
const poseGroups = (table, seat) => Object.entries(table)
  .map(([state, draw]) => `<g class="pose pose-${state}">${lifted(draw(seat))}</g>`).join('');

export function person(index) {
  const seat = seats[index];
  const [x, y] = seat.spot;
  return `<g id="seat${index}-scene" class="person" data-state="idle" transform="translate(${x},${y})">
    ${cushion()}
    ${poseGroups(poses, seat)}
    ${waveArm(seat)}
    ${bubble()}
    ${heart(seat.dir)}
    <rect class="hit" x="-50" y="-170" width="100" height="190" fill="transparent"/>
  </g>`;
}

// The hands on the table, drawn as a separate layer after the table.
export function personHands(index) {
  const seat = seats[index];
  const [x, y] = seat.spot;
  return `<g id="seat${index}-hands" class="person person-hands" data-state="idle" transform="translate(${x},${y})">${poseGroups(tableHands, seat)}</g>`;
}
