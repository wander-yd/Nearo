// Live 3D or stored pictures? One bad moment, such as another app keeping the graphics chip busy
// while the page opens, must not leave the pictures up for the whole visit: tries again a few times.
const AGAIN = [2000, 8000, 30_000, 120_000]; // milliseconds between tries
const LOOKS = 3, PAUSE = 60; // how often one try measures, and the pause in between: the first picture is often the slowest

// load(again): imports the view; again: '' or, after a failed import, something to add to the address, which a browser would not load twice.
// prepare(view): what has to be in the scene before trying it. rough(): draw it in standard detail.
// limit(rough): milliseconds one picture may take.
// calm: milliseconds a picture may take on a device too slow for movement. There the room is drawn only when something changes,
// which still shows everyone as they look, unlike the pictures. 0: pictures instead.
// use(view, rough, calm): called with null when pictures have to do, and with the view once it works; rough when only standard detail
// is quick enough, calm when nothing may move.
// why(text): says shortly why there are pictures, for the page to show and for whoever looks into it.
export function start3d({ load, prepare, rough, limit, calm = 0, use, why = () => {}, waits = AGAIN }) {
  let view = null, works = false, coarse = false, lost = false, shown = '', heavy = 0, busy = false, wanted = false, tries = 0, failed = 0, timer = 0;
  const force = window.roomForce; // for tests, and for the desktop program, which always wants 3D

  function less(how, reason) { // how: calm or pictures
    why(reason);
    if (shown === how) return;
    shown = how;
    if (how === 'calm') use(view, true, true);
    else use(null);
  }
  function good() { works = true; shown = ''; why(''); use(view, coarse, false); }
  function watch() {
    // Phones, iPhones above all, take the graphics chip away from a page in the background and may give it back.
    view.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; less('pictures', 'lost'); });
    view.canvas.addEventListener('webglcontextrestored', () => setTimeout(() => { // after three.js has set itself up again
      lost = false;
      if (works) good();
      else attempt();
    }));
  }
  // The quickest of a few pictures; stops as soon as one is quick enough. null when the chip went away meanwhile.
  async function measure(plain) {
    let best = Infinity;
    for (let i = 0; i < LOOKS && best > limit(plain); i++) {
      if (i) await new Promise(resolve => setTimeout(resolve, PAUSE));
      if (lost) return null;
      best = Math.min(best, view.measure(plain));
    }
    return best;
  }
  // asked: someone pressed a button for it, so it may be slow.
  async function attempt(asked = false) {
    if (works || lost) return;
    if (busy) { wanted ||= asked; return; }
    clearTimeout(timer);
    busy = true;
    let reason = '', draws = false; // draws: slowly, but it does
    try {
      if (!view) {
        view = await load(failed ? '?' + failed : '');
        watch();
      }
      prepare(view);
      coarse = rough();
      if (!view.start(0, coarse)) reason = 'empty';
      else if (!asked && force !== 'live') { // drawing without a graphics chip works but would keep the processor busy
        let took = await measure(coarse);
        reason = Math.round(took) + ' ms';
        if (took > limit(coarse) && !coarse) { // the lighter detail looks almost the same, and far better than pictures
          took = await measure(coarse = true);
          reason += ' / ' + Math.round(took) + ' ms';
        }
        if (took !== null && took <= limit(coarse)) reason = '';
        draws = took !== null && took <= calm;
        heavy = took > limit(coarse) * 4 ? heavy + 1 : 0; // twice in a row is no passing moment, and trying holds the page up
      }
      if (lost) { reason = 'lost'; draws = false; }
    } catch (error) {
      if (!view) failed++;
      reason = error.message.slice(0, 80);
      console.warn('Showing stored pictures of the room:', error.message);
    }
    busy = false;
    if (!reason) return good();
    less(draws ? 'calm' : 'pictures', reason);
    if (wanted) { wanted = false; return attempt(true); }
    if (heavy < 2 && tries < waits.length) timer = setTimeout(attempt, waits[tries++]);
  }

  if (force === 'pictures') less('pictures', '');
  else {
    attempt();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && heavy < 2) attempt(); }); // back from another app
  }
  return {
    // After someone chose another detail, or asked for 3D. A page that lost the chip for good needs to be opened again.
    again() {
      if (force === 'pictures') return;
      if (lost) location.reload();
      else attempt(true);
    },
  };
}
