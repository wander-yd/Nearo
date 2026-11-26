// Body parts. Each is drawn around its own origin and knows nothing about seats.
import { ink, skin, line } from './geometry.js';

// An arm is a sleeve-coloured stroke over a thicker ink stroke, so it gets the
// same outline as the body.
export const arm = (d, shirt, w = 12) =>
  `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w + 6}" stroke-linecap="round" stroke-linejoin="round"/>`
  + `<path d="${d}" fill="none" style="stroke:${shirt}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const hand = (x, y, r = 6.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${skin}" ${line}/>`;

// Colours go in style="" so they can be CSS variables (var(--shirt)).
export const torso = shirt => `<path d="M -24 0 q 0 -36 24 -38 q 24 2 24 38 z" style="fill:${shirt}" ${line}/>`;

// Both hairstyles are drawn; CSS shows the one named by the seat's data-hair.
// Long hair hangs behind the body, so it is drawn before the torso.
export const backHair = hair =>
  `<path class="hair-long" d="M -38 -6 q -4 46 4 64 l 68 0 q 8 -18 4 -64 z" fill="${hair}" ${line}/>`;

export const eyes = {
  open: `<ellipse cx="-10" cy="6" rx="4" ry="5" fill="${ink}"/><ellipse cx="10" cy="6" rx="4" ry="5" fill="${ink}"/>
  <circle cx="-8.5" cy="4" r="1.5" fill="#fff"/><circle cx="11.5" cy="4" r="1.5" fill="#fff"/>`,
  down: `<path d="M -15 8 q 5 3 10 0 M 5 8 q 5 3 10 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
  happy: `<path d="M -16 4 q 6 -6 12 0 M 4 4 q 6 -6 12 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
};

export const mouths = {
  smile: `<path d="M -4 17 q 4 4 8 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`,
  yawn: `<ellipse cx="0" cy="18" rx="4" ry="5" fill="#b4544c"/>`,
};

export function head(eyesSvg, mouthSvg, hair) {
  const fringe = `<path class="hair-long" d="M -40 2 q 2 -46 40 -46 q 38 0 40 46 q -14 -22 -30 -24 q -6 10 -14 10 q 2 -6 0 -10 q -22 2 -36 24 z" fill="${hair}" ${line}/>`
    + `<path class="hair-short" d="M -39 4 q -2 -48 39 -48 q 41 0 39 48 q -10 -16 -20 -20 q -2 8 -10 12 q 0 -8 -4 -14 q -14 10 -30 8 q -6 6 -14 14 z" fill="${hair}" ${line}/>`;
  return `<circle cx="0" cy="0" r="38" fill="${skin}" ${line}/>
    <ellipse cx="-20" cy="14" rx="6" ry="4" fill="#f2a7a0" opacity=".7"/>
    <ellipse cx="20" cy="14" rx="6" ry="4" fill="#f2a7a0" opacity=".7"/>${eyesSvg}${mouthSvg}${fringe}`;
}
