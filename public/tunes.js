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
export const tags = { guitar: 'acousticguitar', bossanova: 'bossanova', postrock: 'postrock' };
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
    // The song with its address, or an error.
    async get(song) {
      await load(styleOf(song));
      if (!find(song)) await load(styleOf(song), true);
      return find(song) ?? Promise.reject(new Error('gone'));
    },
  };
}
