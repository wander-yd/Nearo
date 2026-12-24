// Your own day: what you were doing and when, for the last 24 hours. It is kept in this browser only
// and never sent anywhere; the friend and the server see just the current status.
//
// It is a list of spans [kind, start, end], oldest first, none overlapping.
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
const kept = 24 * 60 * 60_000;

// The start of today.
export function midnight(now) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// What is left of the spans from a moment on.
export const since = (spans, from) => spans.filter(span => span[2] > from).map(([kind, start, end]) => [kind, Math.max(start, from), end]);

// Anything malformed, from the future or older than a day is dropped.
export function cleanSpans(list, now) {
  const from = now - kept, result = [];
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
  let spans = [], last = 0, was = null; // last: when the page was last awake; was: the status then
  let saved = 0, writing = false, stopped = false;
  function load(now) {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      spans = cleanSpans(stored?.spans, now);
      last = Number.isFinite(stored?.since) && stored.since <= now ? stored.since : now;
      was = typeof stored?.status === 'string' ? stored.status : null;
    } catch { last = now; }
  }
  function save(now) {
    saved = now;
    try { localStorage.setItem(key, JSON.stringify({ since: last, status: was, spans })); } catch {}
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
      const now = Date.now(), before = spans.length, kind = spans.at(-1)?.[0], changed = was !== status;
      if (now < last) last = now; // the device's clock was set back
      const from = Math.max(last, now - kept);
      catchUp(spans, { since: from, now, timerAt, turns, status: was ?? status });
      last = now;
      was = status;
      spans = cleanSpans(spans, now);
      if (changed || spans.length !== before || spans.at(-1)?.[0] !== kind || now - saved > saveEvery) save(now);
    },
    recent() {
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
