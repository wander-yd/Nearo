// Live 3D or stored pictures? One bad moment, such as another app keeping the graphics chip busy
// while the page opens, must not leave the pictures up for the whole visit: tries again a few times.
const AGAIN = [2000, 8000, 30_000, 120_000]; // milliseconds between tries

// load(again): imports the view; again: '' or, after a failed import, something to add to the address, which a browser would not load twice.
// prepare(view): what has to be in the scene before trying it. rough(): draw it in standard detail.
// limit(): milliseconds one picture may take. use(view): called with null when pictures have to do, and with the view once it works.
export function start3d({ load, prepare, rough, limit, use, waits = AGAIN }) {
  let view = null, works = false, lost = false, told = false, hopeless = false, busy = false, tries = 0, failed = 0, timer = 0;
  const force = window.roomForce; // for tests, and for the desktop program, which always wants 3D

  function pictures() {
    if (told) return;
    told = true;
    use(null);
  }
  function good() { works = true; told = false; use(view); }
  function watch() {
    // Phones, iPhones above all, take the graphics chip away from a page in the background and may give it back.
    view.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; pictures(); });
    view.canvas.addEventListener('webglcontextrestored', () => setTimeout(() => { // after three.js has set itself up again
      lost = false;
      if (works) good();
      else attempt();
    }));
  }
  async function attempt() {
    if (works || busy || lost) return;
    clearTimeout(timer);
    busy = true;
    try {
      if (!view) {
        view = await load(failed ? '?' + failed : '');
        watch();
      }
      prepare(view);
      if (view.start(0, rough())) {
        // Drawing without a graphics chip works but would keep the processor busy.
        const took = force === 'live' ? 0 : view.measure(rough());
        hopeless = took > limit() * 4; // that is no passing moment, and trying holds the page up
        if (took <= limit()) good();
      }
    } catch (error) {
      if (!view) failed++;
      console.warn('Showing stored pictures of the room:', error.message);
    }
    busy = false;
    if (works) return;
    pictures();
    if (!hopeless && tries < waits.length) timer = setTimeout(attempt, waits[tries++]);
  }

  if (force === 'pictures') pictures();
  else {
    attempt();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !hopeless) attempt(); }); // back from another app
  }
  return {
    // After someone chose another detail.
    again() { if (force !== 'pictures') attempt(); },
  };
}
