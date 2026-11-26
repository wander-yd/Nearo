// The shared room, drawn as one SVG. Every pose is drawn up front and CSS picks
// which one shows, so the app only flips data attributes:
//   svg[data-time=day|evening|night], svg[data-lamp=on|off]
//   #seatN-scene[data-state=idle|focus|break|phone|away] plus [data-wave] / [data-heart]
//
// The pieces live in ./scene/: geometry (drawing helpers), layout (where things
// are), parts (body parts), poses, props and person. This file lays out the room.
import { ink, line, F, RW, LW, pt, poly, box } from './scene/geometry.js';
import { table, seats, views } from './scene/layout.js';
import { person, personHands } from './scene/person.js';
import { cup } from './scene/props.js';

export { seatSpots, views, shirts, seats as seatDefaults } from './scene/layout.js';

export function sceneMarkup() {
  const glow = 'url(#scene-glow)';
  const [lampX, lampY] = F(.55, .52, 30);
  const [lanX, lanY] = F(.14, .86);
  return `<svg class="room-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${views.full.join(' ')}" data-time="day" data-lamp="off" translate="no">
<defs>
  <linearGradient id="sky-day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe3f0"/><stop offset="1" stop-color="#eaf6f2"/></linearGradient>
  <linearGradient id="sky-evening" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3a65a"/><stop offset="1" stop-color="#fbd98a"/></linearGradient>
  <linearGradient id="sky-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f2a4a"/><stop offset="1" stop-color="#3b4670"/></linearGradient>
  <radialGradient id="scene-glow"><stop offset="0" stop-color="#ffd27a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
  <pattern id="bamboo" width="34" height="40" patternUnits="userSpaceOnUse" patternTransform="skewY(-26.57)">
    <rect width="34" height="40" fill="#9cc07a"/><rect x="2" width="14" height="40" fill="#b5d18e"/><rect x="18" width="14" height="40" fill="#a9ca84"/>
    <rect x="2" y="18" width="14" height="3" fill="#86ab63"/><rect x="18" y="30" width="14" height="3" fill="#86ab63"/>
  </pattern>
  <pattern id="planks" width="60" height="30" patternUnits="userSpaceOnUse" patternTransform="matrix(1 .5 -1 .5 0 0)">
    <rect width="60" height="30" fill="#d9a46c"/><rect y="14" width="60" height="2" fill="#c38d58"/><rect x="40" width="2" height="15" fill="#c38d58"/><rect x="12" y="15" width="2" height="15" fill="#c38d58"/>
  </pattern>
  <clipPath id="win">${poly([RW(.38, .38), RW(.78, .38), RW(.78, .82), RW(.38, .82)], '#000')}</clipPath>
</defs>
${poly([[100, 450], [400, 600], [700, 450], [700, 478], [400, 628], [100, 478]], '#f6ecd6', line)}
${poly([[400, 300], [100, 450], [400, 600], [700, 450]], 'url(#planks)', line)}
${poly([F(.42, .42), F(.92, .42), F(.92, .92), F(.42, .92)], '#c9d98f', 'opacity=".55"')}
${poly([[100, 450], [400, 300], [400, 60], [100, 210]], 'url(#bamboo)', line)}
${poly([LW(0, 0), LW(1, 0), LW(1, .1), LW(0, .1)], '#7a5236', line)}
${poly([LW(.5, .38), LW(.7, .38), LW(.7, .86), LW(.5, .86)], '#f7f0de', line)}
${poly([LW(.53, .48), LW(.67, .48), LW(.67, .78), LW(.53, .78)], '#e7efd2')}
<path d="M ${pt(LW(.56, .5))} q 10 -20 6 -40 M ${pt(LW(.6, .56))} l 10 -12 M ${pt(LW(.6, .66))} l -8 -8" fill="none" stroke="#7fa35d" stroke-width="3" stroke-linecap="round"/>
${poly([LW(.48, .86), LW(.72, .86), LW(.72, .89), LW(.48, .89)], '#7a5236', line)}
${poly([[400, 300], [700, 450], [700, 210], [400, 60]], '#f6edd5', line)}
${poly([RW(0, 0), RW(1, 0), RW(1, .1), RW(0, .1)], '#7a5236', line)}
<g clip-path="url(#win)">
  <g class="sky sky-day"><rect x="480" y="120" width="260" height="260" fill="url(#sky-day)"/><circle cx="${RW(.66, .72)[0]}" cy="${RW(.66, .72)[1]}" r="14" fill="#fff8d6"/></g>
  <g class="sky sky-evening"><rect x="480" y="120" width="260" height="260" fill="url(#sky-evening)"/><circle cx="${RW(.62, .5)[0]}" cy="${RW(.62, .5)[1]}" r="18" fill="#ffe3a0"/></g>
  <g class="sky sky-night"><rect x="480" y="120" width="260" height="260" fill="url(#sky-night)"/><circle cx="${RW(.68, .74)[0]}" cy="${RW(.68, .74)[1]}" r="13" fill="#fff6c8"/>
    <circle cx="${RW(.48, .7)[0]}" cy="${RW(.48, .7)[1]}" r="2" fill="#fff"/><circle cx="${RW(.58, .78)[0]}" cy="${RW(.58, .78)[1]}" r="1.5" fill="#fff"/></g>
  <path d="M ${pt(RW(.38, .38))} q 30 -40 70 -30 q 30 -30 60 0 l 0 60 z" fill="#8fb86f" opacity=".8"/>
</g>
${poly([RW(.38, .38), RW(.78, .38), RW(.78, .82), RW(.38, .82)], 'none', line + ' stroke-width="5"')}
<path d="M ${pt(RW(.58, .38))} L ${pt(RW(.58, .82))} M ${pt(RW(.38, .6))} L ${pt(RW(.78, .6))}" ${line} stroke-width="4"/>
${poly([RW(.35, .35), RW(.81, .35), RW(.81, .38), RW(.35, .38)], '#c98f5c', line)}
<g class="floor-light">${poly([F(.12, .48), F(.30, .48), F(.30, .78), F(.12, .78)], '#fff3c4', 'opacity=".35"')}</g>
<g transform="translate(${pt(F(.86, .12))})">
  <g stroke="#6f9a4e" stroke-width="6" stroke-linecap="round"><path d="M -8 -40 l 0 -120"/><path d="M 6 -40 l 2 -96"/><path d="M -1 -40 l -10 -74"/></g>
  <g stroke="#5c8440" stroke-width="2"><path d="M -12 -70 l 8 0 M -12 -100 l 8 0 M -12 -130 l 8 0 M 3 -75 l 8 0 M 4 -110 l 8 0"/></g>
  <g fill="#9ccb6c" ${line} stroke-width="2">
    <path d="M -8 -158 q -10 -16 -30 -18 q 10 14 30 18"/><path d="M -8 -156 q 4 -20 20 -28 q -2 18 -20 28"/>
    <path d="M -8 -128 q -16 -6 -34 2 q 16 8 34 -2"/><path d="M 8 -134 q 12 -14 32 -12 q -12 14 -32 12"/>
    <path d="M 8 -104 q 18 -2 30 10 q -18 2 -30 -10"/><path d="M -10 -110 q -18 -14 -36 -8 q 16 12 36 8"/>
    <path d="M -10 -86 q -14 6 -24 22 q 16 -4 24 -22"/></g>
  <path d="M -22 -40 l 44 0 l -6 38 l -32 0 z" fill="#eadfc6" ${line}/>
</g>
<g transform="translate(${lanX},${lanY})">
  <circle class="glow" cx="0" cy="-50" r="70" fill="${glow}"/>
  <path d="M -14 -82 l 28 0 l 4 10 l -36 0 z" fill="#7a5236" ${line}/>
  <rect class="lamp-shade" x="-16" y="-72" width="32" height="50" rx="6" ${line}/>
  <path d="M -16 -55 l 32 0 M -16 -40 l 32 0" stroke="${ink}" stroke-width="2" opacity=".5"/>
  <path d="M -10 -22 l 20 0 l 6 18 l -32 0 z" fill="#7a5236" ${line}/>
</g>
${person(0)}
${person(1)}
${box(table.a0, table.a1, table.b0, table.b1, 0, table.height, '#c78e5b', '#a8703f', '#b67d4b')}
${seats.map(s => cup(s.cup)).join('')}
${personHands(0)}
${personHands(1)}
<g transform="translate(${lampX},${lampY})">
  <circle class="glow" cx="0" cy="-26" r="56" fill="${glow}"/>
  <path d="M -4 0 l 8 0 l 0 -24 l -8 0 z" fill="#7a5236" ${line}/>
  <path class="lamp-shade" d="M -16 -24 l 32 0 l -8 -18 l -16 0 z" ${line}/>
</g>
<g transform="translate(${pt(F(.66, .64, 30))})">
  <ellipse cx="0" cy="-10" rx="16" ry="13" fill="#bcd8a8" ${line}/><path d="M 14 -14 q 12 -4 12 6" fill="none" ${line}/>
  <rect x="-5" y="-27" width="10" height="5" rx="2" fill="#9cc07a" ${line}/>
  <ellipse cx="-26" cy="4" rx="7" ry="5" fill="#f4efe0" ${line}/><ellipse cx="26" cy="4" rx="7" ry="5" fill="#f4efe0" ${line}/>
</g>
<g transform="translate(${pt(F(.54, .68, 30))})"><path d="M -18 0 l 18 -9 l 18 9 l -18 9 z" fill="#f7f1e3" ${line}/><path d="M 0 -9 l 0 18" stroke="${ink}" stroke-width="1.5"/></g>
<g transform="translate(${pt(F(.68, .52, 30))})"><path d="M -18 0 l 18 -9 l 18 9 l -18 9 z" fill="#f7f1e3" ${line}/><path d="M 0 -9 l 0 18" stroke="${ink}" stroke-width="1.5"/></g>
<polygon class="shade" points="100,210 400,60 700,210 700,478 400,628 100,478"/>
<circle class="glow night-glow" cx="${lampX}" cy="${lampY - 30}" r="170" fill="${glow}"/>
<circle class="glow night-glow" cx="${lanX}" cy="${lanY - 50}" r="90" fill="${glow}"/>
<polygon points="100,210 400,60 700,210 700,478 400,628 100,478" fill="none" stroke="#fffaf0" stroke-width="14" stroke-linejoin="round"/>
</svg>`;
}
