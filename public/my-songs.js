// Your own music. The files stay in this browser and are never sent anywhere.
// Picked files are copied into its storage. A folder is only remembered where the
// browser can do that (Chrome and Edge on a computer), so a song added to it later
// shows up by itself; elsewhere the songs in a folder are copied like picked files.
const sound = /\.(mp3|m4a|aac|flac|wav|ogg|oga|opus|weba)$/i;
const MOST = 1000, DEEPEST = 4; // songs of a folder, and folders inside each other

// The app on Andrew's phone can only pick music from version 3 on.
const app = /NearoApp(?:\/(\d+))?/.exec(globalThis.navigator?.userAgent ?? '');
export const canPick = 'indexedDB' in globalThis && (!app || Number(app[1] ?? 1) >= 3);
export const remembers = !app && 'showDirectoryPicker' in globalThis;
export const canPickFolder = canPick && (Boolean(app) || remembers || 'webkitdirectory' in (globalThis.HTMLInputElement?.prototype ?? {}));

export const songName = file => file.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim() || file;
const inOrder = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

const done = request => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = () => no(request.error); });
let opened = null;
function database() {
  if (!opened) {
    const request = indexedDB.open('nearo-songs', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('songs', { keyPath: 'id' }); // { id, name }
      request.result.createObjectStore('files'); // id -> the file
      request.result.createObjectStore('folder'); // 'folder' -> { handle, songs }
    };
    opened = done(request);
    opened.catch(() => { opened = null; });
  }
  return opened;
}
// Runs work on some stores; over when it is really written.
async function change(stores, work) {
  const transaction = (await database()).transaction(stores, 'readwrite');
  const over = new Promise((yes, no) => { transaction.oncomplete = yes; transaction.onabort = transaction.onerror = () => no(transaction.error); });
  work(...stores.map(store => transaction.objectStore(store)));
  return over;
}
const read = async (store, key) => {
  const place = (await database()).transaction(store).objectStore(store);
  return done(key === undefined ? place.getAll() : place.get(key));
};

function choose(folder) {
  return new Promise(yes => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: folder ? 'audio/*,.nearo-folder' : 'audio/*', webkitdirectory: folder && !app }); // the app shows its own window for a folder and answers with files
    input.addEventListener('change', () => yes([...input.files]));
    input.addEventListener('cancel', () => yes([]));
    input.click();
  });
}

// changed: called when the list is another one.
export function createMySongs(changed = () => {}) {
  let copied = [], folder = null; // folder: { handle, songs: [{ id, name, path }] }
  // Every song here: { id, name }, first the copied ones, then the folder's.
  const list = () => [...copied, ...folder?.songs ?? []];

  async function look(handle, path = [], found = []) {
    for await (const [name, entry] of handle.entries()) {
      if (found.length >= MOST) break;
      if (entry.kind === 'file' && sound.test(name)) found.push({ id: 'folder/' + [...path, name].join('/'), name: songName(name), path: [...path, name] });
      else if (entry.kind === 'directory' && path.length < DEEPEST && !name.startsWith('.')) await look(entry, [...path, name], found);
    }
    return found;
  }
  // Reads the folder again. ask: only after a tap, the browser may want a yes first.
  async function refresh(ask) {
    const { handle } = folder ?? {};
    if (!handle) return false;
    let allowed = await handle.queryPermission({ mode: 'read' });
    if (allowed !== 'granted' && ask) allowed = await handle.requestPermission({ mode: 'read' });
    if (allowed !== 'granted') return false;
    const songs = (await look(handle)).sort(inOrder);
    if (folder?.handle !== handle) return false; // another one was picked meanwhile
    folder = { handle, songs };
    changed();
    await change(['folder'], store => store.put(folder, 'folder'));
    return true;
  }

  const ready = canPick ? (async () => {
    copied = (await read('songs')).sort(inOrder);
    folder = (await read('folder', 'folder')) ?? null;
    changed();
    refresh(false).catch(() => {}); // as it was last time until then
  })().catch(() => {}) : Promise.resolve();
  if (remembers) document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false).catch(() => {}); });

  async function keep(files) {
    const fresh = files.filter(file => (file.type.startsWith('audio/') || sound.test(file.name)))
      .map(file => ({ id: file.name + '/' + file.size, name: songName(file.name), file })) // the same file again is the same song
      .filter(({ id }, i, all) => !copied.some(song => song.id === id) && all.findIndex(other => other.id === id) === i);
    if (!fresh.length) return;
    navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear them by itself
    for (const { id, name, file } of fresh) { // one at a time: when the storage is full the ones before are kept
      await change(['songs', 'files'], (songs, all) => { songs.put({ id, name }); all.put(file, id); });
      copied = [...copied, { id, name }].sort(inOrder);
      changed();
    }
  }

  return {
    list,
    folder: () => folder?.handle.name ?? null,
    ready,
    async addFiles() { await keep(await choose(false)); },
    async addFolder() {
      if (!remembers) return keep(await choose(true));
      let handle;
      try { handle = await showDirectoryPicker({ id: 'nearo-music', startIn: 'music' }); } catch (error) { if (error.name === 'AbortError') return; throw error; }
      folder = { handle, songs: [] };
      await refresh(true);
    },
    // Copied songs are deleted here; a folder is only forgotten, its files stay where they are.
    async remove(id) {
      if (id.startsWith('folder/')) {
        folder = null;
        changed();
        return change(['folder'], store => store.delete('folder'));
      }
      copied = copied.filter(song => song.id !== id);
      changed();
      return change(['songs', 'files'], (songs, files) => { songs.delete(id); files.delete(id); });
    },
    // The file itself.
    async file(id) {
      if (!id.startsWith('folder/')) return (await read('files', id)) ?? Promise.reject(new Error('gone'));
      if (await folder.handle.queryPermission({ mode: 'read' }) !== 'granted' && !await refresh(true)) throw new Error('not allowed');
      const path = [...folder.songs.find(song => song.id === id)?.path ?? []], name = path.pop();
      let place = folder.handle;
      for (const step of path) place = await place.getDirectoryHandle(step);
      return (await place.getFileHandle(name)).getFile();
    },
  };
}
