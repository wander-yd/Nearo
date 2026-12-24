// Your own day: what you were doing and when. It is kept in this browser only
// and never sent anywhere; the friend and the server see just the current status.
//
// A day is a list of spans [kind, start, end], oldest first, none overlapping.
const key = 'body-doubling:day';
const joined = 2000; // spans of one kind this close together are one span
// Phones freeze a page in the background, so a status you picked still counts
// after a silence this long. After a longer one nobody knows, and the time stays empty.
export const longestSilence = 2 * 60 * 60_000;
const awake = 2 * 60_000; // a page in the background still runs about once a minute
// "Here" means you are, so it needs the page. Saying you go to sleep or out means
// leaving it: that counts until you are back.
const silenceFor = status => ({ here: awake, sleep: Infinity, out: Infinity })[status] ?? longestSilence;
const saveEvery = 15_000;

// The start of today, or another hour of today; 24 is the end of it.
export function midnight(now, hour = 0) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour).getTime();
}

// Anything malformed, from the future or from before today is dropped.
export function cleanSpans(list, now) {
  const from = midnight(now), result = [];
  for (const span of Array.isArray(list) ? list : []) {
    if (!Array.isArray(span)) continue;
    const [kind, start, end] = span;
    if (typeof kind !== 'string' || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    const a = Math.max(start, from, result.at(-1)?.[2] ?? 0), b = Math.min(end, now);
    if (b > a) result.push([kind, a, b]);
  }
  return result;
}

function add(spans, kind, start, end) {
  if (end <= start) return;
  const last = spans.at(-1);
  if (last?.[0] === kind && start - last[2] < joined) last[2] = end;
  else spans.push([kind, start, end]);
}

// Adds what happened from `since`, the last moment the page was awake, to `now`.
// timerAt(time) is the kind a timer gives at that moment ('focus', 'rest' for its
// break) or null; turns are the moments it changes. status is what you had picked at `since`.
export function catchUp(spans, { since, now, timerAt, turns, status }) {
  const silence = now - since, moments = [since, ...turns.filter(t => t > since && t < now).sort((a, b) => a - b), now];
  for (let i = 1; i < moments.length; i++) {
    const from = moments[i - 1], to = moments[i], timed = timerAt((from + to) / 2);
    // A timer keeps running while you are away.
    if (timed) add(spans, timed, from, to);
    else if (silence <= silenceFor(status)) add(spans, status, from, to);
  }
}

// Milliseconds per kind.
export function totals(spans) {
  const sums = new Map();
  for (const [kind, start, end] of spans) sums.set(kind, (sums.get(kind) ?? 0) + end - start);
  return sums;
}

export function createDay() {
  let spans = [], since = 0, was = null; // was: the status at `since`
  let saved = 0, writing = false, stopped = false;
  function load(now) {
    try {
      const kept = JSON.parse(localStorage.getItem(key));
      spans = cleanSpans(kept?.spans, now);
      since = Number.isFinite(kept?.since) && kept.since <= now ? kept.since : now;
      was = typeof kept?.status === 'string' ? kept.status : null;
    } catch { since = now; }
  }
  function save(now) {
    saved = now;
    try { localStorage.setItem(key, JSON.stringify({ since, status: was, spans })); } catch {}
  }
  // Only one tab writes: the one you looked at last. It takes over from the others.
  function takeOver() {
    if (stopped || writing) return;
    const start = () => { load(Date.now()); writing = true; };
    if (!navigator.locks) return start();
    navigator.locks.request(key, { steal: true }, () => { start(); return new Promise(() => {}); })
      .catch(() => { writing = false; });
  }
  takeOver();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) takeOver(); });
  addEventListener('pagehide', () => { if (writing) save(Date.now()); });

  return {
    // Called all the time with what is going on now.
    note({ timerAt, turns, status }) {
      if (!writing) return;
      const now = Date.now(), before = spans.length, last = spans.at(-1)?.[0], changed = was !== status;
      if (now < since) since = now; // the device's clock was set back
      const from = Math.max(since, midnight(now));
      catchUp(spans, { since: from, now, timerAt, turns, status: was ?? status });
      since = now;
      was = status;
      spans = cleanSpans(spans, now);
      if (changed || spans.length !== before || spans.at(-1)?.[0] !== last || now - saved > saveEvery) save(now);
    },
    today() {
      if (!writing) load(Date.now());
      return spans;
    },
    // This room was opened on another device: that one is where you are now.
    stop() {
      if (writing) save(Date.now());
      writing = false;
      stopped = true;
    },
  };
}
