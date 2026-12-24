import { isTune } from './tunes.js';
// Songs shown to each other on the two cat tapes. Used by the page and the server.
// A share is one of Nearo's own songs with the moment it began, { song, at }, or a song in
// a music app, { app, id, title, artist }. The server looks up the title and the artist.
export const together = ['lofi-b', 'song-chill', 'song-moody']; // the songs both can hear at the same moment
export const musicApps = { spotify: 'Spotify', youtube: 'YouTube Music' };
const ids = { spotify: /^[A-Za-z0-9]{22}$/, youtube: /^[\w-]{11}$/ };
const words = value => (typeof value === 'string' ? value.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '');

// A checked copy, or null.
export function cleanShare(share, now) {
  if (together.includes(share?.song) || isTune(share?.song)) return Number.isSafeInteger(share.at) && share.at <= now + 5000 && share.at > now - 24 * 60 * 60_000 ? { song: share.song, at: share.at } : null;
  if (!Object.hasOwn(ids, share?.app ?? '') || !ids[share.app].test(share.id)) return null;
  return { app: share.app, id: share.id, title: words(share.title), artist: words(share.artist) };
}

// The song in a pasted link, also with other words around it: { app, id } or null.
export function readLink(text) {
  for (const word of String(text).split(/\s+/)) {
    const url = URL.parse(word), host = url?.hostname.replace(/^(www|m)\./, '');
    let share = null;
    if (host === 'open.spotify.com') share = { app: 'spotify', id: /\/track\/(\w+)/.exec(url.pathname)?.[1] };
    else if (host === 'youtu.be') share = { app: 'youtube', id: url.pathname.slice(1) };
    else if (host === 'music.youtube.com' || host === 'youtube.com') share = { app: 'youtube', id: url.searchParams.get('v') };
    if (share && ids[share.app].test(share.id ?? '')) return share;
  }
  return null;
}
export const songLink = ({ app, id }) => (app === 'spotify' ? 'https://open.spotify.com/track/' + id : 'https://music.youtube.com/watch?v=' + id);

// Where the song opens for someone who uses `app`: the song itself, or a search for it in the other app.
export function linkFor(share, app) {
  if (app === share.app || !share.title) return songLink(share);
  const search = encodeURIComponent([share.title, share.artist].filter(Boolean).join(' '));
  return app === 'spotify' ? 'https://open.spotify.com/search/' + search : 'https://music.youtube.com/search?q=' + search;
}
