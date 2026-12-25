// Runs the room on the page: turning, when to draw, and the bubbles over people's
// heads. Draws in live 3D where the device manages it, else shows stored pictures.
import { createWalker, strollAt, DRINK, PET, TOAST } from './walks.js';
import { camera, facing, objectBox, objects, overHead, project, radios, spotFor, spots, tiles, DIAGONAL, FULL, SHEET, STEP, TAU, TILE } from './places.js';

const FRAME = 1000 / 30; // enough for turning; a fast screen would otherwise ask for 90 or more
const BEAT = 125; // how often people are looked at: pictures follow this only while someone moves quickly
const CALM = 375; // between pictures while only the fire burns and people breathe
const FEELING = 3000; // how long a wave, a heart or a surprised face lasts
const TOO_SLOW = { standard: 80, fine: 250 }; // milliseconds for one picture
const QUARTER = TAU / 4;
// The stored pictures have only these hairstyles; the others borrow the closest one.
const borrowed = { bob: 'short', pony: 'long', twin: 'long', bun: 'short', braids: 'long', curly: 'messy' };
const stored = hair => borrowed[hair] ?? hair;
export const modes = ['step', 'smooth', 'four'];
// How much the room draws. Each part can be changed alone; a preset is only a handy set of them.
export const graphics = { detail: ['standard', 'fine'], motion: ['off', 'few', 'many'], fire: ['off', 'on'] };
export const graphicPresets = {
  saving: { detail: 'standard', motion: 'off', fire: 'off' },
  balanced: { detail: 'standard', motion: 'many', fire: 'on' },
  fine: { detail: 'fine', motion: 'many', fire: 'on' },
};

// settings: { mode, near, detail, motion, fire, dressing }, see `modes` and `graphics`. fire is the weather in the window too.
// With motion and fire off a picture is drawn only when something changes.
// dressing: the seat of the person choosing clothes, or of the animal being picked, shown large in the middle; null for the whole room.
// name and clock: the room's own name and the time on the server, so both people see the same strolls.
// doing(index, what, before): someone in the 3D room started something else: 'walk', or the pose they are in.
export function createRoom(wrap, settings, { name = '', clock = Date.now, doing = () => {}, drew = () => {} } = {}) {
  for (const part in graphicPresets.balanced) settings[part] ??= graphicPresets.balanced[part];
  const walkers = [0, 1].map(createWalker);
  const picture = wrap.querySelector('canvas'), ink = picture.getContext('2d');
  const tops = [0, 1].map(i => wrap.querySelector('#seat' + i + '-scene'));
  const things = [...wrap.querySelectorAll('[data-object]')]; // what can be tapped in the room, see objects in places.js
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let live = null, pictures = false; // neither: still loading
  let now = null; // what app.js last told us: { time, lampOn, seats }
  let angle = DIAGONAL, spin = 0, ease = null, drag = null, dragged = false;
  const strokes = [null, null]; // { x, y, back } while a finger is on the animal in that seat
  let closer = { seat: 0, from: 0, to: 0, start: 0 }, seen = null; // looking closely at an animal; how the last picture was taken
  const feelings = [{ until: 0 }, { until: 0 }]; // { gesture, mood, until }
  let walking = false, strolled = 0;
  const did = [null, null];
  let frame = 0, timer = 0, last = 0, nextBeat = 0, beat = 0, calmAt = 0, due = false, quick = 0, posture = '', shownAngle = null, changed = true, rough = false, slow = false, turnTimes = [];

  // The room can sit in the mini window, whose clock keeps running while this page is hidden.
  const view = () => wrap.ownerDocument.defaultView ?? window;
  const hidden = () => wrap.ownerDocument.hidden || !wrap.clientWidth;
  const inMini = () => view() !== window;
  const near = () => !pictures && (settings.near || inMini());
  const around = () => (pictures || inMini() || settings.dressing == null || !now ? null : spotFor(settings.dressing, now.seats[settings.dressing]));
  const stepped = () => settings.mode === 'step' || pictures;
  const stop = () => stepped() ? Math.round((angle - DIAGONAL) / STEP) * STEP + DIAGONAL : angle;
  const CLOSER = 380, comes = () => (view().performance.now() - closer.start) / CLOSER; // milliseconds
  const closeness = () => { const k = idles() ? Math.min(1, Math.max(0, comes())) : 1; return closer.from + (closer.to - closer.from) * (1 - (1 - k) ** 3); };
  function lookCloser(seat, to) {
    if (closer.to === to && (closer.seat === seat || !to)) return;
    closer = { seat: to ? seat : closer.seat, from: closeness(), to, start: view().performance.now() };
    refresh();
  }
  const moving = () => Boolean(drag || ease) || idles() && closer.from !== closer.to && comes() < 1.1 || Math.abs(spin) > .0004;
  const idles = () => live && !pictures && settings.motion !== 'off' && !still.matches; // people move
  const burns = () => live && !pictures && settings.fire === 'on' && !still.matches;
  const plain = () => settings.detail === 'standard';

  // ---- where everyone is at this moment
  function act() {
    const t = Date.now(), moves = idles();
    if (moves) {
      const time = clock(), { seat, visit, start } = strollAt(name, time);
      if (settings.motion === 'many' && time >= start && strolled !== start) {
        strolled = start;
        const other = now.seats[1 - seat];
        if (time - start < 2000 && now.seats[seat].free && settings.dressing == null && !(visit === 'warm' && other.pose === 'cook')) walkers[seat].visit(visit, t, time - start);
      }
    }
    walking = false;
    now.seats.forEach((s, i) => {
      if (s.cat) did[i] = null;
      if (s.cat) return void live.seat(i, { cat: s.cat, asleep: s.asleep, plans: s.plans, style: s.style });
      if (!moves || settings.dressing === i) walkers[i].settle();
      const { pose, where, walks } = walkers[i].now(t);
      if (walks && moves) walking = true;
      const does = pose === 'carry' || pose === 'bring' ? 'walk' : pose, before = did[i];
      did[i] = does;
      if (before && does !== before && moves && !hidden()) doing(i, does, before);
      const { gesture, mood } = t < feelings[i].until ? feelings[i] : { mood: s.mood && pose === 'sit' ? s.mood : pose === 'sit' && s.free && new Date().getHours() < 5 ? 'sleepy' : undefined };
      live.seat(i, { look: s.look, pose, stands: (pose === 'read' || pose === 'toast') && !where.standing ? false : undefined, mood, gesture: walks || ['drink', 'sip', 'pet', 'toast'].includes(pose) ? undefined : gesture }, where, moves); // hands full on the way
    });
    now.seats.forEach((s, i) => live.showOutdoor(i, s.plans !== 'out' && s.pose !== 'out')); // out in their own coat and shoes
    live.showPot(now.seats.some(s => s.pose === 'cook'));
  }

  // Which way to stand to face something and still show the face to whoever looks at the room.
  function towards(x, y) {
    const to = Math.atan2(x, y), away = QUARTER - angle - to;
    return to + Math.max(-.75, Math.min(.75, away - Math.round(away / TAU) * TAU));
  }

  // ---- drawing
  const sheets = new Map();
  function sheet(name) {
    if (!sheets.has(name)) {
      const image = Object.assign(new Image(), { onload: refresh, src: '/room/pictures/' + name + '.webp' });
      sheets.set(name, image);
    }
    return sheets.get(name);
  }
  // Pictures come in layers: the empty room, rain or snow in the window, another radio, then whoever sits in each chair.
  function drawPictures(a, enlarge) {
    const names = [now.time, ...['rain', 'snow'].filter(weather => weather === now.weather).map(weather => `${now.time}-${weather}`), ...(now.radio && now.radio !== radios[0] ? [`${now.time}-${now.radio}`] : []), ...now.seats.map((s, i) => `${now.time}-${i}-${s.cat ? (s.cat === 'capybara' ? s.cat : 'cat') : stored(s.look.hair)}`)]; // the newer animals have no stored pictures
    const images = names.map(sheet);
    if (!images.every(image => image.complete && image.naturalWidth)) return false;
    const i = ((Math.round((a - DIAGONAL) / STEP) % SHEET.angles) + SHEET.angles) % SHEET.angles, { width: w, height: h } = SHEET;
    fit(w, h, enlarge);
    ink.clearRect(0, 0, picture.width, picture.height);
    for (const image of images) ink.drawImage(image, i % SHEET.across * w, Math.floor(i / SHEET.across) * h, w, h, 0, 0, picture.width, picture.height);
    return true;
  }
  // The canvas holds whole enlarged pixels; the browser only shrinks them the last bit.
  function fit(w, h, enlarge) {
    const whole = Math.ceil(enlarge), dpr = view().devicePixelRatio || 1;
    if (picture.width !== w * whole || picture.height !== h * whole) { picture.width = w * whole; picture.height = h * whole; }
    picture.style.width = w * enlarge / dpr + 'px';
    picture.style.height = h * enlarge / dpr + 'px';
    ink.imageSmoothingEnabled = false;
  }
  function draw(a, shadows) {
    const dpr = view().devicePixelRatio || 1, W = wrap.clientWidth * dpr, H = wrap.clientHeight * dpr;
    let enlarge = Math.max(.5, Math.min(W / FULL.width, H / FULL.height));
    if (around()) enlarge *= Math.min(2.2, H / 95 / enlarge); // about 95 pixels hold one person
    if (enlarge > 1 && enlarge % 1 < .12) enlarge = Math.floor(enlarge);
    // Closer to the animal: it stays where it is on the screen, so it does not slip away from under a finger.
    const k = around() || pictures ? 0 : closeness();
    let spot = around();
    if (k) {
      const usual = camera(a, near()), zoom = usual.zoom + (1.6 - usual.zoom) * k, grow = 1 + .7 * k, at = live.headAt(closer.seat) ?? spots[spotFor(closer.seat)].at;
      spot = { zoom, target: usual.target.map((v, i) => at[i] + (v - at[i]) * usual.zoom / zoom / grow) };
      enlarge *= grow;
    }
    if (pictures) { if (!drawPictures(a, enlarge)) return false; } else {
      live.draw({ angle: a, near: near(), around: spot, width: W / enlarge, height: H / enlarge, rough: rough || plain(), shadows });
      fit(live.canvas.width, live.canvas.height, enlarge);
      ink.clearRect(0, 0, picture.width, picture.height);
      ink.drawImage(live.canvas, 0, 0, picture.width, picture.height);
    }
    if (now.light < 1) { // the lamp turned down: only the cabin gets darker, not the sky around it
      ink.globalCompositeOperation = 'source-atop';
      ink.fillStyle = `rgba(10, 8, 26, ${(.62 * (1 - now.light)).toFixed(3)})`;
      ink.fillRect(0, 0, picture.width, picture.height);
      ink.globalCompositeOperation = 'source-over';
    }
    const size = enlarge / dpr, looking = camera(a, near(), spot);
    seen = { looking, size };
    wrap.toggleAttribute('data-close', k > 0);
    tops.forEach((top, i) => {
      const [x, y] = project(looking, overHead(pictures || now.seats[i].cat ? spots[spotFor(i)] : walkers[i].now(Date.now()).where, now.seats[i])); // stored pictures only show the usual spot
      top.style.transform = `translate(${(wrap.clientWidth / 2 + x * size).toFixed(1)}px, ${(wrap.clientHeight / 2 - y * size).toFixed(1)}px)`;
      top.style.setProperty('--pixel', size * looking.zoom + 'px');
    });
    for (const thing of things) {
      const box = around() || inMini() ? null : objectBox(looking, a, objects[thing.dataset.object]);
      thing.hidden = !box;
      if (!box) continue;
      Object.assign(thing.style, {
        left: (wrap.clientWidth / 2 + (box.left + box.right) / 2 * size).toFixed(1) + 'px', top: (wrap.clientHeight / 2 - (box.top + box.bottom) / 2 * size).toFixed(1) + 'px',
        width: ((box.right - box.left) * size).toFixed(1) + 'px', height: ((box.top - box.bottom) * size).toFixed(1) + 'px',
      });
    }
    wrap.dataset.drawn = Number(wrap.dataset.drawn || 0) + 1;
    drew();
    return true;
  }

  // ---- only draw when something changes
  // Looks at everyone, eight times a second at most. True when it is time for a new picture.
  function pulse(t) {
    if (!idles() && !burns() || t < nextBeat - 4) return false;
    nextBeat = t + BEAT;
    act();
    const calm = t - calmAt >= CALM - 20;
    if (calm) { calmAt = t; beat++; if (burns()) live.burn(beat); }
    const settling = quick === 2; // one more picture after a quick move, where it ends
    quick = idles() ? live.moveAll(clock() / 1000 % 86_400, beat, settings.motion === 'few') : live.moveAll(0, 0, true);
    if (walking || quick || settling || calm && burns()) return true;
    if (!calm) return false;
    const before = posture;
    posture = live.posture();
    return posture !== before;
  }
  function look() {
    timer = 0;
    if (hidden() || !now || frame) return;
    if (pulse(view().performance.now())) { due = true; wake(); } else rest();
  }
  function rest() { if (idles() || burns()) timer = view().setTimeout(look, Math.max(0, nextBeat - view().performance.now())); }
  function wake() {
    if (frame || hidden() || !now || !(live || pictures)) return;
    view().clearTimeout(timer);
    const from = view();
    frame = from.requestAnimationFrame(t => { frame = 0; tick(t); });
    wake.cancel = () => { from.cancelAnimationFrame(frame); from.clearTimeout(timer); frame = 0; };
  }
  function refresh() { changed = true; wake(); }
  function tick(t) {
    if (hidden()) return;
    if (moving() && t - last < FRAME - 4) return wake();
    const passed = Math.min(50, t - (last || t - 16));
    if (ease) {
      const k = Math.min(1, (t - ease.start) / 480);
      angle = ease.from + (ease.to - ease.from) * (1 - (1 - k) ** 3);
      if (k === 1) ease = null;
    } else if (!drag && spin) {
      angle += spin * passed;
      spin *= Math.exp(-passed / 160);
      if (Math.abs(spin) <= .0004) spin = 0;
    }
    const turning = moving(), a = stop();
    if (changed) nextBeat = 0;
    const beats = pulse(t) || due;
    due = false;
    if (live && !pictures && changed && !idles() && !burns()) { act(); live.breathe(0); } // rest with open eyes, not halfway through a blink
    if (turning && last) {
      turnTimes = [...turnTimes.slice(-39), t - last];
      if (turnTimes.length > 24 && turnTimes.reduce((x, y) => x + y) / turnTimes.length > 46) slow = true;
    }
    if (beats || changed || a !== shownAngle || (rough && !turning)) {
      rough = turning && slow; // a rough picture is drawn again in full once the turning stops
      if (draw(a, changed || walking || quick === 2)) { changed = false; shownAngle = a; }
    }
    last = turning ? t : 0;
    if (turning) wake();
    else rest();
  }

  // ---- turning
  function quarter(direction) {
    const from = ease ? ease.to : angle, corner = Math.round((from - DIAGONAL) / QUARTER) * QUARTER + DIAGONAL;
    let to = corner + direction * QUARTER;
    if (Math.abs(from - corner) > .1) to = (direction > 0 ? Math.ceil : Math.floor)((from - DIAGONAL) / QUARTER) * QUARTER + DIAGONAL;
    spin = 0;
    ease = { from: angle, to, start: view().performance.now() };
    wake();
  }
  wrap.addEventListener('pointerdown', event => {
    if (event.button || event.target.closest('.room-tools')) return;
    drag = { x: event.clientX, start: event.clientX, t: event.timeStamp, id: event.pointerId };
    dragged = false; spin = 0; ease = null;
  });
  wrap.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    // A tap that slips a little is still a tap on the person under it.
    if (!dragged && Math.abs(event.clientX - drag.start) < 6) return;
    if (!dragged) { dragged = true; wrap.setPointerCapture(event.pointerId); }
    const dx = event.clientX - drag.x, dt = Math.max(1, event.timeStamp - drag.t);
    drag.x = event.clientX; drag.t = event.timeStamp;
    if (settings.mode === 'four') return;
    angle += dx * .0085;
    spin = spin * .6 + dx * .0085 / dt * .4;
    wake();
  });
  const drop = event => {
    if (event.pointerId !== drag?.id) return;
    const moved = drag.x - drag.start;
    if (event.timeStamp - drag.t > 80) spin = 0;
    drag = null;
    if (settings.mode === 'four' && Math.abs(moved) > 30) quarter(Math.sign(moved));
    wake();
  };
  wrap.addEventListener('pointerup', drop);
  wrap.addEventListener('pointercancel', drop);
  wrap.addEventListener('click', event => { if (dragged) { dragged = false; event.stopPropagation(); event.preventDefault(); } }, true);

  // ---- small pictures of one person or animal, a few at a time so the page stays quick
  const portraits = new Map(); // what they show -> the picture
  let wanted = [], painting = 0;
  // Where there is no 3D room: pictures made beforehand, one row for each hairstyle.
  async function storedTile({ look, does }) {
    const row = Object.assign(new Image(), { src: '/room/pictures/tiles-' + stored(look.hair) + '.webp' });
    await row.decode();
    const copy = Object.assign(document.createElement('canvas'), { width: TILE.width * 4, height: TILE.height * 4 }), to = copy.getContext('2d');
    to.imageSmoothingEnabled = false;
    to.drawImage(row, Object.keys(tiles).indexOf(does) * TILE.width, 0, TILE.width, TILE.height, 0, 0, copy.width, copy.height);
    return copy;
  }
  function paint() {
    painting = 0;
    if (!wanted.length || !(live || pictures)) return;
    const until = performance.now() + 12;
    while (wanted.length && performance.now() < until) {
      const { who, done } = wanted.shift(), name = JSON.stringify(who);
      if (live && !portraits.has(name)) {
        if (portraits.size > 100) portraits.clear();
        portraits.set(name, who.does ? live.tile(who.look, who.does) : live.portrait(who));
      }
      if (portraits.has(name)) done(portraits.get(name));
      else if (who.does) storedTile(who).then(done, () => done(null));
      else done(null); // none without a 3D room
    }
    if (live) { live.setLight(now.time, now.lampOn); live.setWeather(now.weather); act(); refresh(); }
    if (wanted.length) painting = setTimeout(paint, 20);
  }

  // ---- starting
  function usePictures() {
    pictures = true; live = null; slow = rough = false;
    wrap.dataset.kind = 'pictures';
    refresh();
    paint();
  }
  function apply() { // tells the 3D room what app.js told us
    live.setLight(now.time, now.lampOn);
    live.setWeather(now.weather);
    live.setClock(now.clock ?? 610);
    live.showRadio(now.radio ?? radios[0]);
    if (now.decor) live.showDecor(now.decor);
    now.seats.forEach((s, i) => {
      if (s.visiting) return; // an animal in the place of someone who has not left
      if (s.cat) walkers[i].leaveRoom();
      else walkers[i].want(s.pose, Date.now(), Boolean(wrap.dataset.drawn) && idles() && !hidden());
    });
    act();
  }
  async function begin() {
    try {
      if (window.roomForce === 'pictures') return usePictures(); // for tests
      const next = await import('./view.js');
      live = next; apply(); live = null;
      if (!next.start(0, plain())) return usePictures();
      // Drawing without a graphics chip works but would keep the processor busy.
      if (window.roomForce !== 'live' && next.measure(plain()) > TOO_SLOW[settings.detail]) return usePictures();
      live = next;
      const useLive = () => { live = next; pictures = false; wrap.dataset.kind = 'live'; apply(); refresh(); paint(); };
      // Phones, iPhones above all, take the graphics chip away from a page in the background and may give it back.
      next.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); usePictures(); });
      next.canvas.addEventListener('webglcontextrestored', () => setTimeout(useLive)); // after three.js has set itself up again
      useLive();
    } catch (error) {
      console.warn('Showing stored pictures of the room:', error.message);
      usePictures();
    }
  }

  new ResizeObserver(refresh).observe(wrap);
  document.addEventListener('visibilitychange', refresh);
  still.addEventListener('change', refresh);

  let key = '';
  return {
    quarter,
    // state: { time: 'day' | 'evening' | 'night', weather: 'clear' | 'rain' | 'snow', clock (minutes since midnight), lampOn, radio (one of `radios` in places.js), decor (as in ../decor.js, or none for the usual), seats: [{ look, pose, free } or { cat: one of the animals in animals.js, asleep, plans, style, visiting }] }
    // plans: 'sleep' or 'out', what the friend who is away said they would do.
    // free: just here, so they may get up for a moment.
    show(state) {
      const next = JSON.stringify(state);
      if (next === key) return;
      const first = !key;
      key = next;
      if (JSON.stringify(state.decor) !== JSON.stringify(now?.decor)) portraits.clear(); // some show the room around them
      now = state;
      wrap.dataset.time = state.time;
      if (first) begin();
      else if (live) { apply(); refresh(); } else if (pictures) refresh();
    },
    // A few sips, then back to what they were doing.
    drink(index) {
      walkers[index].drink(Date.now());
      refresh();
      setTimeout(refresh, DRINK + 50);
    },
    // kind: wave or heart, from the person in this seat; the other one smiles. surprised: a face only.
    react(index, kind) {
      const until = Date.now() + FEELING;
      feelings[index] = kind === 'surprised' ? { mood: kind, until } : { gesture: kind, mood: 'happy', until };
      if (kind !== 'surprised') feelings[1 - index] = { ...(Date.now() < feelings[1 - index].until && feelings[1 - index]), mood: 'happy', until };
      refresh();
      setTimeout(refresh, FEELING + 50);
    },
    // Someone taps the animal in this seat: it closes its eyes, and a heart comes up. name: see pets.js.
    // False when there is none, or no 3D room to show it in.
    pet(index, name = 'happy') {
      if (!live || !now?.seats[index].cat) return false;
      const still = !idles();
      live.play(index, name, still);
      if (still) setTimeout(() => { live?.play(index, ''); refresh(); }, FEELING);
      refresh();
      return true;
    },
    // A finger at (x, y) on the page strokes the animal in this seat; without a point it lets go. Gives back where it is: 'head', 'back' or null.
    stroke(index, x, y) {
      if (!live || !seen) return null;
      if (x === undefined || !now.seats[index].cat) {
        if (strokes[index]) live.play(index, idles() ? 'look' : '', false, null, 1.1); // and now it looks at you
        strokes[index] = null;
        refresh();
        return null;
      }
      const head = live.headAt(index), { looking, size } = seen, box = wrap.getBoundingClientRect(), [hx, hy] = project(looking, head);
      const dx = ((x - box.left - box.width / 2) / size - hx) / looking.unit, dy = ((box.top + box.height / 2 - y) / size - hy) / looking.unit;
      const back = Math.hypot(dx, dy) > .85;
      const touch = strokes[index] ?? {}, fresh = !strokes[index];
      Object.assign(touch, { x: Math.max(-1, Math.min(1, dx * 1.8)), y: Math.max(-1, Math.min(1, dy * 1.8)), back });
      strokes[index] = touch;
      if (fresh) { live.play(index, 'happy', false, idles() ? touch : null); nextBeat = 0; }
      if (fresh || !idles()) refresh();
      return back ? 'back' : 'head';
    },
    // Looks closely at the animal in this seat, or not any more.
    closer(index, on) { if (live && !pictures && !inMini()) lookCloser(index, on ? 1 : 0); },
    // Someone goes somewhere because it was tapped. Each gives back how many milliseconds until it happens,
    // or null where people do not move or cannot do it now.
    warm(index) {
      if (!idles()) return null;
      const t = Date.now(), other = walkers[1 - index].now(t), taken = !now.seats[1 - index].cat && (other.pose === 'cook' || Math.hypot(other.where.at[0] - 2.8, other.where.at[2] - 1.2) < 1);
      const starts = walkers[index].go(...(taken ? ['fireRight', -2.4] : ['fireLeft', -.3]), 'warm', 9000, t);
      refresh();
      return starts - t;
    },
    back(index) { walkers[index].back(Date.now()); refresh(); },
    petFrom(index) { // the animal in the other seat
      if (!idles() || !now.seats[1 - index].cat) return null;
      const t = Date.now(), animal = [2.6, 6.07], sofa = [7.25, 2.6], [x, y, px, py, goal] = index ? [...animal, 3.3, 5.2, 'byPetChair'] : [...sofa, 6.3, 3.2, 'byPetSofa'];
      const starts = walkers[index].go(goal, towards(x - px, y - py), 'pet', PET, t);
      refresh();
      return starts - t;
    },
    // Whether the one in the other seat can raise a mug: in the chair or on the sofa, and awake.
    canToast(index) { return Boolean(idles() && now && !now.seats[1 - index].cat && ['sit', 'rest', 'eat', 'phone'].includes(now.seats[1 - index].pose)); },
    toast(index) { // brings a mug to the other one
      if (!this.canToast(index)) return null;
      const t = Date.now(), other = walkers[1 - index], home = other.back(t), spot = other.where();
      const [x, y, goal, px, py] = spot === 'chair' ? [1.92, 6.07, 'byChairSide', 3.3, 4.7] : [spots[spot].at[0], 1.9, 'bySofa', 5.6, 3.1];
      const starts = walkers[index].go(goal, towards(x - px, y - py), 'toast', TOAST, t, { carry: 'bring', after: home });
      other.toast(starts);
      refresh();
      return starts - t;
    },
    visit(index, name) { if (idles() && walkers[index].visit(name, Date.now())) refresh(); },
    // who may also be { look, does }: someone doing one of the things in places.js, with the room around them.
    // Pictures of people or animals: each is given to done(canvas), or done(null) where
    // there is no 3D room. A new list takes the place of the one before.
    portraits(list) {
      wanted = list.filter(({ who, done }) => {
        const picture = portraits.get(JSON.stringify(who));
        if (picture) done(picture);
        return !picture;
      });
      if (wanted.length && !painting) painting = setTimeout(paint);
    },
    changeSettings(next) {
      if (live && next.detail && next.detail !== settings.detail) live.forget();
      Object.assign(settings, next);
      if ('dressing' in next) { // turn to see their face, and back afterwards
        const spot = around();
        const to = spot ? facing(spot) : DIAGONAL;
        spin = 0;
        ease = { from: angle, to: to + Math.round((angle - to) / TAU) * TAU, start: view().performance.now() };
      }
      if (next.mode) { turnTimes = []; slow = false; }
      if (settings.mode === 'four') ease = { from: angle, to: Math.round((angle - DIAGONAL) / QUARTER) * QUARTER + DIAGONAL, start: view().performance.now() };
      nextBeat = 0;
      refresh();
    },
    // After the room has moved to another window or back.
    moved() {
      wake.cancel?.();
      if (ease) angle = ease.to;
      nextBeat = last = spin = 0; ease = drag = null; // each window has its own clock
      view().document.addEventListener('visibilitychange', refresh);
      refresh();
    },
  };
}

export { radios, seats } from './places.js';
