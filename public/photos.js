// Photos the two of you show each other for a day. A new one floats over the other
// person; the picture on the wall keeps today's. The server hands them only to the
// two accounts that are paired, so they are fetched with the token, never by a link.
const LIFE = 24 * 60 * 60_000;
const LONGEST = 1600; // pixels along the longer side
const BIGGEST = 1_400_000; // bytes; the server takes a little more
const toldKey = 'body-doubling:photos-told'; // which hearts and waves on your photos you were told about

// The app on Andrew's phone can only open the camera from version 2 on.
const app = /NearoApp(?:\/(\d+))?/.exec(navigator.userAgent);
export const cameraFits = !app || Number(app[1] ?? 1) >= 2;

// The photo drawn again, smaller and upright. Drawing leaves behind everything the
// camera wrote next to the picture, such as where it was taken.
export async function shrink(file) {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; // behind see-through pictures
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.8, .6, .4]) {
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
      if (blob?.type === 'image/jpeg' && blob.size <= BIGGEST) return blob;
    }
    throw new Error('too big');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const uuid = () => {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};

// stage: the room's element. api, t, notify: from app.js. paired: whether there is
// someone to show photos to. friend: their name. waits: whether news waits until the
// focus ends. now: the server's time. came(): a new photo; reacted(kind): they
// answered one of yours. changed(): something to draw again.
export function createPhotos({ stage, api, t, notify, paired, friend, waits, now, came, reacted, changed }) {
  const find = id => stage.querySelector('#' + id);
  const view = find('photo-view'), picture = find('photo-picture'), who = find('photo-who'), when = find('photo-when'), steps = find('photo-steps'), answers = find('photo-answers');
  const grid = find('photos'), bubble = find('photo-new'), camera = find('photo-camera'), anyPhoto = find('photo-any');
  const buttons = Object.fromEntries(['close', 'heart', 'wave', 'remove', 'again', 'send', 'next', 'back'].map(name => [name, find('photo-' + name)]));
  let list = [], loaded = false;
  let draft = null; // { id, blob, url, from }: taken but not sent yet
  let showing = null; // { ids, at }: the photos being looked through
  let opener = null, sentUntil = 0;
  const urls = new Map(); // id -> promise of an address for the picture

  const fresh = () => list.filter(photo => now() - photo.at < LIFE);
  const byId = id => fresh().find(photo => photo.id === id);
  const unseen = () => fresh().filter(photo => !photo.mine && !photo.seen);

  function urlOf(id) {
    if (!urls.has(id)) {
      const loading = api('/api/photos/' + id, { timeout: 30_000 }).then(async response => {
        if (!response.ok) throw new Error(response.status);
        return URL.createObjectURL(await response.blob());
      });
      loading.catch(() => urls.delete(id)); // so the next look tries again
      urls.set(id, loading);
    }
    return urls.get(id);
  }
  function forget() {
    for (const [id, loading] of urls) {
      if (byId(id)) continue;
      urls.delete(id);
      loading.then(url => URL.revokeObjectURL(url), () => {});
    }
  }
  // Fills an image, unless it was given another photo in the meantime.
  function fill(image, id) {
    if (image.dataset.photo === id && image.hasAttribute('src')) return;
    image.dataset.photo = id;
    image.removeAttribute('src');
    urlOf(id).then(url => { if (image.dataset.photo === id) image.src = url; }, () => {
      if (image.dataset.photo === id && showing && image === picture) notify(t('photoFail'));
    });
  }

  let asked = 0;
  async function load() {
    const mine = ++asked;
    if (!paired()) {
      list = [];
      forget();
      return draw();
    }
    try {
      const response = await api('/api/photos');
      if (!response.ok || mine !== asked) return;
      const next = (await response.json()).photos, known = new Set(list.map(photo => photo.id));
      if (mine !== asked) return;
      const news = loaded && next.some(photo => !photo.mine && !photo.seen && !known.has(photo.id));
      list = next;
      loaded = true;
      forget();
      draw();
      if (news && !waits()) came();
    } catch {} // asked again at the next connection
  }

  function tellAnswers() {
    if (waits() || !fresh().some(({ mine, heart, wave }) => mine && (heart || wave))) return;
    let told = {};
    try { told = JSON.parse(localStorage.getItem(toldKey)) ?? {}; } catch {}
    const next = {}, news = new Set();
    for (const { id, mine, heart, wave } of fresh()) {
      if (!mine || !(heart || wave)) continue;
      next[id] = (heart ? 'h' : '') + (wave ? 'w' : '');
      if (heart && !told[id]?.includes?.('h')) news.add('heart');
      if (wave && !told[id]?.includes?.('w')) news.add('wave');
    }
    if (!news.size) return;
    try { localStorage.setItem(toldKey, JSON.stringify(next)); } catch {}
    notify(t('photoAnswered', friend(), news.has('heart'), news.has('wave')), 8000);
    for (const kind of news) reacted(kind);
  }

  // ---- Over the people in the room, and behind the picture on the wall.
  function draw() {
    const on = paired();
    grid.hidden = !on;
    find('album-panel').classList.toggle('shared', on);
    if (on) {
      const photos = fresh(), key = photos.map(photo => photo.id + (photo.mine || photo.seen)).join() + t('photoAny');
      if (grid.dataset.key !== key) {
        grid.dataset.key = key;
        const add = anyPhoto.parentNode;
        for (const old of [...grid.children]) if (old !== add) old.remove();
        for (const photo of photos) {
          const button = document.createElement('button'), image = new Image();
          button.dataset.photo = photo.id;
          button.className = photo.mine || photo.seen ? '' : 'new';
          button.ariaLabel = (photo.mine ? t('you') : friend()) + ' · ' + ago(photo.at);
          image.alt = '';
          button.append(image);
          add.before(button);
        }
        if (!grid.closest('[hidden]')) fillGrid();
      }
    } else grid.dataset.key = '';
    if (showing && !showing.ids.some(byId)) close();
    changed();
  }
  function fillGrid() {
    for (const button of grid.querySelectorAll('[data-photo]')) if (button.tagName === 'BUTTON') fill(button.firstChild, button.dataset.photo);
  }

  // Called with every drawing of the room. theirs, mine: the elements of the two people.
  function float(theirs, mine) {
    if (paired()) tellAnswers();
    const sent = Date.now() < sentUntil && fresh().find(photo => photo.mine);
    const next = sent || (paired() && !waits() && unseen()[0]);
    bubble.hidden = !next;
    if (!next) return;
    const home = sent ? mine : theirs;
    if (bubble.parentNode !== home) home.append(bubble);
    fill(bubble.firstElementChild, next.id);
    const label = sent ? t('photoSent') : t('photoNew', friend());
    if (bubble.ariaLabel !== label) bubble.ariaLabel = label;
    bubble.classList.toggle('sent', Boolean(sent));
    // Just above the name, however many lines it has.
    const above = 4 - home.querySelector('.bubble').offsetTop + 'px';
    if (bubble.style.bottom !== above) bubble.style.bottom = above;
  }

  // ---- Looking at one.
  const ago = at => {
    const minutes = Math.max(0, Math.floor((now() - at) / 60_000));
    return minutes < 1 ? t('photoNow') : minutes < 60 ? t('photoMinutes', minutes) : t('photoHours', Math.floor(minutes / 60));
  };
  function open(mode, from) {
    if (view.hidden) opener = from ?? null;
    view.hidden = false;
    view.dataset.mode = mode;
    stage.classList.add('looking');
    find('notice').classList.remove('shown'); // what brought you here is not said over the photo
  }
  function close() {
    if (view.hidden) return;
    view.hidden = true;
    view.removeAttribute('aria-busy');
    stage.classList.remove('looking');
    showing = null;
    if (draft) URL.revokeObjectURL(draft.url);
    draft = null;
    picture.removeAttribute('src');
    delete picture.dataset.photo;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
    changed();
  }
  function look(ids, at, from) {
    showing = { ids, at };
    open('look', from);
    drawView();
    buttons.close.focus({ preventScroll: true });
  }
  function drawView() {
    const photo = byId(showing.ids[showing.at]);
    if (!photo) return step(1);
    const { mine, seen, heart, wave } = photo;
    fill(picture, photo.id);
    who.textContent = mine ? t('you') : friend();
    when.textContent = ago(photo.at);
    picture.alt = who.textContent + ' · ' + when.textContent;
    steps.replaceChildren(...showing.ids.map((_, i) => Object.assign(document.createElement('i'), { className: i <= showing.at ? 'on' : '' })));
    for (const [button, on] of [[buttons.heart, heart], [buttons.wave, wave]]) {
      button.hidden = mine;
      button.setAttribute('aria-pressed', String(on));
      button.disabled = on;
    }
    buttons.remove.hidden = !mine;
    answers.hidden = !mine;
    answers.textContent = [seen && t('photoSeen'), heart && '❤️', wave && '👋'].filter(Boolean).join(' ');
    if (!mine && !seen) answer(photo, {});
  }
  function step(by) {
    if (!showing) return;
    const next = showing.at + by;
    if (next < 0) return;
    if (next >= showing.ids.length) return close();
    showing.at = next;
    drawView();
  }
  // Opening a photo tells its sender it was seen; a heart or a wave goes the same way.
  async function answer(photo, kinds) {
    const before = { ...photo };
    Object.assign(photo, { seen: true }, kinds);
    draw();
    try {
      const response = await api('/api/photos/' + photo.id, { method: 'POST', body: kinds });
      if (!response.ok && response.status !== 404) throw new Error(response.status);
    } catch {
      Object.assign(photo, before, { seen: true }); // seen here; the server hears it with the next look
      if (Object.keys(kinds).length) notify(t('photoFail'));
      if (showing) drawAnswers(photo);
    }
  }
  function drawAnswers(photo) {
    if (showing?.ids[showing.at] !== photo.id) return;
    for (const [button, on] of [[buttons.heart, photo.heart], [buttons.wave, photo.wave]]) {
      button.setAttribute('aria-pressed', String(on));
      button.disabled = on;
    }
  }
  function giveAnswer(kind) {
    const photo = showing && byId(showing.ids[showing.at]);
    if (!photo || photo.mine || photo[kind]) return;
    answer(photo, { [kind]: true });
    drawAnswers(photo);
  }

  // ---- Taking and sending one.
  async function take(input) {
    const file = input.files[0];
    input.value = ''; // the same photo can be picked again
    if (!file) return;
    try {
      const blob = await shrink(file);
      if (draft) URL.revokeObjectURL(draft.url);
      draft = { id: uuid(), blob, url: URL.createObjectURL(blob), from: input };
    } catch {
      return notify(t('photoBad'));
    }
    showing = null;
    open('check');
    steps.replaceChildren();
    who.textContent = t('photoTo', friend());
    when.textContent = picture.alt = '';
    delete picture.dataset.photo;
    picture.src = draft.url;
    buttons.send.focus({ preventScroll: true });
  }
  async function send() {
    if (!draft || view.ariaBusy === 'true') return;
    const { id, blob } = draft;
    view.ariaBusy = 'true';
    buttons.send.disabled = buttons.again.disabled = true;
    let problem = 'photoNotSent';
    try {
      // Free hosting can take a minute to wake up.
      const response = await api('/api/photos/' + id, { method: 'PUT', body: blob, timeout: 90_000 });
      if (response.ok) problem = '';
      else if (response.status === 409) problem = (await response.json()).problem === 'full' ? 'photoFull' : 'photoAlone';
    } catch {}
    view.ariaBusy = null;
    buttons.send.disabled = buttons.again.disabled = false;
    if (problem) return notify(t(problem), 6000); // it stays here, to send again
    if (draft?.id === id) close();
    sentUntil = Date.now() + 6000;
    if (!byId(id)) list = [{ id, mine: true, at: now(), seen: false, heart: false, wave: false }, ...list];
    urls.set(id, Promise.resolve(URL.createObjectURL(blob)));
    draw();
    notify(t('photoSentTo', friend()));
  }
  async function remove() {
    const photo = showing && byId(showing.ids[showing.at]);
    if (!photo?.mine) return;
    buttons.remove.disabled = true;
    try {
      const response = await api('/api/photos/' + photo.id, { method: 'DELETE' });
      if (!response.ok) throw new Error(response.status);
      list = list.filter(other => other !== photo);
      forget();
      close();
      draw();
    } catch { notify(t('photoFail')); }
    buttons.remove.disabled = false;
  }

  for (const input of [camera, anyPhoto]) input.addEventListener('change', () => take(input));
  bubble.addEventListener('click', () => {
    const photo = byId(bubble.firstElementChild.dataset.photo);
    if (!photo) return;
    look(photo.mine ? [photo.id] : unseen().reverse().map(({ id }) => id), 0, null); // oldest first
  });
  grid.addEventListener('click', event => {
    const button = event.target.closest('button[data-photo]');
    if (!button) return;
    const ids = fresh().map(({ id }) => id);
    if (ids.includes(button.dataset.photo)) look(ids, ids.indexOf(button.dataset.photo), button);
  });
  buttons.close.addEventListener('click', close);
  buttons.next.addEventListener('click', () => step(1));
  buttons.back.addEventListener('click', () => step(-1));
  buttons.heart.addEventListener('click', () => giveAnswer('heart'));
  buttons.wave.addEventListener('click', () => giveAnswer('wave'));
  buttons.remove.addEventListener('click', remove);
  buttons.send.addEventListener('click', send);
  buttons.again.addEventListener('click', () => { if (view.ariaBusy !== 'true') draft.from.click(); }); // the old one stays until there is a new one
  view.addEventListener('keydown', event => {
    event.stopPropagation(); // the room behind does not turn or close
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight' && showing) step(1);
    else if (event.key === 'ArrowLeft' && showing) step(-1);
    else if (event.key === 'Tab') { // stays in here
      const all = [...view.querySelectorAll('button')].filter(button => button.checkVisibility() && !button.disabled);
      const end = event.shiftKey ? all[0] : all.at(-1);
      if (event.target !== end) return;
      event.preventDefault();
      (event.shiftKey ? all.at(-1) : all[0]).focus();
    }
  });

  return { load, draw, float, fillGrid, close, isOpen: () => !view.hidden };
}
