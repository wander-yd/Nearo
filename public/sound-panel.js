// The sound panel. Music starts with two cat tapes: what you and your friend share. Surroundings: the mixes you keep, what sounds now with its volume, and
// every sound sorted by place. Music: tapes, and the songs on the one you picked. Below them
// a small player that stays in reach: one row for the music and one for the room, each with
// its own pause and volume.
import { isOwn, kinds, places, quietRange, songs } from './sounds.js';
import { canPick, canPickFolder, remembers } from './my-songs.js';
import { linkFor, musicApps, readLink, together } from './share.js';
import { groups, isRadio, isTune, listFor, mixed, numberOf, stationIn, stationName, styleOf, wordsOf } from './tunes.js';

// Line drawings on a 24 by 24 grid.
const icons = {
  fire: '<path d="M12 3c1 4 5 5.5 5 10.500a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.7 2C11 9 10.5 6 12 3z"/><path d="M5 21h14"/>',
  rain: '<path d="M7 14a4 4 0 0 1 0-8 5 5 0 0 1 9.5 1A3.5 3.5 0 0 1 17 14z"/><path d="M8 17l-1 3M12.5 17l-1 3M17 17l-1 3"/>',
  heavy: '<path d="M7 12a4 4 0 0 1 0-8 5 5 0 0 1 9.5 1A3.5 3.5 0 0 1 17 12zM6 15l-2 6M10 15l-2 6M14 15l-2 6M18 15l-2 6"/>',
  storm: '<path d="M7 14a4 4 0 0 1 0-8 5 5 0 0 1 9.5 1A3.5 3.5 0 0 1 17 14M13 10l-3 5h4l-3 6"/>',
  breeze: '<path d="M4 18c1-4 4-5 7-4-1 4-4 5-7 4zM11 14c5-1 7-4 6-7-1-2-4-1-3 1 1 3 5 2 7-3"/>',
  gale: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.500M3 13h15a2.5 2.5 0 1 1-2.5 2.500M3 17h7a2 2 0 1 1-2 2"/>',
  birds: '<path d="M4 9c0 6 3 8 7 8 5 0 7-4 7-8l3-1.5-3-1A3.5 3.5 0 0 0 11 7c0 2-1 3-3 3zM10 17l-1 4M13 17l1 4M15 7h.01"/>',
  night: '<path d="M8 3l-5 7h2l-3 6h12l-3-6h2zM8 16v5M16 6l5 7h-2l3 4h-5M18 17v4"/>',
  crickets: '<path d="M3 16c3-4 9-5 14-4l3 3-2 2H5zM8 12l5-7 4 7M7 17l-2 3M13 17l2 3M20 15l2-6"/>',
  cicada: '<path d="M12 4c2 0 3 1 3 3l3 10c-2 2-4 2-6 4-2-2-4-2-6-4L9 7c0-2 1-3 3-3zM12 10v11M9 10h6M6 9L3 7M18 9l3-2M5 14l-3 1M19 14l3 1"/>',
  frog: '<path d="M3 19c0-6 4-10 9-10 0-3 5-3 5 0 3 0 5 2 5 4-2 2-4 2-6 2l4 4h-5l-4-4M3 19h7c0-3-1-4-3-4M14.5 8.500h.01"/>',
  crow: '<path d="M2 19l9-8c1-4 3-6 5.5-6 2 0 3 1 3.5 2.500l2 1.500h-2.500c0 6-4 8-8 8zM11 17l-1 4M14 16.500l1 4.500M16.5 8h.01"/>',
  ocean: '<path d="M2 16c3 0 4-9 10-9 4 0 5 3 5 5-2-1-4 0-4 2s2 3 4 3h5M2 20h20"/>',
  stream: '<path d="M9 3c-6 4 5 5 0 9-4 3-5 6-6 9M14 3c-5 4 6 5 2 9-3 3-5 5-5 9M20 3c-4 4 4 6 0 10-2 2-3 5-3 8"/>',
  drip: '<path d="M9 4c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8zM17 12c2 3 3 4 3 5.500a3 3 0 0 1-6 0c0-1.5 1-2.5 3-5.500z"/>',
  water: '<path d="M3 6c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 20c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><circle cx="9" cy="14" r="1.5"/><circle cx="14" cy="11" r="2"/>',
  train: '<path d="M6 4h12v13H6zM6 11h12M12 4v7M8 17l-3 4M16 17l3 4M9 14h.01M15 14h.01"/>',
  traffic: '<path d="M5 11l2-5h10l2 5M4 11h16v7H4zM6 18v2M18 18v2M7.5 14.500h.01M16.5 14.500h.01"/>',
  city: '<path d="M3 21V8h7v13M10 21V3h8v18M18 11h3v10M2 21h20M6 12h1M6 16h1M13 7h2M13 11h2M13 15h2"/>',
  space: '<circle cx="12" cy="12" r="5"/><path d="M8 15.500c-4 3-6 4-6 3s3-4 7-7.5 11-8 12-7-1 3-4 6"/>',
  chime: '<path d="M12 2v2M6 10a6 6 0 0 1 12 0zM12 10v5M10 15h4v6h-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  vinyl: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 6a6 6 0 0 1 6 6"/>',
  cat: '<path d="M5 20V6l4 3h6l4-3v14zM9 13h.01M15 13h.01M11 16l1 1 1-1"/>',
  pen: '<path d="M5 19l1-4L16 5l3 3L9 18zM14 7l3 3M12 20h8"/>',
  keys: '<path d="M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M18 11h.01M8 15h8"/>',
  white: '<path d="M3 12h1l2-7 2 14 2-14 2 14 2-14 2 14 2-14 2 7h1"/>',
  pink: '<path d="M3 12h2l2-5 2 10 3-12 3 12 2-8 2 3h2"/>',
  brown: '<path d="M2 12c3-9 5-9 7 0s4 9 6 0 4-7 7 0"/>',
};
const placeIcons = {
  weather: icons.rain, nature: icons.night, waters: icons.ocean, town: icons.city, noise: icons.white,
  home: '<path d="M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-6h4v6"/>',
};
const signs = {
  cross: '<path d="M6 6l12 12M18 6L6 18"/>', up: '<path d="M7 11l4-8a2.500 2.500 0 0 1 2.500 2.500V9H19a2 2 0 0 1 2 2.300l-1.200 7A2 2 0 0 1 17.800 20H7zM7 11H3v9h4"/>', down: '<path d="M7 13l4 8a2.500 2.500 0 0 0 2.500-2.500V15H19a2 2 0 0 0 2-2.300l-1.200-7A2 2 0 0 0 17.800 4H7zM7 13H3V4h4"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>', heart: '<path d="M12 20C5 15 3 12 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1C21 12 19 15 12 20z"/>', bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4"/>',
  all: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>', mix: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  one: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4M11 10l1.500-1v6"/>',
};
const cassettes = { nearo: ['#28335f', '#d88a4c'], mine: ['#5d8a79', '#e6cf9b'], folder: ['#8a6aa8', '#e0a6b4'], jam: ['#b8574a', '#f0d9a8'], phone: ['#3f6f7a', '#bfe0d6'], radio: ['#5c6b3f', '#e6dfae'] }; // the case and its label
const player = { play: 'M6 3l15 9-15 9z', pause: 'M5 4h5v16H5zM14 4h5v16h-5z', back: 'M12 5v14L2 12zM22 5v14l-10-7z', next: 'M12 5v14l10-7zM2 5v14l10-7z' };

const parts = { music: ['soundSongs', '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>'], room: ['soundRoom', icons.rain] }; // name and icon of each row

const cup = '<path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h1.500a2.500 2.500 0 0 1 0 5H16M8.500 6V4M12.500 6V4"/>';
const out = '<path d="M9 5h10v10M19 5L6 18"/>';
const phoneApps = { youtube: 'https://music.youtube.com/', spotify: 'https://open.spotify.com/' };
const folderIcon = '<path d="M3 19V5h6l2 3h10v11z"/>';

const drawing = inside => `<svg viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`;
const reel = x => `<g class="reel"><circle cx="${x}" cy="31" r="7" fill="#f5e8d5"/><path d="M${x} 25v12M${x - 6} 31h12" stroke="#251b15" stroke-width="2"/></g>`;
const cassette = ([shell, label]) => `<svg viewBox="0 0 96 62" aria-hidden="true"><rect x="1" y="1" width="94" height="60" rx="6" fill="${shell}" stroke="#6d5544" stroke-width="2"/><rect x="9" y="7" width="78" height="38" rx="3" fill="${label}"/><path d="M14 13h68" stroke="${shell}" stroke-width="3"/><rect x="20" y="20" width="56" height="22" rx="11" fill="#251b15"/>${reel(33)}${reel(63)}<path d="M24 61l4-10h40l4 10" fill="#251b15"/></svg>`;

// A tape with cat ears in the colour of someone's hood. inside: what is on its label.
const catTape = (shell, on, inside) => {
  const dark = parseInt(shell.slice(1, 3), 16) < 110, line = dark ? '#8a7f92' : '#a8937f', ear = dark ? '#d98f98' : '#e59aa0';
  return `<svg viewBox="0 0 130 98" aria-hidden="true"><path d="M14 24L20 3l22 17zM116 24L110 3 88 20z" fill="${shell}" stroke="${line}" stroke-width="2" stroke-linejoin="round"/><path d="M20 19l3-9 10 8zM110 19l-3-9-10 8z" fill="${ear}"/><rect x="2" y="17" width="126" height="79" rx="9" fill="${shell}" stroke="${line}" stroke-width="2"/>${on
    ? `<rect x="13" y="25" width="104" height="48" rx="5" fill="${dark ? '#8d86a0' : '#e8b9b4'}"/><rect x="27" y="31" width="76" height="34" rx="17" fill="#251b15"/><g transform="translate(-4.300 6) scale(1.350)">${reel(36.5)}${reel(66)}</g>`
    : `<rect x="13" y="25" width="104" height="48" rx="5" fill="none" stroke="${line}" stroke-width="2" stroke-dasharray="4 4"/>${inside}`}<path d="M34 96l5-14h52l5 14" fill="#251b15" opacity=".85"/></svg>`;
};

// Minutes and seconds until then, like 0:42.
const left = until => { const s = Math.max(0, Math.ceil((until - Date.now()) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const capital = word => word[0].toUpperCase() + word.slice(1);
export const kindText = kind => 'sound' + capital(kind);
export const fileText = file => 'sound' + file.split('-').map(capital).join('');
export const placeText = place => 'soundPlace' + capital(place);

// A new element: tag, attributes (aria-, data- and class), and what is in it. Words are only ever
// set as text, because names of songs come from files.
function make(tag, attributes = {}, ...inside) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...inside);
  return element;
}
function icon(inside) {
  const box = document.createElement('span');
  box.innerHTML = drawing(inside);
  return box.firstChild;
}

// Puts the panel into `box`. sounds: createSounds(). mine: createMySongs(). t: the text for a key.
// pals: { state(), share(what), join(share), openIn(app) } for the songs you two share, see share.js.
// failed: called when a song or a folder could not be added.
// Texts carry data-i18n, so the page's own translation fills them in; draw()
// writes what depends on the choices and is called after each change. show() turns to a tab: 'room', 'songs' or 'more'.
export function mountSoundPanel(box, sounds, mine, tunes, pals, t, failed, phone = false) {
  const allow = (what, inside, text) => `<button class="row" data-allow="${what}" role="switch" aria-checked="false"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${inside}</svg><span data-i18n="${text}"></span><span class="switch" aria-hidden="true"></span></button>`;
  const skips = `<button data-do="back" data-i18n-label="soundBack">${drawing(`<path d="${player.back}"/>`)}</button><button data-do="next" data-i18n-label="soundNext">${drawing(`<path d="${player.next}"/>`)}</button>`;
  box.innerHTML = `
    <div class="sound-tabs" role="tablist"><button id="sound-tab-room" role="tab" aria-controls="sound-room" data-i18n="soundRoom"></button><button id="sound-tab-songs" role="tab" aria-controls="sound-songs" data-i18n="soundSongs"></button><button id="sound-tab-more" role="tab" aria-controls="sound-more" data-i18n-label="soundAlerts">${drawing(signs.bell)}</button></div>
    <div id="sound-room" role="tabpanel" aria-labelledby="sound-tab-room">
      <div class="sound-mixes"></div>
      <div class="sound-on"></div>
      <div class="sound-places" role="group">${Object.keys(places).map(place => `<button data-place="${place}">${drawing(placeIcons[place])}<span data-i18n="${placeText(place)}"></span></button>`).join('')}</div>
      <div class="sound-tiles">${Object.entries(places).flatMap(([place, all]) => all.map(kind => `<button class="sound-tile" data-kind="${kind}" data-in="${place}">${drawing(icons[kind])}<span data-i18n="${kindText(kind)}"></span></button>`)).join('')}</div>
    </div>
    <div id="sound-songs" role="tabpanel" aria-labelledby="sound-tab-songs" hidden>
      <div class="pals"></div>
      <form class="pal-form" hidden><div>${together.map(song => `<button type="button" data-together="${song}">${drawing(parts.music[1])}<span data-i18n="${fileText(song)}"></span></button>`).join('')}</div><label>${drawing('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1.500-1.500"/>')}<input type="url" inputmode="url" autocomplete="off" placeholder="Spotify / YouTube Music" data-i18n-label="soundPaste"></label></form>
      <div class="sound-tapes">${['nearo', 'jam', ...phone ? ['phone'] : [], 'mine', 'folder', 'radio'].map(tape => `<button class="sound-tape" data-tape="${tape}"${['nearo', 'phone', 'radio'].includes(tape) || (tape === 'jam' ? tunes.on() : tape === 'mine' ? canPick : canPickFolder && remembers) ? '' : ' hidden'}>${cassette(cassettes[tape])}<span></span></button>`).join('')}</div>
      <div class="tunes" hidden><div class="song-styles"></div><button data-do="search" data-i18n-label="soundSearch">${drawing('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>')}</button><button data-do="every" data-i18n-label="soundEvery">${drawing('<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>')}</button></div>
      <form class="tune-search" hidden><input type="search" enterkeyhint="search" autocomplete="off" maxlength="60" data-i18n-label="soundSearch"></form>
      <div class="tune-groups" hidden>${Object.entries(groups).map(([group, all]) => `<h3 data-i18n="soundGroup${capital(group)}"></h3><div>${all.map(name => `<button data-style="${name}" data-i18n="soundStyle${capital(name)}"></button>`).join('')}</div>`).join('')}</div>
      <form class="radio-add" hidden><input type="url" inputmode="url" autocomplete="off" maxlength="500" placeholder="https://…/stream.mp3" data-i18n-label="soundRadioAdd"></form>
      <div class="song-list"></div>
    </div>
    <div id="sound-more" class="card" role="tabpanel" aria-labelledby="sound-tab-more" hidden>${allow('alerts', signs.bell, 'soundAlerts')}${allow('actions', '<path d="M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2.500 2.500 0 0 1 0 5h-2M9 5V3M12.500 5V3"/>', 'soundActions')}${allow('breaks', '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>', 'soundBreaks')}${allow('small', '<path d="M4 6v12M8 9v6M16 9v6M20 6v12"/><path d="M12 11v2"/>', 'soundSmall')}<div class="quiet" hidden>${['every', 'stop'].map((name, i) => `<div>${drawing(i ? cup : parts.music[1])}<button data-less="${name}" data-i18n-label="${i ? 'quietLess' : 'soundLess'}">−</button><output data-quiet="${name}"></output><button data-more="${name}" data-i18n-label="${i ? 'quietMore' : 'soundMore'}">+</button></div>`).join('')}</div></div>
    <div class="sound-player">${Object.entries(parts).map(([part, [, inside]]) => `<div data-part="${part}"><button class="sound-round" data-do="pause"></button><div><div class="sound-now">${drawing(inside)}<b></b></div><input type="range" min="0" max="1" step=".01"></div>${part === 'music' ? skips : ''}</div>`).join('')}</div>`;
  const find = what => box.querySelector(what), all = what => [...box.querySelectorAll(what)];
  const rows = all('[data-part]').map(row => ({ part: row.dataset.part, pause: row.querySelector('button'), title: row.querySelector('b'), bar: row.querySelector('input') }));
  let tab = 'room', place = null, tape = null, style = null, open = '', asking = ''; // open: 'search' or 'every' style, on the Jamendo tape; asking: what the two cat tapes wait for, 'song' or 'app'

  const press = (button, on) => { if (button.getAttribute('aria-pressed') !== String(on)) button.setAttribute('aria-pressed', on); };
  const fill = (bar, value) => { bar.value = value; bar.style.setProperty('--full', value * 100 + '%'); };
  // Puts new children into a list only when it changed, so a bar stays under the finger that moves it.
  const lists = new Map();
  function redraw(what, key, children) {
    const now = JSON.stringify([key, t('sound')]);
    if (lists.get(what) === now) return;
    lists.set(what, now);
    find(what).replaceChildren(...children());
  }
  const names = kinds => kinds.map(kind => t(kindText(kind))).join(t('soundComma'));
  const tuneText = tune => (tune ? tune.name + ' · ' + tune.artist : 'Jamendo');
  const songText = song => (song === 'phone' ? t('soundPhone') : isRadio(song) ? stationName(song) : isTune(song) ? tuneText(tunes.find(song)) : isOwn(song) ? mine.list().find(({ id }) => id === song.slice(4))?.name : song && t(fileText(song))) || null;
  const plain = list => list.replace(/-sung$/, '');
  const listText = list => (list.startsWith('like-') ? t('soundAlike') : wordsOf(list) ?? t('soundStyle' + capital(plain(list))));
  const tapeOf = song => (song === 'phone' ? 'phone' : isRadio(song) ? 'radio' : isTune(song) ? 'jam' : isOwn(song) ? (song.startsWith('own:folder/') ? 'folder' : 'mine') : 'nearo');

  function drawRoom(now) {
    const on = Object.keys(kinds).filter(kind => now.kinds[kind].on), kept = now.mixes.some(mix => mix.now);
    place ??= Object.keys(places).find(name => places[name].includes(on[0])) ?? 'weather';
    redraw('.sound-mixes', [now.mixes.map(mix => mix.on), kept, on.length > 0], () => [
      make('button', { 'data-do': 'keep', 'aria-label': t('soundKeep'), 'aria-pressed': kept, ...(!on.length && { hidden: '' }) }, icon(signs.heart)),
      make('button', { 'data-do': 'dice', 'aria-label': t('soundDice') }, icon(signs.dice)),
      ...now.mixes.map((mix, i) => make('button', { 'data-mix': i, 'aria-label': names(mix.on), title: names(mix.on) }, ...mix.on.slice(0, 4).map(kind => icon(icons[kind])))),
    ]);
    for (const button of all('[data-mix]')) press(button, now.mixes[button.dataset.mix].now && now.playing.room);
    // A sound with several versions: its name opens the list of them.
    redraw('.sound-on', on, () => on.map(kind => {
      const label = t(kindText(kind)), away = make('button', { 'data-off': kind, 'aria-label': t('soundRemove', label) }, icon(signs.cross));
      const name = kinds[kind].length < 2 ? make('span', {}, label) : make('label', { class: 'sound-pick' }, make('span', {}, label), icon('<path d="M6 9.500l6 6 6-6"/>'),
        make('select', { 'data-kind': kind, 'aria-label': label }, ...kinds[kind].map(file => make('option', { value: file }, t(fileText(file))))));
      return make('div', { 'data-level': kind }, icon(icons[kind]), name, make('input', { type: 'range', min: .05, max: 1, step: .05, 'aria-label': t('soundLevel', label) }), away);
    }));
    find('.sound-on').classList.toggle('paused', !now.playing.room);
    for (const row of all('[data-level]')) {
      const { level, file } = now.kinds[row.dataset.level], versions = row.querySelector('select');
      fill(row.querySelector('input'), level);
      if (versions) versions.value = file;
    }
    for (const button of all('[data-place]')) {
      press(button, button.dataset.place === place);
      button.classList.toggle('on', places[button.dataset.place].some(kind => on.includes(kind)));
    }
    for (const tile of all('.sound-tile')) {
      tile.hidden = tile.dataset.in !== place;
      press(tile, on.includes(tile.dataset.kind));
    }
  }

  function drawPals(now) {
    const { shown, left, me, friend, app } = pals.state(), songOf = share => (share?.song ? songText(share.song) : share ? [share.title, share.artist].filter(Boolean).join(' · ') || musicApps[share.app] : '');
    find('.pals').hidden = !shown;
    if (me.share) asking = asking === 'song' ? '' : asking;
    if (!friend.share?.app) asking = asking === 'app' ? '' : asking;
    find('.pal-form').hidden = !shown || asking !== 'song';
    if (!shown) return;
    const joined = Boolean(friend.share?.song) && now.together?.song === friend.share.song && Math.abs(now.together.at - friend.share.at) < 1000;
    if (isTune(friend.share?.song)) tunes.load(styleOf(friend.share.song)).catch(() => {}); // for its name
    redraw('.pals', [left, me, friend, app, asking, joined, songOf(me.share), songOf(friend.share), now.canShare && now.song, now.canShare && songText(now.song)], () => {
      const side = (who, on, tag, attributes, sign, song) => {
        const box = document.createElement('span');
        box.innerHTML = catTape(who.colour, Boolean(who.share), who === me && !who.share ? '<path d="M65 37v24M53 49h24" stroke="#ebc28b" stroke-width="4" stroke-linecap="round"/>' : '');
        const name = make('span', { class: 'pal-song' }, song || '\u00a0');
        return make(tag, { class: 'pal' + (who === me ? ' mine' : '') + (on ? ' on' : ''), ...attributes }, box.firstChild, ...sign ? [make('span', { class: 'pal-sign' }, icon(sign))] : [], name);
      };
      const mineOn = Boolean(me.share?.song), theirs = songOf(friend.share), ours = me.share ? songOf(me.share) : now.canShare ? songText(now.song) : '';
      const tapes = [
        side(me, mineOn, 'button', { 'data-pal': me.share ? 'stop' : now.canShare ? 'this' : 'song', 'aria-label': me.share ? t('soundShareStop', ours) : t('soundShare') + (ours && ': ' + ours) }, me.share ? signs.cross : '', ours),
        !friend.share ? side(friend, false, 'div', { 'aria-label': friend.name, role: 'img' }, '', '')
          : friend.share.song ? side(friend, true, 'button', { 'data-pal': 'join', 'aria-label': t('soundTogether', friend.name, theirs), 'aria-pressed': joined }, joined ? parts.music[1] : '<path d="M8 5l11 7-11 7z"/>', theirs)
          : app ? side(friend, false, 'a', { href: linkFor(friend.share, app), target: '_blank', rel: 'noopener noreferrer', 'aria-label': t('soundOpenIn', theirs, musicApps[app]) }, out, theirs)
          : side(friend, false, 'button', { 'data-pal': 'app', 'aria-label': t('soundTogether', friend.name, theirs) }, out, theirs),
      ];
      return [
        ...left ? tapes : tapes.reverse(),
        // The first time: which music app do you use?
        ...asking === 'app' ? [make('div', { class: 'pal-apps' }, ...Object.keys(musicApps).map(name => make('a', { href: linkFor(friend.share, name), target: '_blank', rel: 'noopener noreferrer', 'data-app': name }, musicApps[name])))] : [],
      ];
    });
  }

  function drawSongs(now) {
    const songsOf = {
      nearo: songs.map(song => ({ song, name: t(fileText(song)) })),
      mine: mine.list().filter(song => !song.path).map(({ id, name }) => ({ song: 'own:' + id, name, away: id })),
      folder: mine.list().filter(song => song.path).map(({ id, name }) => ({ song: 'own:' + id, name })),
      jam: [],
      phone: [],
      radio: now.radios.map(song => ({ song, name: stationName(song), drop: song })),
    }, folder = mine.folder();
    if (!tape && now.song) tape = tapeOf(now.song);
    const shown = tape ?? 'nearo';
    style ??= styleOf(now.song ?? '') ?? now.stations[0] ?? 'lofi';
    if (shown === 'jam') {
      songsOf.jam = tunes.list(style).filter(({ song }) => !now.never.includes(numberOf(song)));
      if (!tunes.came(style)) tunes.load(style).catch(tuneless);
    }
    const list = songsOf[shown];
    find('[data-tape=jam]').hidden = !tunes.on();
    const jam = shown === 'jam', shows = jam ? open : '';
    find('.radio-add').hidden = shown !== 'radio';
    find('.tunes').hidden = !jam;
    find('.tune-search').hidden = shows !== 'search';
    find('.tune-groups').hidden = shows !== 'every';
    find('.song-list').hidden = shows === 'every' || shown === 'radio' && !list.length;
    for (const what of ['search', 'every']) press(find(`[data-do=${what}]`), shows === what);
    const alike = style.startsWith('like-') ? style : now.liked.length ? 'like-' + now.liked[0] : null;
    redraw('.song-styles', [now.stations, alike, wordsOf(style)], () => [
      ...alike ? [make('button', { 'data-style': alike, 'aria-label': t('soundAlike') }, icon(signs.up))] : [],
      ...now.stations.map(name => make('button', { 'data-style': name }, listText(name))),
    ]);
    for (const button of all('[data-style]')) press(button, button.dataset.style === plain(style));
    if (shows === 'every') for (const name of groups.japan) if (!tunes.came(name)) tunes.load(name).catch(() => {});
    for (const button of all('.tune-groups [data-style]')) button.hidden = !tunes.enough(button.dataset.style);
    for (const title of all('.tune-groups h3')) title.hidden = !title.nextElementSibling.querySelector('button:not([hidden])');
    for (const button of all('[data-tape]')) {
      const { tape: name } = button.dataset, words = name === 'folder' ? folder ?? t('soundAddFolder') : name === 'jam' ? 'Jamendo' : name === 'phone' ? t('soundPhone') : name === 'radio' ? t('airRadio') : t(name === 'mine' ? 'soundMine' : 'soundLofi');
      if (button.lastChild.textContent !== words) button.lastChild.textContent = words;
      button.classList.toggle('empty', name === 'mine' || name === 'radio' ? !songsOf[name].length : name === 'folder' && folder === null);
      button.classList.toggle('on', now.playing.music && now.song !== null && tapeOf(now.song) === name);
      press(button, shown === name);
    }
    // In front of the songs: what can be added, their order, and singing or none.
    const tools = [
      ...jam && !/^(like|find)-/.test(style) && !mixed.has(plain(style)) ? [[{ 'data-do': 'sung' }, t('soundSung'), '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3M9 21h6"/>', { 'aria-pressed': style.endsWith('-sung') }]] : [],
      ...shown === 'mine' ? [[{ 'data-add': 'Files' }, t('soundAddFiles'), '<path d="M8 18V6l7-1.500"/><circle cx="5.500" cy="18" r="2.500"/><path d="M17 11v8M13 15h8"/>']] : [],
      ...shown === (remembers ? 'folder' : 'mine') && canPickFolder ? [[{ 'data-add': 'Folder' }, t('soundAddFolder'), folderIcon + '<path d="M12 10.500v6M9 13.500h6"/>']] : [],
      // Two who hear the same get the songs one after another, or they would not stay together.
      ...['jam', 'mine', 'folder'].includes(shown) && list.length > 1 && !(jam && now.two) ? [[{ 'data-do': 'order' }, t('soundOrder' + capital(now.order)), signs[now.order]]] : [],
      ...shown === 'folder' && folder !== null ? [[{ 'data-away': 'folder/' }, t('soundRemove', folder), signs.cross]] : [],
      ...jam && wordsOf(style) && now.stations.includes(style) ? [[{ 'data-drop': style }, t('soundRemove', wordsOf(style)), signs.cross]] : [],
    ];
    redraw('.song-list', [shown, style, tunes.came(style), isTune(now.song) && [now.song, now.liked.includes(numberOf(now.song))], list, folder, now.order, now.two], () => [
      ...tools.length ? [make('div', { class: 'song-tools' }, ...tools.map(([data, label, sign, attributes = {}]) => make('button', { ...data, ...attributes, 'aria-label': label }, icon(sign), ...jam && !data['data-drop'] ? [make('span', {}, label)] : [])))] : [],
      ...list.map(({ song, name, away, drop, artist, page }) => make('div', {}, make('button', { 'data-pick': song }, icon(parts.music[1]), make('span', {}, name, ...artist ? [make('small', {}, artist)] : [])),
        ...song === now.song && isTune(song) ? ['like', 'never'].map(what => make('button', { 'data-do': what, 'aria-label': t(what === 'like' ? 'soundLike' : 'soundNever', name), ...what === 'like' && { 'aria-pressed': now.liked.includes(numberOf(song)) } }, icon(what === 'like' ? signs.up : signs.down))) : [],
        ...page ? [make('a', { href: page, target: '_blank', rel: 'noopener noreferrer', 'aria-label': name + ', Jamendo' }, icon(out))] : [],
        ...drop ? [make('button', { 'data-station': drop, 'aria-label': t('soundRemove', name) }, icon(signs.cross))] : [],
        ...away ? [make('button', { 'data-away': away, 'aria-label': t('soundRemove', name) }, icon(signs.cross))] : [])),
      ...jam && !list.length && tunes.came(style) ? [make('p', {}, t('soundNone'))] : [],
      // The music goes on in its own app; from here it is opened, stopped and skipped.
      ...shown === 'phone' ? Object.entries(phoneApps).map(([app, href]) => make('div', {}, make('a', { class: 'phone-app', href, target: '_blank', rel: 'noopener noreferrer' }, icon(parts.music[1]), make('span', {}, musicApps[app]), icon(out)))) : [],
    ]);
    for (const button of all('[data-pick]')) press(button, now.playing.music && now.song === button.dataset.pick);
  }

  function draw() {
    const now = sounds.state();
    drawRoom(now);
    drawPals(now);
    drawSongs(now);
    for (const button of all('[data-allow]')) button.setAttribute('aria-checked', String(now[button.dataset.allow] ?? now.quiet[button.dataset.allow]));
    find('.quiet').hidden = !now.quiet.small;
    for (const [name, [least, most]] of Object.entries(quietRange)) {
      find(`[data-quiet=${name}]`).textContent = now.quiet[name];
      find(`[data-less=${name}]`).disabled = now.quiet[name] === least;
      find(`[data-more=${name}]`).disabled = now.quiet[name] === most;
    }
    for (const { part, pause, title, bar } of rows) {
      const name = t(parts[part][0]), silent = now.hush?.part === part;
      pause.innerHTML = drawing(`<path d="${now.playing[part] && !silent ? player.pause : player.play}"/>`);
      pause.setAttribute('aria-label', t(now.playing[part] && !silent ? 'soundPause' : 'soundPlay', name));
      title.textContent = silent ? '☕ ' + left(now.hush.until) : part === 'music' ? songText(now.song) ?? name : names(Object.keys(kinds).filter(kind => now.kinds[kind].on)) || name;
      bar.hidden = part === 'music' && now.song === 'phone'; // its volume is the phone's
      fill(bar, now.volume[part]);
      bar.setAttribute('aria-label', t('soundLevel', name));
    }
    for (const name of ['room', 'songs', 'more']) {
      find('#sound-tab-' + name).setAttribute('aria-selected', String(tab === name));
      find('#sound-' + name).hidden = tab !== name;
    }
  }

  let told = 0; // a list that cannot be had is asked for again with each drawing, but said once
  const tuneless = () => { if (Date.now() - told > 10_000) { told = Date.now(); failed(); } };
  const add = what => mine['add' + what]().catch(failed);
  function turnTo(list) {
    style = list;
    open = wordsOf(list) && open === 'search' ? open : '';
    if (!list.startsWith('like-')) sounds.keepStation(list);
    draw();
    find('.song-styles [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const search = find('.tune-search input');
  find('.tune-search').addEventListener('submit', event => {
    event.preventDefault();
    if (!search.value.trim()) return;
    search.blur(); // puts the phone's keyboard away
    turnTo(listFor(search.value));
  });
  const address = find('.radio-add input');
  find('.radio-add').addEventListener('submit', event => {
    event.preventDefault();
    const song = stationIn(address.value);
    if (!song) return void (address.value.trim() && failed());
    address.value = '';
    address.blur();
    sounds.addRadio(song);
  });
  const paste = find('.pal-form input');
  // A pasted link is enough; Enter works too.
  const readPasted = whole => {
    const share = readLink(paste.value);
    if (share) {
      paste.value = '';
      pals.share(share);
    } else if (whole && paste.value.trim()) failed();
  };
  paste.addEventListener('input', () => readPasted(false));
  find('.pal-form').addEventListener('submit', event => { event.preventDefault(); readPasted(true); });
  box.addEventListener('click', event => {
    const app = event.target.closest('[data-app]')?.dataset.app;
    if (app) return void setTimeout(() => { asking = ''; pals.openIn(app); }); // after the link has opened
    const button = event.target.closest('button');
    if (!button) return;
    const { kind, off, place: to, tape: turned, style: tuned, drop, station, pal, together: song, pick, mix, away, add: more, allow, less, more: longer, do: what } = button.dataset;
    if (pal === 'stop') pals.share(null);
    else if (pal === 'this') pals.share({ song: sounds.state().song }); // what plays now, in one tap
    else if (pal === 'join') {
      const { friend } = pals.state();
      if (button.getAttribute('aria-pressed') === 'true') sounds.pause('music');
      else pals.join(friend.share);
    } else if (pal) { asking = asking === pal ? '' : pal; draw(); }
    else if (song) pals.share({ song });
    else if (kind ?? off) sounds.toggle(kind ?? off);
    else if (to) { place = to; draw(); }
    else if (tuned) turnTo(tuned);
    else if (station) sounds.dropRadio(station);
    else if (drop) { style = null; sounds.dropStation(drop); }
    else if (what === 'search' || what === 'every') {
      open = open === what ? '' : what;
      draw();
      if (open === 'search') { search.value = wordsOf(style) ?? ''; search.focus(); }
    }
    else if (turned) {
      tape = turned;
      if (turned === 'phone' && sounds.state().song !== 'phone') sounds.pickSong('phone');
      draw();
      // An empty tape asks for music right away.
      if (turned === 'folder' && mine.folder() === null) add('Folder');
      else if (turned === 'mine' && !mine.list().some(song => !song.path)) add('Files');
    } else if (pick) sounds.pickSong(pick);
    else if (mix) sounds.pickMix(Number(mix));
    else if (away) mine.remove(away).then(() => sounds.forget(id => (away === 'folder/' ? id.startsWith(away) : id === away)), failed);
    else if (more) add(more);
    else if (allow === 'breaks' || allow === 'small') sounds.setQuiet({ [allow]: !sounds.state().quiet[allow] });
    else if (allow) sounds.allow(allow);
    else if (less ?? longer) sounds.setQuiet({ [less ?? longer]: sounds.state().quiet[less ?? longer] + (less ? -1 : 1) });
    else if (what === 'pause') sounds.pause(button.parentNode.dataset.part);
    else if (what === 'keep') sounds.keepMix();
    else if (what === 'dice') sounds.surprise();
    else if (what === 'sung') { style = style.endsWith('-sung') ? style.slice(0, -5) : style + '-sung'; draw(); }
    else if (what === 'like' || what === 'never') sounds[what](sounds.state().song);
    else if (what === 'order') sounds.nextOrder();
    else if (what) {
      sounds.skip(what === 'next' ? 1 : -1);
      tape = null; // turns to the tape that plays
      draw();
    } else { tab = button.id.replace('sound-tab-', ''); draw(); }
  });
  box.addEventListener('input', ({ target }) => {
    if (target === paste || target === search || target === address) return;
    const part = target.closest('[data-part]')?.dataset.part;
    if (part) { sounds.setVolume(part, Number(target.value)); fill(target, target.value); }
    else if (target.type === 'range') sounds.adjust(target.parentNode.dataset.level, { level: Number(target.value) });
    else if (target.dataset.kind) sounds.adjust(target.dataset.kind, { file: target.value });
  });
  // The time until the music comes back moves on while the panel is open.
  function tick() {
    const { hush } = sounds.state();
    if (hush) rows.find(row => row.part === hush.part).title.textContent = '☕ ' + left(hush.until);
  }
  return { draw, tick, show(name) { tab = name; draw(); } };
}
