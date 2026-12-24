// Behind the clock on the wall: the time that just went by, in one of three views.
// clock: a wooden clock like the one on the wall, with the last 12 hours around its rim.
// rings: Forma's sun and night clocks. 6 to 18 inside with noon on top, 18 to 6 outside with midnight on top; 24 hours.
// bars: one bar per kind over 24 hours.
import { since, totals } from './day.js';

export const dayViews = { clock: 12, rings: 24, bars: 24 }; // hours each one looks back
const hour = 60 * 60_000, shortBreak = 10 * 60_000, touching = 60_000;
const C = 250, TURN = Math.PI / 6; // the middle of the 500 by 500 drawing; the angle of an hour
const RIM = [152, 208], RINGS = [[92, 146], [156, 214]];
const svgSpace = 'http://www.w3.org/2000/svg';

function svg(name, attributes = {}, text) {
  const el = document.createElementNS(svgSpace, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (text !== undefined) el.textContent = text;
  return el;
}
const polar = (r, a) => [C + r * Math.sin(a), C - r * Math.cos(a)].map(n => n.toFixed(1));
const at = (r, a) => polar(r, a).join(' ');
const line = (r0, r1, a) => `M${at(r0, a)}L${at(r1, a)}`;
// A piece of a ring from angle a to angle b, with half of the gap at each end.
function piece([r0, r1], a, b, gap = 1.6) {
  const cut = r => Math.min(gap / r, (b - a) / 3), big = b - a > Math.PI ? 1 : 0;
  return `M${at(r1, a + cut(r1))}A${r1} ${r1} 0 ${big} 1 ${at(r1, b - cut(r1))}L${at(r0, b - cut(r0))}A${r0} ${r0} 0 ${big} 0 ${at(r0, a + cut(r0))}Z`;
}
function angle(time) {
  const date = new Date(time);
  return (date.getHours() % 12 + date.getMinutes() / 60 + date.getSeconds() / 3600) * TURN;
}

// 85 minutes is 1:25.
const short = ms => Math.floor(ms / hour) + ':' + String(Math.floor(ms / 60_000) % 60).padStart(2, '0');

// For the drawing only: a break of 10 minutes or less inside one thing joins it, or the clock
// would be full of slivers. The totals keep the real minutes.
export function calm(spans) {
  const result = [];
  for (const span of spans) {
    const pause = result.at(-1), first = result.at(-2);
    if (first?.[0] === span[0] && pause[2] - pause[1] <= shortBreak && pause[1] - first[2] < touching && span[1] - pause[2] < touching) {
      result.pop();
      first[2] = span[2];
    } else result.push([...span]);
  }
  return result;
}

// The parts of a span on the two rings: 0 is the day (6 to 18), 1 the night.
export function onRings(start, end) {
  const parts = [];
  while (start < end) {
    const date = new Date(start), h = date.getHours(), night = h < 6 || h >= 18;
    const turn = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h < 6 ? 6 : h < 18 ? 18 : 30).getTime();
    parts.push({ ring: night ? 1 : 0, start, end: Math.min(end, turn) });
    start = turn;
  }
  return parts;
}

const rays = Array.from({ length: 8 }, (_, i) => { const x = Math.cos(i * Math.PI / 4), y = Math.sin(i * Math.PI / 4); return `M${(11.6 * x).toFixed(1)} ${(11.6 * y).toFixed(1)}L${(16 * x).toFixed(1)} ${(16 * y).toFixed(1)}`; }).join('');

// panel: the day panel in index.html. t gives a text, recent() the spans that are kept, describe(kind) its
// { label, emoji, colour }, length(ms) a readable duration. view is the one to start with; onView hears of another.
export function createDayWheel(panel, { t, language, recent, describe, length, view, onView }) {
  const part = name => panel.querySelector('.' + name);
  const wheel = part('day-wheel'), list = part('day-list'), buttons = [...panel.querySelectorAll('[data-view]')];
  const time = ms => new Date(ms).toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (!Object.hasOwn(dayViews, view)) view = 'clock';
  let picked = null, drawn = 0; // what was tapped, { kind, span } or only { kind }; the minute it was last drawn
  let face, sums;

  const words = (x, y, size, text, more) => svg('text', { x, y, 'font-size': size, ...more }, text);
  const bold = { 'font-weight': 700 };

  function middle() {
    const g = svg('g', { class: 'day-middle' }), now = Date.now(), wood = view === 'clock';
    if (picked) {
      const { kind, span } = picked, { emoji, label } = describe(kind);
      g.append(words(C, wood ? 206 : 212, wood ? 34 : 28, emoji),
        words(C, C, wood ? 27 : 22, length(span ? span[2] - span[1] : sums.get(kind)), bold),
        words(C, wood ? 284 : 279, wood ? 19 : 17, span ? time(span[1]) + '–' + time(span[2]) : label));
    } else if (wood) {
      const minutes = new Date(now).getMinutes() / 30 * Math.PI;
      g.append(svg('path', { d: `M${C} ${C}L${at(80, angle(now))}`, class: 'day-hand', 'stroke-width': 13 }),
        svg('path', { d: `M${C} ${C}L${at(112, minutes)}`, class: 'day-hand', 'stroke-width': 7 }), svg('circle', { cx: C, cy: C, r: 11, class: 'day-pin' }));
    } else {
      g.append(words(C, 238, 42, time(now), bold));
      const mark = svg('g', { transform: `translate(${C} 284)` });
      if (onRings(now, now + 1)[0].ring) mark.append(svg('path', { d: 'M6 -13.500A14.250 14.250 0 1 0 13.500 6A11.250 11.250 0 0 1 6 -13.500Z', class: 'day-moon' }));
      else mark.append(svg('circle', { r: 8, class: 'day-sun' }), svg('path', { d: rays, class: 'day-rays' }));
      g.append(mark);
    }
    face.querySelector('.day-middle')?.remove();
    face.append(g);
  }

  function pick(next) {
    picked = picked && next && picked.kind === next.kind && picked.span?.[1] === next.span?.[1] ? null : next;
    for (const el of face.querySelectorAll('[data-kind]')) el.classList.toggle('dim', !!picked && el.dataset.kind !== picked.kind);
    for (const row of list.querySelectorAll('button')) row.setAttribute('aria-pressed', row.dataset.kind === picked?.kind);
    middle();
  }

  // One stretch of time, possibly in two parts; its picture goes where there is room.
  function stretch(span, parts) {
    const { colour, emoji, label } = describe(span[0]), pictures = [];
    parts.forEach(({ radii, start, end }, i) => {
      const a = angle(start), b = a + (end - start) / hour * TURN, r = (radii[0] + radii[1]) / 2;
      const path = svg('path', { d: piece(radii, a, b), fill: colour, class: 'day-piece', 'data-kind': span[0] });
      if (!i) for (const [key, value] of Object.entries({ tabindex: 0, role: 'button', 'aria-label': [label, length(span[2] - span[1]), time(span[1]) + '–' + time(span[2])].join(', ') })) path.setAttribute(key, value);
      const choose = event => { event.stopPropagation(); pick({ kind: span[0], span }); };
      path.addEventListener('click', choose);
      path.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(event); } });
      face.append(path);
      if ((b - a) * r > 27) { const [x, y] = polar(r, (a + b) / 2); pictures.push(words(x, y, 24, emoji, { 'data-kind': span[0], 'aria-hidden': true })); }
    });
    face.append(...pictures);
  }

  // A little before a whole turn is left out, so the oldest time never touches the hand.
  const drawable = (spans, now, hours) => calm(since(spans, now - hours * hour));

  function drawClock(spans, now) {
    for (const [r, name] of [[238, 'edge'], [230, 'wood'], [216, 'edge'], [211, 'rim']]) face.append(svg('circle', { cx: C, cy: C, r, class: 'day-' + name }));
    for (const span of drawable(spans, now, 11.8)) stretch(span, [{ radii: RIM, start: span[1], end: span[2] }]);
    face.append(svg('circle', { cx: C, cy: C, r: 148, class: 'day-dial' }));
    for (let h = 0; h < 12; h++) {
      if (h % 3) face.append(svg('path', { d: line(138, 144, h * TURN), class: 'day-tick' }));
      else { const [x, y] = polar(126, h * TURN); face.append(words(x, y, 26, h || 12, { ...bold, 'aria-hidden': true })); }
    }
    face.append(svg('path', { d: line(RIM[0] - 2, RIM[1] + 6, angle(now)), class: 'day-now' }));
  }

  function drawRings(spans, now) {
    face.append(svg('circle', { cx: C, cy: C, r: 219, class: 'day-ground' }));
    RINGS.forEach((radii, i) => { for (let h = 0; h < 12; h++) face.append(svg('path', { d: piece(radii, h * TURN, (h + 1) * TURN, 1.2), class: i ? 'day-night' : 'day-light' })); });
    for (const span of drawable(spans, now, 23.6)) stretch(span, onRings(span[1], span[2]).map(({ ring, start, end }) => ({ radii: RINGS[ring], start, end })));
    [[0, 12], [3, 15], [18, 6], [21, 9]].forEach(([outside, inside], i) => {
      const a = i * Math.PI / 2, [x, y] = polar(233, a), [ix, iy] = polar(151, a);
      face.append(svg('path', { d: line(90, 216, a), class: 'day-line' }), words(x, y, 19, outside, { class: 'day-number', 'aria-hidden': true }), words(ix, iy, 16, inside, { class: 'day-number day-inner', 'aria-hidden': true }));
    });
    const [r0, r1] = RINGS[onRings(now, now + 1)[0].ring];
    face.append(svg('circle', { cx: C, cy: C, r: 84, class: 'day-sky' }), svg('path', { d: line(r0 - 5, r1 + 5, angle(now)), class: 'day-now' }));
  }

  function drawBars(rows, spans, now) {
    const start = now - 24 * hour, left = ms => (ms - start) / (24 * hour) * 100 + '%';
    const scale = document.createElement('div'), marks = [], date = new Date(start);
    scale.className = 'day-scale';
    for (let h = date.getHours() + 1; ; h++) {
      const mark = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h);
      if (mark > now) break;
      if (mark.getHours() % 6) continue;
      marks.push(left(mark));
      const number = document.createElement('span');
      number.style.left = marks.at(-1);
      number.textContent = mark.getHours();
      scale.append(number);
    }
    wheel.replaceChildren(scale);
    list.replaceChildren(...rows.map(({ kind, label, emoji, colour, ms }) => {
      const row = document.createElement('li'), picture = document.createElement('i'), track = document.createElement('div'), value = document.createElement('strong');
      picture.style.background = colour;
      picture.textContent = emoji;
      row.title = label;
      picture.setAttribute('role', 'img');
      picture.setAttribute('aria-label', label);
      track.className = 'day-track';
      for (const x of marks) { const mark = document.createElement('u'); mark.style.left = x; track.append(mark); }
      for (const [, from, to] of spans.filter(span => span[0] === kind)) {
        const bar = document.createElement('b');
        Object.assign(bar.style, { left: left(from), width: (to - from) / (24 * hour) * 100 + '%', background: colour });
        track.append(bar);
      }
      value.textContent = short(ms);
      row.append(picture, track, value);
      return row;
    }));
  }

  function draw() {
    const now = Date.now(), hours = dayViews[view], spans = since(recent(), now - hours * hour);
    picked = null;
    drawn = Math.floor(now / 60_000);
    sums = totals(spans);
    const rows = [...sums].filter(([, ms]) => ms >= 60_000).sort((a, b) => b[1] - a[1]).map(([kind, ms]) => ({ kind, ms, ...describe(kind) }));
    part('day-title').textContent = t('dayPast', hours);
    part('day-empty').textContent = rows.length ? '' : t('dayEmpty');
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.view === view);
    panel.dataset.shows = view;
    if (view === 'bars') return drawBars(rows, spans, now);
    face = svg('svg', { viewBox: '0 0 500 500', role: 'group', 'aria-label': t('dayPast', hours), class: 'day-' + (view === 'clock' ? 'wooden' : 'rings') });
    face.addEventListener('click', () => { if (picked) pick(null); });
    (view === 'clock' ? drawClock : drawRings)(spans, now);
    middle();
    wheel.replaceChildren(face);
    list.replaceChildren(...rows.map(({ kind, label, emoji, colour, ms }) => {
      const item = document.createElement('li'), row = document.createElement('button'), picture = document.createElement('i'), name = document.createElement('span'), value = document.createElement('strong');
      picture.style.background = colour;
      picture.textContent = emoji;
      name.textContent = label;
      value.textContent = short(ms);
      value.setAttribute('aria-label', length(ms));
      row.dataset.kind = kind;
      row.setAttribute('aria-pressed', false);
      row.append(picture, name, value);
      row.addEventListener('click', () => pick({ kind }));
      item.append(row);
      return item;
    }));
  }

  for (const button of buttons) button.addEventListener('click', () => { view = button.dataset.view; onView(view); draw(); });
  return {
    draw,
    // Called often: follows the clock while someone looks at it, but not while they read one piece.
    keepUp() { if (!panel.hidden && !picked && Math.floor(Date.now() / 60_000) !== drawn) draw(); },
  };
}
