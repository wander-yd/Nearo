// Live pictures between the paired two: no sound, and nothing is kept. The picture goes straight from
// one browser to the other; the server only passes on what they need to find each other.
// Each camera has a link of its own, made by the one who shows and only while the other one watches.
const placeKey = 'body-doubling:film-place'; // where the small picture is: corner or head
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }]; // tells a browser its own address, sees no picture
const sizes = { small: { scaleResolutionDownBy: 2, maxBitrate: 250_000, maxFramerate: 15 }, large: { scaleResolutionDownBy: 1, maxBitrate: 800_000, maxFramerate: 24 } };
const TOO_LONG = 15_000; // a link that takes longer is said not to work, while it keeps trying

// The Android app can open the camera for a page from version 11 on. Before that it only shows the other one's.
const canShow = () => Number(/NearoApp(?:\/(\d+))?/.exec(navigator.userAgent)?.slice(1).map(version => version ?? 0) ?? 11) >= 11 && Boolean(navigator.mediaDevices?.getUserMedia);
const canLink = 'RTCPeerConnection' in globalThis;

// friend: what the server says about them, or null. size, setSize: off, small or large, for what you are
// doing now. seat(): their element in the room, or null while it is hidden. send(data): to the server.
export function createFilm({ stage, t, notify, paired, friend, name, size, setSize, seat, send, isPhone, changed }) {
  const find = id => stage.querySelector('#' + id);
  const cam = find('cam'), seen = find('cam-seen'), mirror = find('cam-preview'), go = find('cam-go'), flip = find('cam-flip'), problem = find('cam-problem');
  const their = find('their'), picture = their.querySelector('video'), words = find('their-words'), off = find('their-off');
  let stream = null, live = false, facing = 'user', opening = 0, looking = false; // looking: the panel with your own picture is open
  let told = ''; // what the server last heard
  // In the Android app the camera goes on behind other apps while the floating room is there (Film.java says so).
  const app = window.nearoFilm ?? null;
  let stays = true, saidApp = 'off', rested = false; // rested: the camera was let go of, and opens again with Nearo
  if (app) {
    app.onmessage = ({ data }) => {
      if (data === 'stop') stop(); else stays = data === 'stay';
      changed();
    };
    app.postMessage('off'); // a new page starts without
    document.addEventListener('visibilitychange', () => changed());
  }
  const shown = () => (app && live ? stays : !document.hidden);
  let out = null, into = null; // the links for your picture and for theirs: { n, peer, size, since, works, last }
  let tries = 0, again = 0;
  let place = 'corner';
  try { if (localStorage.getItem(placeKey) === 'head') place = 'head'; } catch {}

  // ---- Your own camera. It opens with its panel, for you alone, and the other one sees it once you say so.
  async function open() {
    const mine = ++opening;
    problem.hidden = true;
    rested = false;
    let next = null;
    try {
      next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 24 }, facingMode: facing } });
    } catch (error) {
      if (mine !== opening) return;
      stop();
      problem.textContent = t({ NotAllowedError: app ? 'filmBlockedApp' : 'filmBlocked', NotFoundError: 'filmNone' }[error.name] ?? 'filmBusy');
      problem.hidden = false;
      return changed();
    }
    if (mine !== opening) return void next.getTracks().forEach(track => track.stop());
    stream = next;
    const [track] = stream.getVideoTracks();
    track.addEventListener('ended', () => { // unplugged, or no longer allowed
      if (stream !== next) return;
      const was = live;
      stop();
      if (was) notify(t('filmStopped'));
      changed();
    });
    mirror.srcObject = stream;
    mirror.play().catch(() => {});
    out?.peer.getSenders()[0]?.replaceTrack(track).catch(() => {});
    if (isPhone) navigator.mediaDevices.enumerateDevices().then(all => { flip.hidden = all.filter(({ kind }) => kind === 'videoinput').length < 2; }, () => {});
    changed();
  }
  function release() {
    const old = stream;
    stream = null;
    old?.getTracks().forEach(track => track.stop());
    mirror.srcObject = null;
  }
  function stop() {
    opening++;
    live = rested = false;
    release();
  }

  // ---- The links.
  function hang(link) {
    if (!link) return null;
    link.peer.onicecandidate = link.peer.onconnectionstatechange = link.peer.ontrack = null;
    link.peer.close();
    return null;
  }
  function link(n, side) {
    const peer = new RTCPeerConnection({ iceServers: STUN });
    peer.onicecandidate = ({ candidate }) => { if (candidate?.candidate) send({ film: { n, side, ice: { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex } } }); };
    return { n, peer, since: Date.now(), works: false, last: Promise.resolve() };
  }
  // One thing after the other, so that an address never comes before the link it belongs to.
  const next = (one, step) => { one.last = one.last.then(step).catch(error => console.warn('Camera link:', error.message)); };
  function call(want) {
    const one = out = link(Math.floor(Math.random() * 2 ** 40), 'cam');
    const [track] = stream.getVideoTracks();
    one.size = want;
    one.peer.addTransceiver(track, { direction: 'sendonly', sendEncodings: [sizes[want]] });
    one.peer.onconnectionstatechange = () => {
      const state = one.peer.connectionState;
      if (state === 'connected') { one.works = true; tries = 0; }
      if (state === 'disconnected') one.works = false;
      if (state === 'failed') { out = hang(out); wait(); }
      changed();
    };
    next(one, async () => {
      await one.peer.setLocalDescription();
      send({ film: { n: one.n, side: 'cam', sdp: one.peer.localDescription.sdp } });
    });
  }
  function wait() { again = Date.now() + Math.min(30_000, 2000 * 2 ** tries++); }
  function resize(want) {
    const [sender] = out.peer.getSenders(), now = sender.getParameters();
    if (!now.encodings?.length) return;
    Object.assign(now.encodings[0], sizes[want]);
    out.size = want;
    sender.setParameters(now).catch(() => {});
  }
  function hear({ n, side, sdp, ice }) {
    if (!canLink) return;
    if (side === 'cam' && sdp) {
      if (!wanted()) return;
      const since = into && !into.works ? into.since : Date.now(); // the same wait goes on through a new try
      hang(into);
      const one = into = link(n, 'eye');
      one.since = since;
      one.peer.ontrack = ({ track }) => {
        picture.srcObject = new MediaStream([track]);
        picture.play().catch(() => {});
      };
      one.peer.onconnectionstatechange = () => {
        one.works = one.peer.connectionState === 'connected';
        if (!one.works) one.since = Date.now();
        changed();
      };
      return next(one, async () => {
        await one.peer.setRemoteDescription({ type: 'offer', sdp });
        await one.peer.setLocalDescription();
        send({ film: { n, side: 'eye', sdp: one.peer.localDescription.sdp } });
      });
    }
    const one = side === 'cam' ? into : out; // what the one who watches says is about your picture
    if (one?.n !== n) return; // of a link that is over
    next(one, () => (sdp ? one.peer.setRemoteDescription({ type: 'answer', sdp }) : one.peer.addIceCandidate(ice)));
  }

  // ---- Everything follows from how things are now, whenever the page draws.
  const shows = () => (paired() && friend()?.cam) || null;
  const wanted = () => (canLink && shows() === 'on' && size() !== 'off' && !stage.ownerDocument.hidden ? size() : null);
  let asked = 0; // since when you have wanted to see it
  function draw() {
    if (live && !paired()) stop();
    // A phone that is put away stops its camera; on a computer you may be working in another window.
    const away = isPhone && !shown(), watch = wanted(), state = JSON.stringify({ cam: live ? (away ? 'away' : 'on') : null, watch });
    if (state !== told && send(JSON.parse(state))) told = state;
    const [track] = stream?.getVideoTracks() ?? [];
    if (track) track.enabled = !away;
    if (app) { // Android leaves the camera on until the page lets go of it
      if (saidApp !== (live ? 'on' : 'off')) app.postMessage(saidApp = live ? 'on' : 'off');
      if (away && stream) { release(); rested = true; }
      else if (!away && rested) open();
    }

    const want = live && !away ? friend()?.watch : null;
    if (!want) { out = hang(out); tries = again = 0; }
    else if (!out) { if (stream && Date.now() >= again) call(want); }
    else if (out.size !== want) resize(want);
    if (!watch) {
      into = hang(into);
      asked = 0;
      if (picture.srcObject) picture.srcObject = null;
    } else asked ||= Date.now();

    cam.hidden = !paired() || !canShow();
    cam.classList.toggle('live', live);
    seen.hidden = !live;
    const failing = want && !out?.works && (tries > 0 || Date.now() - (out?.since ?? 0) > TOO_LONG);
    say(seen, !live || !friend()?.online ? '' : !want ? t('filmLater') : out?.works ? t('filmSeen') : t(failing ? 'filmFail' : 'filmLinking'));
    say(go, live ? t('filmStop') : t('filmShow', name()));
    go.disabled = !stream;
    mirror.classList.toggle('mirrored', facing === 'user');
    drawTheirs(watch);
  }
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  function drawTheirs(watch) {
    const on = shows(), home = seat(), kind = size() === 'large' ? 'big' : size() === 'off' ? 'icon' : home ? place : 'corner';
    their.hidden = !on;
    const parent = on && home && ['head', 'icon'].includes(kind) ? home : stage;
    if (their.parentNode !== parent) parent === stage ? off.before(their) : parent.append(their);
    const works = Boolean(into?.works);
    their.className = kind + (parent === stage ? '' : ' over') + (picture.videoHeight > picture.videoWidth ? ' tall' : '') + (kind !== 'icon' && !works ? ' waiting' : '');
    say(words, kind === 'icon' || works ? '' : t(on === 'away' ? 'filmAway' : asked && Date.now() - Math.max(asked, into?.since ?? 0) > TOO_LONG ? 'filmFail' : 'filmLinking'));
    const label = t({ big: 'filmSmaller', icon: 'filmLook' }[kind] ?? 'filmBigger', name());
    if (their.ariaLabel !== label) their.ariaLabel = label;
    off.hidden = !on || kind !== 'big';
    stage.classList.toggle('big-film', Boolean(on) && kind === 'big');
    stage.classList.toggle('head-film', Boolean(on) && kind === 'head');
    if (watch && picture.srcObject && picture.paused) picture.play().catch(() => {}); // moving it on the page stops it
  }

  // ---- The small picture can be dragged between the corner and the place over their head.
  let hold = null, moved = false;
  their.addEventListener('pointerdown', event => {
    moved = false;
    if (size() !== 'small' || !seat()) return;
    hold = { x: event.clientX, y: event.clientY };
    their.setPointerCapture(event.pointerId);
    event.stopPropagation(); // the room behind does not turn
  });
  their.addEventListener('pointermove', event => {
    if (!hold) return;
    const x = event.clientX - hold.x, y = event.clientY - hold.y;
    if (!moved && Math.hypot(x, y) < 8) return;
    moved = true;
    their.style.translate = `${x}px ${y}px`;
  });
  const drop = event => {
    if (!hold) return;
    hold = null;
    their.style.translate = '';
    const home = seat();
    if (!moved || !home || event.type === 'pointercancel') return;
    const at = home.getBoundingClientRect();
    place = Math.hypot(event.clientX - at.left, event.clientY - at.top + 40) < 95 ? 'head' : 'corner';
    try { localStorage.setItem(placeKey, place); } catch {}
    changed();
  };
  their.addEventListener('pointerup', drop);
  their.addEventListener('pointercancel', drop);
  their.addEventListener('click', () => { if (moved) moved = false; else setSize(size() === 'small' ? 'large' : 'small'); });
  off.addEventListener('click', () => setSize('off'));
  flip.addEventListener('click', () => {
    facing = facing === 'user' ? 'environment' : 'user';
    release(); // a phone opens only one at a time
    open();
  });

  return {
    draw, hear,
    // Shows your own picture in the panel, or puts the camera away again if nobody was to see it.
    look() { looking = true; if (stream) mirror.play().catch(() => {}); else open(); },
    leave() { looking = false; if (!live) { stop(); problem.hidden = true; } },
    // The big button: true when it is done.
    press() {
      if (live) stop();
      else if (stream) live = true;
      else return false;
      changed();
      return true;
    },
    connected() { told = ''; }, // the server starts anew with each connection
    live: () => live,
    looking: () => looking,
  };
}
