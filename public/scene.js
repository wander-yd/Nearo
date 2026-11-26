// The shared room, drawn as one SVG. Every pose is drawn up front and CSS picks
// which one shows, so the app only flips data attributes:
//   svg[data-time=day|evening|night], svg[data-lamp=on|off]
//   #seatN-scene[data-state=idle|focus|break|phone|away] plus [data-wave] / [data-heart]

const ink = '#5a3a2a';
const line = `stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const skin = '#f6d2b8';

// Floor point: a runs toward the left corner, b toward the right corner, h is height.
const F = (a, b, h = 0) => [400 - 300 * a + 300 * b, 300 + 150 * a + 150 * b - h];
const RW = (u, v) => [400 + 300 * u, 300 + 150 * u - 240 * v];
const LW = (u, v) => [100 + 300 * u, 450 - 150 * u - 240 * v];
const pt = p => p.map(v => v.toFixed(1)).join(',');
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(pt).join(' ')}" fill="${fill}" ${extra}/>`;

// Where each seat sits, and the two camera framings.
export const seatSpots = [F(.56, .27), F(.27, .56)];
export const views = { full: [80, 40, 640, 610], close: [228, 226, 344, 304] };

function box(a0, a1, b0, b1, h0, h1, top, left, right) {
  return poly([F(a0, b1, h0), F(a1, b1, h0), F(a1, b1, h1), F(a0, b1, h1)], right, line)
    + poly([F(a1, b0, h0), F(a1, b1, h0), F(a1, b1, h1), F(a1, b0, h1)], left, line)
    + poly([F(a0, b0, h1), F(a1, b0, h1), F(a1, b1, h1), F(a0, b1, h1)], top, line);
}

// Long hair hangs behind the body, so it is drawn before the torso.
const backHair = (hair, long) => long
  ? `<path d="M -38 -6 q -4 46 4 64 l 68 0 q 8 -18 4 -64 z" fill="${hair}" ${line}/>` : '';

function head(dir, eyes, mouth, hair, long) {
  const fringe = long
    ? `<path d="M -40 2 q 2 -46 40 -46 q 38 0 40 46 q -14 -22 -30 -24 q -6 10 -14 10 q 2 -6 0 -10 q -22 2 -36 24 z" fill="${hair}" ${line}/>`
    : `<path d="M -39 4 q -2 -48 39 -48 q 41 0 39 48 q -10 -16 -20 -20 q -2 8 -10 12 q 0 -8 -4 -14 q -14 10 -30 8 q -6 6 -14 14 z" fill="${hair}" ${line}/>`;
  return `<circle cx="0" cy="0" r="38" fill="${skin}" ${line}/>
    <ellipse cx="-20" cy="14" rx="6" ry="4" fill="#f2a7a0" opacity=".7"/>
    <ellipse cx="20" cy="14" rx="6" ry="4" fill="#f2a7a0" opacity=".7"/>${eyes}${mouth}${fringe}`;
}

const openEyes = `<ellipse cx="-10" cy="6" rx="4" ry="5" fill="${ink}"/><ellipse cx="10" cy="6" rx="4" ry="5" fill="${ink}"/>
  <circle cx="-8.5" cy="4" r="1.5" fill="#fff"/><circle cx="11.5" cy="4" r="1.5" fill="#fff"/>`;
const downEyes = `<path d="M -15 8 q 5 3 10 0 M 5 8 q 5 3 10 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
const happyEyes = `<path d="M -16 4 q 6 -6 12 0 M 4 4 q 6 -6 12 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
const smile = `<path d="M -4 17 q 4 4 8 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`;
const yawn = `<ellipse cx="0" cy="18" rx="4" ry="5" fill="#b4544c"/>`;

// One pose of one person, drawn around (0,0) at the cushion.
function pose(state, dir, shirt, hair, long) {
  const torso = `<path d="M -24 0 q 0 -36 24 -38 q 24 2 24 38 z" fill="${shirt}" ${line}/>`;
  const sleeve = (d, w = 12) => `<path d="${d}" fill="none" stroke="${shirt}" stroke-width="${w}" stroke-linecap="round"/>`;
  const hand = (x, y) => `<circle cx="${x}" cy="${y}" r="6.5" fill="${skin}" ${line}/>`;
  const at = (tilt, inner) => `<g transform="translate(0,-62) rotate(${tilt})">${inner}</g>`;
  const back = tilt => at(tilt, backHair(hair, long));
  if (state === 'break') {
    return sleeve('M -20 -10 q -26 -24 -30 -62') + sleeve('M 20 -10 q 26 -24 30 -62')
      + hand(-48, -74) + hand(48, -74) + back(-dir * 4) + torso + at(-dir * 4, head(dir, happyEyes, yawn, hair, long));
  }
  if (state === 'phone') {
    return back(dir * 10) + torso + at(dir * 10, head(dir, downEyes, smile, hair, long))
      + sleeve(`M ${-dir * 18} -26 q ${-dir * 4} 24 ${dir * 22} 30`)
      + `<rect x="${dir * 14 - 7}" y="-14" width="14" height="22" rx="3" fill="#2d2d38" ${line}/>
         <rect x="${dir * 14 - 4}" y="-11" width="8" height="15" rx="1.5" fill="#a8dcff"/>` + hand(dir * 14, 6);
  }
  const writing = state === 'focus';
  const tilt = writing ? dir * 6 : 0;
  return back(tilt) + torso + at(tilt, head(dir, writing ? downEyes : openEyes, smile, hair, long));
}

// The arm and hand resting on the table, drawn after the table so they sit on top of it.
function hands(state, dir, shirt) {
  const writing = state === 'focus';
  return `<g class="${writing ? 'writing' : ''}">
    <path d="M ${dir * 18} -26 q ${dir * 14} 10 ${dir * 30} 40" fill="none" stroke="${shirt}" stroke-width="12" stroke-linecap="round"/>
    <circle cx="${dir * 50}" cy="20" r="6.5" fill="${skin}" ${line}/>
    ${writing ? `<path d="M ${dir * 50} 20 l ${dir * 10} -14" stroke="#e7b14c" stroke-width="4" stroke-linecap="round"/>` : ''}</g>`;
}

function personHands(index, shirt) {
  const [x, y] = seatSpots[index];
  const dir = index === 0 ? 1 : -1;
  const poses = ['idle', 'focus'].map(state =>
    `<g class="pose pose-${state}"><g transform="translate(0,-6)">${hands(state, dir, shirt)}</g></g>`).join('');
  return `<g id="seat${index}-hands" class="person person-hands" data-state="idle" transform="translate(${x},${y})">${poses}</g>`;
}

function person(index, shirt, hair, long) {
  const [x, y] = seatSpots[index];
  const dir = index === 0 ? 1 : -1;
  const poses = ['idle', 'focus', 'break', 'phone'].map(state =>
    `<g class="pose pose-${state}"><g transform="translate(0,-6)">${pose(state, dir, shirt, hair, long)}</g></g>`).join('');
  return `<g id="seat${index}-scene" class="person" data-state="idle" transform="translate(${x},${y})">
    <ellipse cx="0" cy="8" rx="40" ry="16" fill="#c9d98f" ${line}/>
    <ellipse cx="0" cy="2" rx="36" ry="13" fill="#c9d98f"/>
    <g class="pose pose-away"><g transform="translate(${dir * 26},-6)">
      <rect x="-9" y="-14" width="18" height="16" rx="4" fill="#f4efe0" ${line}/>
      <path class="steam" d="M -6 -22 q 3 -6 0 -10 M 2 -22 q 3 -6 0 -10" fill="none" stroke="#b9a58f" stroke-width="2" stroke-linecap="round"/></g></g>
    ${poses}
    <g class="wave-arm"><path d="M ${-dir * 22} -16 q ${-dir * 22} -14 ${-dir * 26} -46" fill="none" stroke="${shirt}" stroke-width="12" stroke-linecap="round"/>
      <g transform="translate(${-dir * 48},-66)"><g class="wave-hand"><circle r="7" fill="${skin}" ${line}/><text y="-14" font-size="20" text-anchor="middle">👋</text></g></g></g>
    <g class="bubble" transform="translate(0,-150)">
      <rect x="-24" y="-24" width="48" height="40" rx="18" fill="#fffaf0" ${line}/>
      <path d="M -6 15 l 6 10 l 6 -10" fill="#fffaf0" ${line}/>
      <rect x="-8" y="12" width="16" height="6" fill="#fffaf0"/>
      <text class="bubble-emoji" x="0" y="5" font-size="22" text-anchor="middle" dominant-baseline="middle">🙂</text>
    </g>
    <g class="heart" transform="translate(${dir * 30},-150)"><text font-size="26" text-anchor="middle">❤️</text></g>
    <rect class="hit" x="-50" y="-170" width="100" height="190" fill="transparent"/>
  </g>`;
}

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
${person(0, '#8fb06a', '#5b3b2e', false)}
${person(1, '#b48aa8', '#4a2f28', true)}
${box(.48, .74, .48, .74, 0, 30, '#c78e5b', '#a8703f', '#b67d4b')}
${personHands(0, '#8fb06a')}
${personHands(1, '#b48aa8')}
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
