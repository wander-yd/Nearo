// Each pose says where the head tilts, which face to show and where the arms go.
// Coordinates are relative to the lifted cushion origin; dir mirrors them per seat.
import { arm, hand, torso, backHair, head, eyes, mouths } from './parts.js';
import { body } from './layout.js';

// An arm from the shoulder on side s (1 or -1) to a hand at (x, y), bending
// through (cx, cy). The arm ends exactly at the hand's centre.
const S = body.shoulder;
const limb = (s, cx, cy, x, y, shirt) => arm(`M ${s * S.x} ${S.y} Q ${cx} ${cy} ${x} ${y}`, shirt);
const reach = (s, cx, cy, x, y, shirt) => limb(s, cx, cy, x, y, shirt) + hand(x, y);

const atHead = (tilt, inner) => `<g transform="translate(0,${body.headY}) rotate(${tilt})">${inner}</g>`;

// The upper body, back to front: hair, raised arms, torso, head. Raised arms sit
// over the hair but under the face. The waving arm is drawn in every pose that
// has a free hand, and CSS shows it only while data-wave is set.
// frontArms go over the torso but still under the head.
function upper(p, look, arms = waveArm(p), frontArms = '') {
  const tilt = look.tilt * p.dir;
  return atHead(tilt, backHair(p.hair, p.long)) + arms + torso(p.shirt) + frontArms + face(p, look);
}

const face = (p, look) => atHead(look.tilt * p.dir, head(eyes[look.eyes], mouths[look.mouth], p.hair, p.long));
const looks = {
  idle: { tilt: 0, eyes: 'open', mouth: 'smile' },
  focus: { tilt: 6, eyes: 'down', mouth: 'smile' },
};

// Both raised hands, stretching and waving, end at the same height.
const raised = { x: 48, y: body.raisedHandY };
const raisedArm = (s, shirt) => reach(s, s * 46, -28, s * raised.x, raised.y, shirt);

const phone = dir => `<rect x="${dir * 14 - 7}" y="-14" width="14" height="22" rx="3" fill="#2d2d38" stroke="#5a3a2a" stroke-width="3" stroke-linejoin="round"/>
  <rect x="${dir * 14 - 4}" y="-11" width="8" height="15" rx="1.5" fill="#a8dcff"/>`;

// Body poses, drawn behind the table.
export const poses = {
  idle: p => upper(p, looks.idle),
  focus: p => upper(p, looks.focus),
  break: p => upper(p, { tilt: -4, eyes: 'happy', mouth: 'yawn' },
    [-1, 1].map(s => raisedArm(s, p.shirt)).join('')),
  phone: p => upper(p, { tilt: 10, eyes: 'down', mouth: 'smile' }, waveArm(p),
    limb(-p.dir, -p.dir * 4, 12, p.dir * 14, 6, p.shirt) + phone(p.dir) + hand(p.dir * 14, 6)),
};

// The arm resting on the table, drawn after the table so it lies on top of it.
// The head is drawn again over it (it looks the same) so the arm stays under
// the face; the back hair is not, so the arm stays over the hair.
export const tableHands = {
  idle: p => tableArm(p, false) + face(p, looks.idle),
  focus: p => tableArm(p, true) + face(p, looks.focus),
};

function tableArm({ dir, shirt }, writing) {
  return `<g class="${writing ? 'writing' : ''}">${reach(dir, dir * 34, -10, dir * 50, 20, shirt)}
    ${writing ? `<path d="M ${dir * 50} 20 l ${dir * 10} -14" stroke="#e7b14c" stroke-width="4" stroke-linecap="round"/>` : ''}</g>`;
}

// The waving arm: the same arm as a stretch, on the side away from the table.
// Only the 👋 swings; the hand stays on the end of the arm.
function waveArm({ dir, shirt }) {
  return `<g class="wave-arm">${raisedArm(-dir, shirt)}
  <g transform="translate(${-dir * raised.x},${raised.y - 16})"><text class="wave-hand" font-size="20" text-anchor="middle">👋</text></g></g>`;
}
