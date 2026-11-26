// Each pose says where the head tilts, which face to show and where the arms go.
// Coordinates are relative to the lifted cushion origin; dir mirrors them per seat.
import { arm, hand, torso, backHair, head, eyes, mouths } from './parts.js';
import { body } from './layout.js';

const atHead = (tilt, inner) => `<g transform="translate(0,${body.headY}) rotate(${tilt})">${inner}</g>`;

// The upper body, back to front: hair, raised arms, torso, head. Raised arms sit
// over the hair but under the face. The waving arm is drawn in every pose that
// has a free hand, and CSS shows it only while data-wave is set.
function upper(p, look, arms = waveArm(p)) {
  const tilt = look.tilt * p.dir;
  return atHead(tilt, backHair(p.hair, p.long)) + arms + torso(p.shirt)
    + atHead(tilt, head(eyes[look.eyes], mouths[look.mouth], p.hair, p.long));
}

// Both raised hands, stretching and waving, end at the same height.
const raised = { x: 48, y: body.raisedHandY };

const phone = dir => `<rect x="${dir * 14 - 7}" y="-14" width="14" height="22" rx="3" fill="#2d2d38" stroke="#5a3a2a" stroke-width="3" stroke-linejoin="round"/>
  <rect x="${dir * 14 - 4}" y="-11" width="8" height="15" rx="1.5" fill="#a8dcff"/>`;

// Body poses, drawn behind the table.
export const poses = {
  idle: p => upper(p, { tilt: 0, eyes: 'open', mouth: 'smile' }),
  focus: p => upper(p, { tilt: 6, eyes: 'down', mouth: 'smile' }),
  // Arms stretch up behind the head, so they go first.
  break: p => upper(p, { tilt: -4, eyes: 'happy', mouth: 'yawn' },
    [-1, 1].map(s => arm(`M ${s * 20} -10 q ${s * 26} -24 ${s * (raised.x - 18)} ${raised.y + 12}`, p.shirt)
      + hand(s * raised.x, raised.y)).join('')),
  phone: p => upper(p, { tilt: 10, eyes: 'down', mouth: 'smile' })
    + arm(`M ${-p.dir * 18} -26 q ${-p.dir * 4} 24 ${p.dir * 22} 30`, p.shirt) + phone(p.dir) + hand(p.dir * 14, 6),
};

// The arm resting on the table, drawn after the table so it lies on top of it.
export const tableHands = {
  idle: p => tableArm(p, false),
  focus: p => tableArm(p, true),
};

function tableArm({ dir, shirt }, writing) {
  return `<g class="${writing ? 'writing' : ''}">${arm(`M ${dir * 18} -26 q ${dir * 14} 10 ${dir * 30} 40`, shirt)}
    ${hand(dir * 50, 20)}
    ${writing ? `<path d="M ${dir * 50} 20 l ${dir * 10} -14" stroke="#e7b14c" stroke-width="4" stroke-linecap="round"/>` : ''}</g>`;
}

// The waving arm, raised on the side away from the table.
function waveArm({ dir, shirt }) {
  const x = -dir * raised.x;
  return `<g class="wave-arm">${arm(`M ${-dir * 20} -10 q ${-dir * 26} -24 ${-dir * (raised.x - 2)} ${raised.y + 8}`, shirt)}
  <g transform="translate(${x},${raised.y})"><g class="wave-hand">${hand(0, 0, 7)}<text y="-14" font-size="20" text-anchor="middle">👋</text></g></g></g>`;
}
