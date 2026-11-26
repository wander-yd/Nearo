// Each pose says where the head tilts, which face to show and where the arms go.
// Coordinates are relative to the lifted cushion origin; dir mirrors them per seat.
import { arm, hand, torso, backHair, head, eyes, mouths } from './parts.js';
import { body } from './layout.js';

const atHead = (tilt, inner) => `<g transform="translate(0,${body.headY}) rotate(${tilt})">${inner}</g>`;

// The upper body: hair behind, torso, then the head on top.
function upper(p, look) {
  const tilt = look.tilt * p.dir;
  return atHead(tilt, backHair(p.hair, p.long)) + torso(p.shirt)
    + atHead(tilt, head(eyes[look.eyes], mouths[look.mouth], p.hair, p.long));
}

const phone = dir => `<rect x="${dir * 14 - 7}" y="-14" width="14" height="22" rx="3" fill="#2d2d38" stroke="#5a3a2a" stroke-width="3" stroke-linejoin="round"/>
  <rect x="${dir * 14 - 4}" y="-11" width="8" height="15" rx="1.5" fill="#a8dcff"/>`;

// Body poses, drawn behind the table.
export const poses = {
  idle: p => upper(p, { tilt: 0, eyes: 'open', mouth: 'smile' }),
  focus: p => upper(p, { tilt: 6, eyes: 'down', mouth: 'smile' }),
  // Arms stretch up behind the head, so they go first.
  break: p => arm('M -20 -10 q -26 -24 -30 -62', p.shirt) + arm('M 20 -10 q 26 -24 30 -62', p.shirt)
    + hand(-48, -74) + hand(48, -74) + upper(p, { tilt: -4, eyes: 'happy', mouth: 'yawn' }),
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

// The waving arm, shown on top of any pose while data-wave is set.
export const waveArm = ({ dir, shirt }) => `<g class="wave-arm">${arm(`M ${-dir * 22} -16 q ${-dir * 22} -14 ${-dir * 26} -46`, shirt)}
  <g transform="translate(${-dir * 48},-66)"><g class="wave-hand">${hand(0, 0, 7)}<text y="-14" font-size="20" text-anchor="middle">👋</text></g></g></g>`;
