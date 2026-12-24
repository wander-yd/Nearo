// The café on the page: four stools, drawn in live 3D like the home (see ../room/room.js), or
// one stored picture where a device cannot. Nobody walks here, so it is much simpler.
import { camera, overHead, project, spots, DIAGONAL, FULL, SHEET, STEP, TAU } from './room/places.js';

const BEAT = 125, FRAME = 1000 / 30, QUARTER = TAU / 4, FEELING = 3000;
const TOO_SLOW = { standard: 120, fine: 300 }; // milliseconds for one picture

// settings: { mode, detail, motion, fire }, as at home. drew(kind) is called after each picture, with 'live' or 'pictures'.
export function createPicture(wrap, settings, { clock = Date.now, drew = () => {} } = {}) {
  const picture = wrap.querySelector('canvas'), ink = picture.getContext('2d');
  const tops = [...wrap.querySelectorAll('.person')], still = matchMedia('(prefers-reduced-motion: reduce)');
  const empty = [...wrap.querySelectorAll('[data-at]')]; // what floats over a free stool
  const feelings = tops.map(() => ({ until: 0 })), stored = {};
  let live = null, kind = '', now = null, key = '', changed = true, posture = '', shownAngle = null;
  let angle = DIAGONAL, drag = null, dragged = false, ease = null, frame = 0, timer = 0, last = 0, beat = 0, cost = 0;

  const moves = () => live && settings.motion !== 'off' && !still.matches;
  const hidden = () => document.hidden || !wrap.clientWidth;
  const turn = () => (settings.mode === 'smooth' ? angle : Math.round((angle - DIAGONAL) / STEP) * STEP + DIAGONAL);

  // The canvas holds whole enlarged pixels; the browser only shrinks them the last bit.
  function fit(w, h, enlarge, dpr) {
    const whole = Math.ceil(enlarge);
    if (picture.width !== w * whole || picture.height !== h * whole) { picture.width = w * whole; picture.height = h * whole; }
    picture.style.width = w * enlarge / dpr + 'px';
    picture.style.height = h * enlarge / dpr + 'px';
    ink.imageSmoothingEnabled = false;
    ink.clearRect(0, 0, picture.width, picture.height);
  }
  function draw(a) {
    const dpr = devicePixelRatio || 1, W = wrap.clientWidth * dpr, H = wrap.clientHeight * dpr;
    let enlarge = Math.max(.5, Math.min(W / FULL.width, H / FULL.height));
    if (enlarge > 1 && enlarge % 1 < .12) enlarge = Math.floor(enlarge);
    if (live) {
      const began = performance.now();
      live.draw({ angle: a, width: W / enlarge, height: H / enlarge, rough: settings.detail === 'standard' });
      fit(live.canvas.width, live.canvas.height, enlarge, dpr);
      ink.drawImage(live.canvas, 0, 0, picture.width, picture.height);
      cost = performance.now() - began;
    } else {
      const image = stored[now.time] ??= Object.assign(new Image(), { onload: refresh, src: '/cafe/pictures/' + now.time + '.webp' });
      if (!image.complete || !image.naturalWidth) return false;
      fit(SHEET.width, SHEET.height, enlarge, dpr);
      ink.drawImage(image, 0, 0, picture.width, picture.height);
    }
    if (now.light < 1) { // the lamp turned down, as at home
      ink.globalCompositeOperation = 'source-atop';
      ink.fillStyle = `rgba(10, 8, 26, ${(.62 * (1 - now.light)).toFixed(3)})`;
      ink.fillRect(0, 0, picture.width, picture.height);
      ink.globalCompositeOperation = 'source-over';
    }
    const size = enlarge / dpr, looking = camera(a);
    tops.forEach((top, i) => {
      const [x, y] = project(looking, overHead(spots['seat' + i], now.seats[i] ?? {}));
      top.style.transform = `translate(${(wrap.clientWidth / 2 + x * size).toFixed(1)}px, ${(wrap.clientHeight / 2 - y * size).toFixed(1)}px)`;
      top.style.setProperty('--pixel', size * looking.zoom + 'px');
    });
    for (const el of empty) {
      const at = overHead(spots['seat' + el.dataset.at], {}), [x, y] = project(looking, [at[0], at[1] - 2.1, at[2]]);
      el.style.transform = `translate(${(wrap.clientWidth / 2 + x * size).toFixed(1)}px, ${(wrap.clientHeight / 2 - y * size).toFixed(1)}px)`;
    }
    wrap.dataset.drawn = Number(wrap.dataset.drawn || 0) + 1;
    drew(kind);
    return true;
  }

  function sit() {
    const t = Date.now();
    now.seats.forEach((who, i) => {
      const feels = t < feelings[i].until ? feelings[i] : null;
      live.seat(i, who && { look: who.look, pose: who.pose, gesture: feels?.gesture, mood: feels?.mood });
    });
  }
  // A new picture only when somebody moved, the café turned or app.js told something new.
  function tick() {
    frame = 0;
    if (hidden() || !now || !kind) return;
    const t = performance.now(), passed = t - last;
    if (ease) {
      const k = Math.min(1, (t - ease.start) / 480);
      angle = ease.from + (ease.to - ease.from) * (1 - (1 - k) ** 3);
      if (k === 1) ease = null;
    }
    const a = live ? turn() : DIAGONAL, turning = Boolean(drag || ease);
    let news = changed || a !== shownAngle;
    if (live && (changed || passed >= BEAT - 4)) {
      sit();
      live.moveAll(moves() ? clock() / 1000 % 86_400 : 0, moves() ? beat++ : 0, settings.motion !== 'many');
      const before = posture;
      posture = live.posture();
      news ||= posture !== before;
      last = t;
    }
    if (news && draw(a)) { changed = false; shownAngle = a; }
    if (turning) next(Math.max(FRAME, cost * 1.5));
    else if (moves()) next(Math.max(BEAT, cost * 2)); // a slow device gets fewer pictures and stays free for taps
  }
  function next(wait = 0) {
    clearTimeout(timer);
    timer = setTimeout(() => { frame ||= requestAnimationFrame(tick); }, wait);
  }
  function refresh() { changed = true; if (now && kind) next(); }

  // ---- turning
  function quarter(direction) {
    const from = ease ? ease.to : angle, corner = Math.round((from - DIAGONAL) / QUARTER) * QUARTER + DIAGONAL;
    ease = { from: angle, to: corner + direction * QUARTER, start: performance.now() };
    next();
  }
  wrap.addEventListener('pointerdown', event => {
    dragged = false;
    if (event.button || !live) return;
    drag = { x: event.clientX, start: event.clientX, id: event.pointerId };
  });
  wrap.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id || !dragged && Math.abs(event.clientX - drag.start) < 6) return;
    if (!dragged) { dragged = true; ease = null; wrap.setPointerCapture(event.pointerId); }
    if (settings.mode !== 'four') angle += (event.clientX - drag.x) * .0085;
    drag.x = event.clientX;
    if (!frame) next();
  });
  for (const end of ['pointerup', 'pointercancel']) wrap.addEventListener(end, event => {
    if (event.pointerId !== drag?.id) return;
    const moved = drag.x - drag.start;
    drag = null;
    if (settings.mode === 'four' && Math.abs(moved) > 30) quarter(Math.sign(moved));
    next();
  });
  wrap.addEventListener('click', event => { if (dragged) { dragged = false; event.stopPropagation(); event.preventDefault(); } }, true);

  // ---- starting
  function use(view) {
    live = view;
    kind = view ? 'live' : 'pictures';
    wrap.dataset.kind = kind;
    if (live) apply();
    refresh();
  }
  function apply() {
    live.setLight(now.time, true);
    live.setWeather(now.weather);
    live.setClock(now.clock);
  }
  async function begin() {
    try {
      if (window.roomForce === 'pictures') return use(null); // for tests
      const view = await import('./room/view.js'), rough = settings.detail === 'standard';
      view.setLight(now.time, true);
      if (!view.start(0, rough) || window.roomForce !== 'live' && view.measure(rough) > TOO_SLOW[settings.detail]) return use(null);
      view.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); use(null); });
      view.canvas.addEventListener('webglcontextrestored', () => setTimeout(() => use(view)));
      use(view);
    } catch (error) {
      console.warn('Showing the stored picture of the café:', error.message);
      use(null);
    }
  }
  new ResizeObserver(refresh).observe(wrap);
  document.addEventListener('visibilitychange', refresh);
  still.addEventListener('change', refresh);

  return {
    quarter,
    // state: { time, weather, light, clock, seats: [{ look, pose } or null] }
    show(state) {
      const said = JSON.stringify(state);
      if (said === key) return;
      const first = !key;
      key = said;
      now = state;
      if (first) begin();
      else if (live) apply();
      refresh();
    },
    // A wave or a heart from one seat to another; whoever gets it smiles.
    react(from, to, gesture) {
      const until = Date.now() + FEELING;
      feelings[from] = { gesture, mood: 'happy', until };
      feelings[to] = { ...(Date.now() < feelings[to].until && feelings[to]), mood: 'happy', until };
      refresh();
      setTimeout(refresh, FEELING + 50);
    },
  };
}
