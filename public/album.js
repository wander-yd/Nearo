// The photo album behind the picture on the wall: a Google Drive folder each
// person picks for themselves. The link stays in this browser. It names a private
// folder, so it is never sent to the server, the friend or the account.
const key = 'body-doubling:album';

// The folder link inside the pasted text, or '' when there is none. Only what
// opens the folder is kept, so nothing but Google Drive can ever be opened.
export function cleanAlbum(text) {
  const url = URL.parse(/https:\/\/\S+/.exec(text ?? '')?.[0] ?? '');
  const [, account, folder] = /^\/drive\/(u\/\d+\/)?(?:mobile\/)?folders\/([\w-]+)\/?$/.exec(url?.pathname ?? '') ?? [];
  if (!folder || url.origin !== 'https://drive.google.com') return '';
  const old = url.searchParams.get('resourcekey'); // folders shared before 2021 need it
  return url.origin + '/drive/' + (account ?? '') + 'folders/' + folder + (old ? '?resourcekey=' + encodeURIComponent(old) : '');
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
