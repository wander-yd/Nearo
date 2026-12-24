// Songs from Jamendo, by independent musicians. The server asks for the lists; the songs come
// straight from Jamendo. Jamendo wants the artist named and a link to the song's page.
// Each style is Jamendo's own word for it, except the ones in tags.
export const groups = {
  calm: ['lofi', 'chillhop', 'chillout', 'ambient', 'newage'],
  instrument: ['piano', 'guitar', 'jazz', 'classical', 'bossanova'],
  rock: ['rock', 'metal', 'indie', 'punk', 'postrock'],
  beat: ['electronic', 'synthwave', 'house', 'techno', 'chiptune', 'hiphop', 'funk'],
  song: ['pop', 'folk', 'soul', 'blues', 'reggae', 'latin', 'soundtrack'],
  japan: ['jpop', 'vocaloid', 'anime', 'vtuber'],
};
export const styles = Object.values(groups).flat();
const tags = { guitar: 'acousticguitar' };
// Mostly sung: these come as they are. The others come without singing, and with it as rock-sung.
export const mixed = new Set([...groups.song.slice(0, 6), ...groups.japan, 'hiphop']);
// The lists there are: a style, the same with singing, songs like the one with that number (like-123),
// and songs found with a few words (find- and the words, as in an address).
const lists = `(?:${styles.join('|')})(?:-sung)?|like-\\d{1,12}|find-(?:[\\w.~!*'()-]|%[0-9A-F]{2}){1,540}`;
export const isList = name => {
  if (typeof name !== 'string' || !new RegExp(`^(?:${lists})$`).test(name)) return false;
  try { return !name.startsWith('find-') || wordsOf(name).trim() !== ''; } catch { return false; }
};
export const wordsOf = list => (list.startsWith('find-') ? decodeURIComponent(list.slice(5)) : null);
export const listFor = words => 'find-' + encodeURIComponent(words.trim().replace(/\s+/g, ' ').slice(0, 60).toLowerCase().toWellFormed());
// A song is kept as 'jam:', its list and Jamendo's number for it, like jam:lofi/123.
const shape = new RegExp(`^jam:(${lists})/\\d{1,12}$`);
export const isTune = song => typeof song === 'string' && isList(shape.exec(song)?.[1]);
export const styleOf = song => shape.exec(song)?.[1] ?? null;
export const numberOf = song => song.slice(song.indexOf('/') + 1);

// A radio station whose address someone pasted, kept as 'radio:' and the address. Only https plays in a page.
export const isRadio = song => typeof song === 'string' && song.startsWith('radio:') && stationIn(song.slice(6)) === song;
export function stationIn(text) {
  const address = String(text).trim();
  if (address.length > 500 || !/^https:\/\/\S+$/i.test(address) || !URL.canParse(address)) return null;
  const { href, username, password } = new URL(address);
  return username || password ? null : 'radio:' + href;
}
export const stationName = song => { const { host, pathname } = new URL(song.slice(6)); return host.replace(/^www\./, '') + (pathname === '/' ? '' : pathname); };

// A list, best known first. ask(question) puts a question to Jamendo and gives its answer. Used by the server.
export async function gather(list, ask) {
  const words = wordsOf(list), [name, more] = list.split('-'), found = new Map();
  const add = async (what, options) => {
    const { headers, results } = await ask(what + '?' + new URLSearchParams({ format: 'json', limit: 100, audioformat: 'mp32', ...options }));
    if (headers?.status !== 'success') throw new Error(headers?.error_message);
    for (const song of results) {
      if (!/^\d{1,12}$/.test(song.id) || !(song.duration > 0) || !theirs(song.audio)) continue;
      found.set(String(song.id), { id: String(song.id), name: String(song.name), artist: String(song.artist_name), seconds: Number(song.duration), audio: song.audio, page: theirs(song.shareurl) ? song.shareurl : 'https://www.jamendo.com/track/' + song.id });
    }
  };
  if (name === 'like') await add('tracks/similar/', { id: more });
  else if (words !== null) await add('tracks/', { search: words, durationbetween: '60_900' });
  else {
    const sung = more ? { vocalinstrumental: 'vocal' } : mixed.has(name) ? {} : { vocalinstrumental: 'instrumental' };
    const options = { ...sung, order: 'popularity_total', durationbetween: '60_600' }, few = groups.japan.includes(name);
    await add('tracks/', { tags: tags[name] ?? name, ...options, ...(!few && { groupby: 'artist_id' }) }); // one song by each artist
    // Not many have the tag: look for the word too.
    if (found.size < 30) await add('tracks/', { search: name, ...sung, durationbetween: '60_600' });
  }
  return [...found.values()];
}
const theirs = address => {
  const { protocol, hostname } = URL.canParse(address) ? new URL(address) : {};
  return protocol === 'https:' && /(^|\.)jamendo\.com$/.test(hostname);
};

// changed: called when a list has come in.
export function createTunes(changed = () => {}) {
  const had = new Map(), asked = new Map();
  let on = false;
  const list = style => had.get(style) ?? [];
  // Resolves to the list. again: ask once more, for a song that is not in the one of before.
  function load(style, again = false) {
    if (!asked.has(style) || again) {
      const answer = fetch('/api/tunes/' + style).then(async response => {
        if (!response.ok) throw new Error(response.status);
        had.set(style, (await response.json()).songs.map(({ id, ...song }) => ({ song: `jam:${style}/${id}`, ...song })));
        changed();
        return list(style);
      });
      asked.set(style, answer);
      answer.catch(() => asked.delete(style));
    }
    return asked.get(style);
  }
  const find = song => list(styleOf(song)).find(tune => tune.song === song) ?? null;
  return {
    on: () => on,
    allow() { on = true; changed(); },
    list, load, find,
    came: style => had.has(style),
    // Of some styles Jamendo may have next to nothing: these show once there is enough to listen to.
    enough: style => !groups.japan.includes(style) || list(style).length >= 8,
    // The song with its address, or an error.
    async get(song) {
      await load(styleOf(song));
      if (!find(song)) await load(styleOf(song), true);
      return find(song) ?? Promise.reject(new Error('gone'));
    },
  };
}
