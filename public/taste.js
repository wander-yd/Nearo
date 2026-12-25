// What all devices of an account know about someone's music: songs from Jamendo they like or never want to hear,
// their stations and the last song. What plays right now is each device's own.
// Devices send only what changed, so two that were changed at the same time both keep it. Used by the page and the server.
import { together } from './share.js';
import { isList, isTune } from './tunes.js';

const number = value => typeof value === 'string' && /^\d{1,12}$/.test(value);
const lists = { liked: [number, 500], never: [number, 500], stations: [isList, 10] };
const names = Object.keys(lists);
const cleanList = (name, list) => { const [fits, most] = lists[name]; return [...new Set(Array.isArray(list) ? list.filter(fits) : [])].slice(0, most); };
// Your own files, radio addresses and the music app on the phone stay on their device.
export const travels = song => together.includes(song) || isTune(song);

// at: when the song was chosen. Never later than now, or a clock that is ahead would always win.
export function cleanTaste(value, now) {
  const song = travels(value?.song) && Number.isSafeInteger(value.at) && value.at > 0 ? { song: value.song, at: Math.min(value.at, now) } : { song: null, at: 0 };
  return { ...Object.fromEntries(names.map(name => [name, cleanList(name, value?.[name])])), ...song };
}
export function cleanChange(value, now) {
  const { song, at } = cleanTaste(value, now);
  return { ...Object.fromEntries(names.map(name => [name, { add: cleanList(name, value?.[name]?.add), drop: cleanList(name, value?.[name]?.drop) }])), song, at };
}

// From one state to the next; null when nothing changed. A list that is full pushed its last one out: that is not a wish.
export function changeOf(before, after) {
  const change = { song: null, at: 0 };
  for (const name of names) {
    const full = after[name].length >= lists[name][1];
    change[name] = { add: after[name].filter(one => !before[name].includes(one)), drop: full ? [] : before[name].filter(one => !after[name].includes(one)) };
  }
  if (after.song && after.at > before.at) Object.assign(change, { song: after.song, at: after.at });
  return change.song || names.some(name => change[name].add.length || change[name].drop.length) ? change : null;
}
export function applyChange(taste, change) {
  const next = { ...taste };
  if (!change) return next;
  for (const name of names) {
    const { add, drop } = change[name];
    next[name] = cleanList(name, [...add, ...taste[name].filter(one => !add.includes(one) && !drop.includes(one))]);
  }
  // Nobody likes a song they never want to hear: the later word counts.
  next.liked = next.liked.filter(id => !change.never.add.includes(id));
  next.never = next.never.filter(id => !change.liked.add.includes(id));
  if (change.song && change.at > taste.at) Object.assign(next, { song: change.song, at: change.at });
  return next;
}
