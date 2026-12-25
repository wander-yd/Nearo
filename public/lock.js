// Locks photos so that only the devices of the two can open them. Every photo has a
// key of its own; that key is locked once for each device, with the device's public
// key. The private half is made here, cannot be read out, and never leaves.
// A device that comes later is handed the keys by one that has them.
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const text = new TextEncoder();
const join = (...parts) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of parts) { all.set(new Uint8Array(part.buffer ?? part, part.byteOffset ?? 0, part.byteLength), at); at += part.byteLength; }
  return all;
};
export const toBase64 = bytes => {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
};
export const fromBase64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

// ---- This device's own pair of keys, kept in the browser's database.
const storeName = 'nearo-lock';
const asked = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function store(work) {
  const opening = indexedDB.open(storeName, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
  const db = await asked(opening);
  try { return await work(db.transaction('keys', 'readwrite').objectStore('keys')); } finally { db.close(); }
}
let own = null;
export function thisDevice() {
  own ??= (async () => {
    let pair = await store(keys => asked(keys.get('own')));
    if (!pair) {
      const made = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
      // Another tab may have been first; then its pair counts.
      pair = await store(async keys => (await asked(keys.get('own'))) ?? (await asked(keys.put(made, 'own')), made));
      navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear it by itself
    }
    const key = toBase64(await crypto.subtle.exportKey('raw', pair.publicKey));
    const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', fromBase64(key))).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    return { id, key, private: pair.privateKey };
  })();
  own.catch(() => { own = null; });
  return own;
}
// For when this browser goes to someone else's account.
export function forgetDevice() {
  own = null;
  try { indexedDB.deleteDatabase(storeName); } catch {}
}

// ---- Bytes locked with a key. `what` names the photo and the part, so nothing can be passed off as something else.
const aes = key => crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function lock(key, what, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return join(iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(what) }, await aes(key), bytes));
}
async function unlock(key, what, bytes) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: text.encode(what) }, await aes(key), bytes.slice(12));
}

// A photo's key, locked for one device: a throwaway public key, then the key.
async function shared(privateKey, publicKey, what) {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode(what) }, base, 256);
}
const publicKey = raw => crypto.subtle.importKey('raw', raw, curve, true, []);
export async function keyFor(device, photo, key) {
  const once = await crypto.subtle.generateKey(curve, false, ['deriveBits']), what = 'nearo photo key ' + photo + ' ' + device.id;
  const raw = await crypto.subtle.exportKey('raw', once.publicKey);
  return toBase64(join(raw, await lock(await shared(once.privateKey, await publicKey(fromBase64(device.key)), what), what, key)));
}
export async function openKey(photo, wrapped) {
  const device = await thisDevice(), bytes = fromBase64(wrapped), what = 'nearo photo key ' + photo + ' ' + device.id;
  return new Uint8Array(await unlock(await shared(device.private, await publicKey(bytes.slice(0, 65)), what), what, bytes.slice(65)));
}

// ---- A photo: the picture, a small one and the words. Sent as the length of a JSON head, the head, the picture.
export async function sealPhoto(photo, { picture, small, words }, devices) {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const [big, little, said, given] = await Promise.all([
    lock(key, photo + ' picture', await picture.arrayBuffer()),
    lock(key, photo + ' small', await small.arrayBuffer()),
    lock(key, photo + ' words', text.encode(words)),
    Promise.all(devices.map(async device => [device.id, await keyFor(device, photo, key)])),
  ]);
  const head = text.encode(JSON.stringify({ small: toBase64(little), words: toBase64(said), keys: Object.fromEntries(given) }));
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, head.length);
  return new Blob([length.buffer, head, big], { type: 'application/octet-stream' });
}
export const openPart = (key, photo, part, bytes) => unlock(key, photo + ' ' + part, new Uint8Array(bytes));
export const openWords = async (key, photo, words) => new TextDecoder().decode(await openPart(key, photo, 'words', fromBase64(words)));
