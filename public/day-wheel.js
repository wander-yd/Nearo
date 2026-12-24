// The wheel behind the clock on the wall: today around two rings, like the
// Daywheel in Forma. The inner ring is midnight to noon, the outer one noon to midnight.
import { midnight, totals } from './day.js';

const SIZE = 540, C = SIZE / 2;
const RINGS = [{ r0: 82, r1: 148 }, { r0: 160, r1: 226 }];
const svgSpace = 'http://www.w3.org/2000/svg';

function svg(name, attributes, text) {
  const el = document.createElementNS(svgSpace, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (text !== undefined) el.textContent = text;
  return el;
}
const at = (r, hour) => {
  const a = hour / 6 * Math.PI - Math.PI / 2;
  return (C + r * Math.cos(a)).toFixed(2) + ' ' + (C + r * Math.sin(a)).toFixed(2);
};
// A piece of a ring from hour a to hour b on the clock face, with half of the gap at each end.
function piece({ r0, r1 }, a, b, gap = 1.5) {
  const cut = r => Math.min(gap / r * 6 / Math.PI, (b - a) / 3), big = b - a > 6 ? 1 : 0;
  return `M${at(r1, a + cut(r1))}A${r1} ${r1} 0 ${big} 1 ${at(r1, b - cut(r1))}L${at(r0, b - cut(r0))}A${r0} ${r0} 0 ${big} 0 ${at(r0, a + cut(r0))}Z`;
}

// Where a span lies on the wheel: a span over noon is one piece on each ring.
// Read off the clock, so a day with 23 or 25 hours still puts every hour in its place.
export function onRings(start, end) {
  const noon = midnight(start, 12);
  const hour = time => { const d = new Date(time); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
  const parts = [];
  if (start < noon) parts.push({ ring: 0, a: hour(start), b: end >= noon ? 12 : hour(end) });
  if (end > noon) parts.push({ ring: 1, a: Math.max(0, hour(start) - 12), b: end >= midnight(start, 24) ? 12 : hour(end) - 12 });
  return parts.filter(({ a, b }) => b > a);
}

// panel: the day panel in index.html. t gives a text, describe(kind) its { label, emoji, colour, order }, length(ms) a readable duration.
export function createDayWheel(panel, { t, language, today, describe, length }) {
  const part = name => panel.querySelector('.' + name);
  const wheel = part('day-wheel');
  const time = ms => new Date(ms).toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  let picked = null, drawn = 0; // the piece shown in the middle; the minute it was last drawn

  function centre(face, span) {
    face.querySelector('.day-centre')?.remove();
    const g = svg('g', { class: 'day-centre', 'text-anchor': 'middle' });
    if (span) {
      const { emoji } = describe(span[0]);
      g.append(svg('text', { x: C, y: C - 18, 'font-size': 26 }, emoji),
        svg('text', { x: C, y: C + 12, 'font-size': 20, 'font-weight': 700 }, length(span[2] - span[1])),
        svg('text', { x: C, y: C + 36, 'font-size': 17, class: 'day-quiet' }, time(span[1]) + '–' + time(span[2])));
    } else g.append(svg('text', { x: C, y: C + 11, 'font-size': 32, 'font-weight': 700 }, time(Date.now())));
    face.append(g);
  }

  function drawWheel(spans, now) {
    const face = svg('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, role: 'group', 'aria-label': t('dayWheel') });
    face.append(svg('circle', { cx: C, cy: C, r: 238, class: 'day-face' }));
    for (const ring of RINGS) for (let h = 0; h < 12; h++) face.append(svg('path', { d: piece(ring, h, h + 1, 2.5), class: 'day-hour' }));
    for (const span of spans) {
      const { colour, emoji, label } = describe(span[0]);
      const say = [label, length(span[2] - span[1]), time(span[1]) + '–' + time(span[2])].join(', ');
      onRings(span[1], span[2]).forEach(({ ring, a, b }, i) => {
        const path = svg('path', { d: piece(RINGS[ring], a, b), fill: colour, class: 'day-piece', ...(i ? {} : { tabindex: 0, role: 'img', 'aria-label': say }) });
        const show = () => { picked = span; centre(face, span); };
        for (const name of ['pointerenter', 'click', 'focus']) path.addEventListener(name, show);
        for (const name of ['pointerleave', 'blur']) path.addEventListener(name, event => {
          if (event.pointerType === 'touch') return; // a tapped piece stays until the next tap
          picked = null; centre(face, null);
        });
        face.append(path);
        const { r0, r1 } = RINGS[ring], middle = (r0 + r1) / 2;
        if ((b - a) / 6 * Math.PI * middle > 34) {
          const [x, y] = at(middle, (a + b) / 2).split(' ');
          face.append(svg('text', { x, y, 'font-size': 24, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'day-emoji', 'aria-hidden': true }, emoji));
        }
      });
    }
    for (const h of [0, 3, 6, 9]) {
      face.append(svg('path', { d: `M${at(76, h)}L${at(232, h)}`, class: 'day-line' }));
      const [x, y] = at(254, h).split(' '), [ix, iy] = at(154, h).split(' ');
      const text = { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'aria-hidden': true };
      face.append(svg('text', { x, y, 'font-size': 20, class: 'day-number', ...text }, h + 12), svg('text', { x: ix, y: iy, 'font-size': 17, class: 'day-number day-inner', ...text }, h));
    }
    const date = new Date(now), hour = date.getHours() + date.getMinutes() / 60, { r0, r1 } = RINGS[hour < 12 ? 0 : 1];
    face.append(svg('path', { d: `M${at(r0 - 5, hour % 12)}L${at(r1 + 5, hour % 12)}`, class: 'day-now' }));
    centre(face, null);
    wheel.replaceChildren(face);
  }

  function draw() {
    const now = Date.now(), spans = today();
    picked = null;
    drawn = Math.floor(now / 60_000);
    part('day-title').textContent = t('dayTitle', new Date(now).toLocaleDateString(language(), { month: 'long', day: 'numeric', weekday: 'short' }));
    const rows = [...totals(spans)].map(([kind, ms]) => ({ ...describe(kind), ms })).filter(({ ms }) => ms >= 60_000).sort((a, b) => a.order - b.order || b.ms - a.ms);
    part('day-empty').textContent = rows.length ? '' : t('dayEmpty');
    part('day-list').replaceChildren(...rows.map(({ label, emoji, colour, ms }) => {
      const row = document.createElement('li'), dot = document.createElement('i'), name = document.createElement('span'), value = document.createElement('strong');
      dot.style.background = colour;
      name.textContent = emoji + ' ' + label;
      value.textContent = length(ms);
      row.append(dot, name, value);
      return row;
    }));
    drawWheel(spans, now);
  }

  return {
    draw,
    // Called often: follows the clock while someone looks at it, but not while they read one piece.
    keepUp() { if (!panel.hidden && !picked && Math.floor(Date.now() / 60_000) !== drawn) draw(); },
  };
}
