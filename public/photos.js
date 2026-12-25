// Photos the two of you show each other for a day, or longer when their sender keeps
// them. A new one floats over the other person; the picture on the wall leads to today's
// and the kept ones. The server hands them only to the two accounts that are paired, and
// only their devices can open them (lock.js).
import { forgetDevice, keyFor, openKey, openPart, openWords, sealPhoto, thisDevice, toBase64 } from '/lock.js';
const LIFE = 24 * 60 * 60_000;
const LONGEST = 1600; // pixels along the longer side
const BIGGEST = 1_400_000; // bytes; the server takes a little more
const SMALL = 240; // pixels, for the panel
const toldKey = 'body-doubling:photos-told'; // which hearts and waves on your photos you were told about

// The app on Andrew's phone can only open the camera from version 2 on.
const app = /NearoApp(?:\/(\d+))?/.exec(navigator.userAgent);
export const cameraFits = !app || Number(app[1] ?? 1) >= 2;
// The app has no downloads of its own; it saves pictures when it offers to.
const canSave = () => !app || Boolean(window.nearoSave);
export { forgetDevice };

// The photo drawn again, smaller and upright. Drawing leaves behind everything the
// camera wrote next to the picture, such as where it was taken.
export async function shrink(file, longest = LONGEST) {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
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
  const words = find('photo-words'), say = find('photo-say'), keptGrid = find('photos-kept'), keptTitle = find('photos-kept-title');
  const grid = find('photos'), bubble = find('photo-new'), camera = find('photo-camera'), anyPhoto = find('photo-any');
  const buttons = Object.fromEntries(['close', 'heart', 'wave', 'remove', 'again', 'send', 'next', 'back', 'keep', 'save'].map(name => [name, find('photo-' + name)]));
  let list = [], loaded = false;
  let devices = [], registered = false;
  const keys = new Map(); // id -> the photo's key, for those this device can open
  let draft = null; // { id, blob, small, url, from }: taken but not sent yet
  let showing = null; // { ids, at }: the photos being looked through
  let opener = null, sentUntil = 0, unsure = ''; // unsure: the kept photo whose bin was pressed once
  const urls = new Map(); // id, or id/small -> promise of an address for the picture

  const today = photo => now() - photo.at < LIFE;
  const fresh = () => list.filter(photo => photo.kept || today(photo));
  // Those from before the lock have no key and need none.
  const opens = photo => !photo.sealed || keys.has(photo.id);
  const byId = id => fresh().find(photo => photo.id === id);
  const unseen = () => fresh().filter(photo => !photo.mine && !photo.seen && opens(photo));

  function urlOf(id, small) {
    const photo = byId(id), part = small && photo?.sealed ? '/small' : '', name = id + part;
    if (!urls.has(name)) {
      const loading = api('/api/photos/' + name, { timeout: 30_000 }).then(async response => {
        if (!response.ok) throw new Error(response.status);
        const bytes = await response.arrayBuffer();
        return URL.createObjectURL(new Blob([photo.sealed ? await openPart(keys.get(id), id, part ? 'small' : 'picture', bytes) : bytes], { type: 'image/jpeg' }));
      });
      loading.catch(() => urls.delete(name)); // so the next look tries again
      urls.set(name, loading);
    }
    return urls.get(name);
  }
  function forget() {
    for (const id of keys.keys()) if (!byId(id)) keys.delete(id);
    for (const [name, loading] of urls) {
      if (byId(name.split('/')[0])) continue;
      urls.delete(name);
      loading.then(url => URL.revokeObjectURL(url), () => {});
    }
  }
  // Fills an image, unless it was given another photo in the meantime.
  function fill(image, id, small) {
    if (image.dataset.photo === id && image.hasAttribute('src')) return;
    image.dataset.photo = id;
    image.removeAttribute('src');
    const photo = byId(id);
    if (!photo || !opens(photo)) return;
    urlOf(id, small).then(url => { if (image.dataset.photo === id) image.src = url; }, () => {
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
      const device = await thisDevice();
      if (!registered) registered = (await api('/api/photo-device', { method: 'PUT', body: { key: device.key } })).ok;
      const response = await api('/api/photos?device=' + device.id);
      if (!response.ok || mine !== asked) return;
      const answer = await response.json(), next = answer.photos, known = new Set(list.filter(opens).map(photo => photo.id));
      for (const photo of next) {
        if (!photo.sealed) continue;
        const before = list.find(old => old.id === photo.id);
        if (before && before.words !== photo.words) keys.delete(photo.id); // sent again, with another key
        try {
          if (!keys.has(photo.id) && photo.key) keys.set(photo.id, await openKey(photo.id, photo.key));
          photo.said = keys.has(photo.id) ? (before?.words === photo.words && before.said) || await openWords(keys.get(photo.id), photo.id, photo.words) : '';
        } catch { keys.delete(photo.id); } // shown as locked
      }
      if (mine !== asked) return;
      const news = loaded && next.some(photo => !photo.mine && !photo.seen && !known.has(photo.id) && opens(photo));
      list = next;
      devices = answer.devices;
      loaded = true;
      forget();
      draw();
      if (news && !waits()) came();
      handOver();
    } catch {} // asked again at the next connection
  }

  // Another device of the two is new, or lost its keys: this one gives it what it can open.
  let handing = false;
  async function handOver() {
    if (handing) return;
    handing = true;
    try {
      const given = [], helped = new Set();
      for (const photo of list) {
        if (!photo.sealed || !keys.has(photo.id)) continue;
        for (const id of photo.missing) {
          const device = devices.find(other => other.id === id);
          if (!device) continue;
          given.push({ photo: photo.id, device: id, key: await keyFor(device, photo.id, keys.get(photo.id)) });
          helped.add(device);
        }
        photo.missing = [];
      }
      for (let i = 0; i < given.length; i += 80) {
        const response = await api('/api/photo-keys', { method: 'POST', body: given.slice(i, i + 80) });
        if (!response.ok) return; // the next look tries again
      }
      // Said out loud, so that neither of you is surprised by a device you don't know.
      if (helped.size) notify([...helped].some(device => !device.mine) ? t('photoDevice', friend()) : t('photoDeviceMine'), 8000);
    } catch {} finally { handing = false; }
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
      const key = fresh().map(photo => photo.id + (photo.mine || photo.seen) + photo.kept + today(photo) + opens(photo)).join() + t('photoAny');
      if (grid.dataset.key !== key) {
        grid.dataset.key = key;
        const add = anyPhoto.parentNode;
        for (const old of [...grid.children, ...keptGrid.children]) if (old !== add) old.remove();
        for (const photo of fresh()) {
          const button = document.createElement('button'), image = new Image();
          button.dataset.photo = photo.id;
          button.className = [!photo.mine && !photo.seen && 'new', photo.kept && 'kept', !opens(photo) && 'locked'].filter(Boolean).join(' ');
          button.ariaLabel = (photo.mine ? t('you') : friend()) + ' · ' + ago(photo.at) + (opens(photo) ? '' : ' · ' + t('photoLocked'));
          image.alt = '';
          button.append(image);
          if (today(photo)) add.before(button);
          else keptGrid.append(button);
        }
        if (!grid.closest('[hidden]')) fillGrid();
      }
    } else grid.dataset.key = '';
    keptGrid.hidden = keptTitle.hidden = !on || !keptGrid.childElementCount;
    if (showing && !showing.ids.some(byId)) close();
    changed();
  }
  // Only what is on screen is fetched: there can be hundreds of kept ones.
  const near = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) { near.unobserve(target); fill(target.firstChild, target.dataset.photo, true); }
  }, { rootMargin: '80px' });
  function fillGrid() {
    near.disconnect();
    for (const button of stage.querySelectorAll('#photos button[data-photo], #photos-kept button[data-photo]')) near.observe(button);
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
    fill(bubble.firstElementChild, next.id, true);
    const label = sent ? t('photoSent') : t('photoNew', friend());
    if (bubble.ariaLabel !== label) bubble.ariaLabel = label;
    bubble.classList.toggle('sent', Boolean(sent));
  }

  // ---- Looking at one.
  const ago = at => {
    const minutes = Math.max(0, Math.floor((now() - at) / 60_000));
    return minutes < 1 ? t('photoNow') : minutes < 60 ? t('photoMinutes', minutes) : minutes < 24 * 60 ? t('photoHours', Math.floor(minutes / 60)) : new Date(at).toLocaleDateString(document.documentElement.lang, { year: 'numeric', month: 'short', day: 'numeric' });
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
    say.value = '';
    unsure = '';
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
    const { mine, seen, heart, wave, kept } = photo, open = opens(photo);
    if (unsure !== photo.id) unsure = '';
    view.classList.toggle('locked', !open);
    words.textContent = open ? photo.said ?? '' : t('photoLocked');
    fill(picture, photo.id);
    who.textContent = mine ? t('you') : friend();
    when.textContent = ago(photo.at);
    picture.alt = who.textContent + ' · ' + when.textContent;
    steps.replaceChildren(...(showing.ids.length > 20 ? [] : showing.ids).map((_, i) => Object.assign(document.createElement('i'), { className: i <= showing.at ? 'on' : '' })));
    for (const [button, on] of [[buttons.heart, heart], [buttons.wave, wave]]) {
      button.hidden = mine || !open;
      button.setAttribute('aria-pressed', String(on));
      button.disabled = on;
    }
    buttons.remove.hidden = !mine;
    buttons.keep.hidden = !mine || !photo.sealed || !open;
    buttons.keep.setAttribute('aria-pressed', String(Boolean(kept)));
    buttons.keep.disabled = kept && !today(photo); // letting go of an old one would delete it: that is the bin's work
    buttons.save.hidden = !mine || !open || !canSave();
    answers.hidden = !mine;
    answers.textContent = [seen && t('photoSeen'), heart && '❤️', wave && '👋'].filter(Boolean).join(' ');
    if (!mine && !seen && open) answer(photo, {});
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

  async function keep() {
    const photo = showing && byId(showing.ids[showing.at]);
    if (!photo?.mine) return;
    const kept = !photo.kept;
    buttons.keep.disabled = true;
    try {
      const response = await api('/api/photos/' + photo.id, { method: 'POST', body: { kept } });
      if (!response.ok) notify(t(response.status === 409 ? 'photoKeptFull' : 'photoFail'));
      else photo.kept = kept;
    } catch { notify(t('photoFail')); }
    buttons.keep.disabled = false;
    draw();
    if (showing) drawView();
  }
  // To the phone's photos where the browser can, otherwise as a download.
  async function save() {
    const photo = showing && byId(showing.ids[showing.at]);
    if (!photo) return;
    try {
      const url = await urlOf(photo.id), blob = await (await fetch(url)).blob();
      const file = new File([blob], 'nearo-' + new Date(photo.at).toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.jpg', { type: 'image/jpeg' });
      if (window.nearoSave) return window.nearoSave.postMessage(JSON.stringify({ name: file.name, photo: toBase64(await blob.arrayBuffer()) }));
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
    } catch (error) { if (error.name !== 'AbortError') notify(t('photoFail')); }
  }

  // ---- Taking and sending one.
  async function take(input) {
    const file = input.files[0];
    input.value = ''; // the same photo can be picked again
    if (!file) return;
    try {
      const blob = await shrink(file), small = await shrink(blob, SMALL);
      if (draft) URL.revokeObjectURL(draft.url);
      draft = { id: uuid(), blob, small, url: URL.createObjectURL(blob), from: input };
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
    const { id, blob, small } = draft, said = say.value.trim().slice(0, 60);
    view.ariaBusy = 'true';
    buttons.send.disabled = buttons.again.disabled = say.disabled = true;
    let problem = 'photoNotSent';
    try {
      // Free hosting can take a minute to wake up. This device is always among those that can open it.
      const own = await thisDevice();
      const sealed = await sealPhoto(id, { picture: blob, small, words: said }, [own, ...devices.filter(device => device.id !== own.id)]);
      const response = await api('/api/photos/' + id, { method: 'PUT', body: sealed, timeout: 90_000 });
      if (response.ok) problem = '';
      else if (response.status === 409) problem = (await response.json()).problem === 'full' ? 'photoFull' : 'photoAlone';
    } catch {}
    view.ariaBusy = null;
    buttons.send.disabled = buttons.again.disabled = say.disabled = false;
    if (problem) return notify(t(problem), 6000); // it stays here, to send again
    if (draft?.id === id) close();
    sentUntil = Date.now() + 6000;
    load(); // shows it over your own name
    notify(t('photoSentTo', friend()));
  }
  async function remove() {
    const photo = showing && byId(showing.ids[showing.at]);
    if (!photo?.mine) return;
    if (photo.kept && unsure !== photo.id) { // once gone, it is gone for both
      unsure = photo.id;
      return notify(t('photoRemoveSure'));
    }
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
  for (const one of [grid, keptGrid]) one.addEventListener('click', event => {
    const button = event.target.closest('button[data-photo]');
    if (!button) return;
    const ids = fresh().filter(photo => today(photo) === (one === grid)).map(({ id }) => id);
    if (ids.includes(button.dataset.photo)) look(ids, ids.indexOf(button.dataset.photo), button);
  });
  buttons.close.addEventListener('click', close);
  buttons.next.addEventListener('click', () => step(1));
  buttons.back.addEventListener('click', () => step(-1));
  buttons.heart.addEventListener('click', () => giveAnswer('heart'));
  buttons.wave.addEventListener('click', () => giveAnswer('wave'));
  buttons.remove.addEventListener('click', remove);
  buttons.keep.addEventListener('click', keep);
  buttons.save.addEventListener('click', save);
  say.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) say.blur(); });
  buttons.send.addEventListener('click', send);
  buttons.again.addEventListener('click', () => { if (view.ariaBusy !== 'true') draft.from.click(); }); // the old one stays until there is a new one
  view.addEventListener('keydown', event => {
    event.stopPropagation(); // the room behind does not turn or close
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight' && showing) step(1);
    else if (event.key === 'ArrowLeft' && showing) step(-1);
    else if (event.key === 'Tab') { // stays in here
      const all = [...view.querySelectorAll('button, input')].filter(button => button.checkVisibility() && !button.disabled);
      const end = event.shiftKey ? all[0] : all.at(-1);
      if (event.target !== end) return;
      event.preventDefault();
      (event.shiftKey ? all.at(-1) : all[0]).focus();
    }
  });

  return { load, draw, float, fillGrid, close, isOpen: () => !view.hidden };
}
