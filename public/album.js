// The photo album behind the picture on the wall: a Google Drive folder or a Google
// Photos album each person picks for themselves. The link stays in this browser. It
// opens private photos, so it is never sent to the server, the friend or the account.
const key = 'body-doubling:album';

// Which addresses count, and the one part of what follows them that is needed to get in.
const kinds = [
  { origin: 'https://drive.google.com', path: /^\/drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/[\w-]+$/, needs: 'resourcekey' }, // folders shared before 2021
  { origin: 'https://photos.google.com', path: /^\/(?:u\/\d+\/)?(?:share|album)\/[\w-]+$/, needs: 'key' }, // shared albums
  { origin: 'https://photos.app.goo.gl', path: /^\/[\w-]+$/ }, // what the Photos app copies
];

// The album link inside the pasted text, or '' when there is none. Only what opens
// the album is kept, so nothing but these two services can ever be opened.
export function cleanAlbum(text) {
  const url = URL.parse(/https:\/\/\S+/.exec(text ?? '')?.[0] ?? ''), path = url?.pathname.replace(/\/$/, '');
  const kind = kinds.find(({ origin, path: fits }) => origin === url?.origin && fits.test(path));
  if (!kind) return '';
  const pass = kind.needs && url.searchParams.get(kind.needs);
  return url.origin + path.replace('/mobile/', '/') + (pass ? '?' + kind.needs + '=' + encodeURIComponent(pass) : '');
}

let link = '';
try { link = cleanAlbum(localStorage.getItem(key)); } catch {}
export const album = () => link;
export function keepAlbum(next) {
  link = next;
  try {
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
  } catch {}
}
