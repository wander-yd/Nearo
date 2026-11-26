// The little cat that keeps you company when your friend is not here. It sits
// on the empty cushion and follows your own state: sitting while you are
// around, curled up asleep while you focus, playing with yarn on a break.
// Drawn around (0,0) at the cushion, like a person; dir points at the table.
import { ink, line } from './geometry.js';

const fur = '#f0b46a';
const light = '#fbe3c0';
const pink = '#f2a7a0';

const outlined = (d, colour, width) =>
  `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width + 6}" stroke-linecap="round"/>`
  + `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;

const ears = `<path d="M -17 -7 L -19 -27 L -5 -15 Z M 17 -7 L 19 -27 L 5 -15 Z" fill="${fur}" ${line}/>
  <path d="M -15 -11 L -16 -21 L -9 -15 Z M 15 -11 L 16 -21 L 9 -15 Z" fill="${pink}"/>`;
const whiskers = `<path d="M -10 5 l -12 -2 M -10 8 l -12 2 M 10 5 l 12 -2 M 10 8 l 12 2" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" opacity=".6"/>`;
const nose = `<path d="M -2.5 2 l 5 0 l -2.5 3 z" fill="#c9655a"/>
  <path d="M 0 5 q -3 4 -6 1 M 0 5 q 3 4 6 1" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`;
const openEyes = `<g class="pet-eyes"><ellipse cx="-7" cy="-2" rx="2.8" ry="3.6" fill="${ink}"/><ellipse cx="7" cy="-2" rx="2.8" ry="3.6" fill="${ink}"/></g>`;
const sleepyEyes = `<path d="M -10 -1 q 3 3 6 0 M 4 -1 q 3 3 6 0" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;

const catHead = eyes => `${ears}<ellipse cx="0" cy="0" rx="20" ry="17" fill="${fur}" ${line}/>
  <ellipse cx="-11" cy="6" rx="4" ry="2.6" fill="${pink}" opacity=".6"/><ellipse cx="11" cy="6" rx="4" ry="2.6" fill="${pink}" opacity=".6"/>
  ${eyes}${nose}${whiskers}`;

// Sitting up, tail swaying, blinking now and then.
const sitting = (dir, paw = '') => `
  <g class="pet-tail">${outlined(`M ${-dir * 14} -4 q ${-dir * 26} -2 ${-dir * 20} -30`, fur, 7)}</g>
  <path d="M -18 0 q -5 -34 18 -36 q 23 2 18 36 z" fill="${fur}" ${line}/>
  <ellipse cx="0" cy="-12" rx="9" ry="12" fill="${light}"/>
  <ellipse cx="-8" cy="0" rx="6" ry="3.5" fill="${fur}" ${line}/>
  ${paw || `<ellipse cx="8" cy="0" rx="6" ry="3.5" fill="${fur}" ${line}/>`}
  <g transform="translate(0,-44)">${catHead(openEyes)}</g>`;

// Curled up asleep, a little z floating up.
const sleeping = dir => `
  <path d="M -28 2 q -2 -26 26 -26 q 28 0 28 26 z" fill="${fur}" ${line}/>
  <path d="M -20 -6 q 4 -8 12 -8 M -6 -16 q 6 -4 12 -2" fill="none" stroke="#d99a52" stroke-width="3" stroke-linecap="round"/>
  ${outlined(`M ${-dir * 26} 0 q ${dir * 6} 10 ${dir * 30} 4`, fur, 7)}
  <g transform="translate(${dir * 16},-12) rotate(${dir * 8})">${catHead(sleepyEyes)}</g>
  <text class="pet-z" x="${-dir * 10}" y="-34" font-size="16" text-anchor="middle">💤</text>`;

// Playing: one paw up at a ball of yarn by the table.
const playing = dir => `
  <g transform="translate(${dir * 30},-4)"><g class="pet-yarn">
    <circle r="8" fill="#d98ba0" ${line}/>
    <path d="M -6 -3 q 6 -4 12 2 M -5 3 q 5 -4 10 2" fill="none" stroke="#b9677f" stroke-width="1.5"/>
  </g></g>
  ${sitting(dir, `<g class="pet-paw"><ellipse cx="${dir * 16}" cy="-14" rx="6" ry="4" fill="${fur}" ${line}/></g>`)}`;

export const pet = dir => `<g class="pet">
  <g class="pet-idle">${sitting(dir)}</g>
  <g class="pet-focus">${sleeping(dir)}</g>
  <g class="pet-break">${playing(dir)}</g>
</g>`;
