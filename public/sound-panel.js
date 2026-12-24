// The sound panel: a round button and a volume bar for each sound of the room,
// a cassette for each song, and a small player that stays in reach below them:
// one row for the music and one for the room, each with its own pause and volume.
import { kinds, isOwn, songs } from './sounds.js';
import { canPick, canPickFolder } from './my-songs.js';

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
const cassettes = { 'lofi-b': ['#28335f', '#d88a4c'], 'song-chill': ['#5d8a79', '#e6cf9b'], 'song-moody': ['#8a6aa8', '#e0a6b4'] }; // the case and its label
const player = { play: 'M6 3l15 9-15 9z', pause: 'M5 4h5v16H5zM14 4h5v16h-5z', back: 'M12 5v14L2 12zM22 5v14l-10-7z', next: 'M12 5v14l10-7zM2 5v14l10-7z' };

const parts = { music: ['soundSongs', '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>'], room: ['soundRoom', icons.rain] }; // name and icon of each row

const folderIcon = '<path d="M3 19V5h6l2 3h10v11z"/>';

const drawing = inside => `<svg viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`;
const reel = x => `<g class="reel"><circle cx="${x}" cy="31" r="7" fill="#f5e8d5"/><path d="M${x} 25v12M${x - 6} 31h12" stroke="#251b15" stroke-width="2"/></g>`;
const cassette = ([shell, label]) => `<svg viewBox="0 0 96 62" aria-hidden="true"><rect x="1" y="1" width="94" height="60" rx="6" fill="${shell}" stroke="#6d5544" stroke-width="2"/><rect x="9" y="7" width="78" height="38" rx="3" fill="${label}"/><path d="M14 13h68" stroke="${shell}" stroke-width="3"/><rect x="20" y="20" width="56" height="22" rx="11" fill="#251b15"/>${reel(33)}${reel(63)}<path d="M24 61l4-10h40l4 10" fill="#251b15"/></svg>`;

const capital = word => word[0].toUpperCase() + word.slice(1);
export const kindText = kind => 'sound' + capital(kind);
export const fileText = file => 'sound' + file.split('-').map(capital).join('');

// Puts the panel into `box`. sounds: createSounds(). mine: createMySongs(). t: the text for a key.
// failed: called when a song or a folder could not be added.
// Texts carry data-i18n, so the page's own translation fills them in; draw()
// writes what depends on the choices and is called after each change. show() turns to a tab, 'room' or 'songs'.
export function mountSoundPanel(box, sounds, mine, t, failed) {
  // A sound with several versions: its name opens the list of them.
  const name = kind => {
    const text = `<span data-i18n="${kindText(kind)}" aria-hidden="true"></span>`;
    return kinds[kind].length < 2 ? text : `<label class="sound-pick">${text}${drawing('<path d="M6 9.5l6 6 6-6"/>')}<select data-kind="${kind}" data-i18n-label="${kindText(kind)}">${kinds[kind].map(file => `<option value="${file}" data-i18n="${fileText(file)}"></option>`).join('')}</select></label>`;
  };
  const allow = (what, icon, text) => `<button class="row" data-allow="${what}" role="switch" aria-checked="false"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span data-i18n="${text}"></span><span class="switch" aria-hidden="true"></span></button>`;
  const skips = `<button data-do="back" data-i18n-label="soundBack">${drawing(`<path d="${player.back}"/>`)}</button><button data-do="next" data-i18n-label="soundNext">${drawing(`<path d="${player.next}"/>`)}</button>`;
  box.innerHTML = `
    <div class="sound-tabs" role="tablist"><button id="sound-tab-room" role="tab" aria-controls="sound-room" data-i18n="soundRoom"></button><button id="sound-tab-songs" role="tab" aria-controls="sound-songs" data-i18n="soundSongs"></button></div>
    <div id="sound-room" role="tabpanel" aria-labelledby="sound-tab-room">
      <div class="sound-tiles">${Object.keys(kinds).map(kind => `<div class="sound-tile" data-kind="${kind}"><button class="sound-round" data-i18n-label="${kindText(kind)}">${drawing(icons[kind])}</button><input type="range" min=".05" max="1" step=".05">${name(kind)}</div>`).join('')}</div>
    </div>
    <div id="sound-songs" class="sound-tiles" role="tabpanel" aria-labelledby="sound-tab-songs" hidden>${songs.map(song => `<div class="sound-tile" data-song="${song}"><button class="sound-tape" data-i18n-label="${fileText(song)}">${cassette(cassettes[song])}</button><span data-i18n="${fileText(song)}" aria-hidden="true"></span></div>`).join('')}
      <div class="my-songs"${canPick ? '' : ' hidden'}><div class="my-list"></div><div class="my-add"><button data-add="Files" data-i18n-label="soundAddFiles">${drawing(`<path d="M8 18V6l7-1.500"/><circle cx="5.500" cy="18" r="2.500"/><path d="M17 11v8M13 15h8"/>`)}</button><button data-add="Folder" data-i18n-label="soundAddFolder"${canPickFolder ? '' : ' hidden'}>${drawing(folderIcon + '<path d="M12 10.500v6M9 13.500h6"/>')}</button></div></div>
    </div>
    <div class="card">${allow('alerts', '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4"/>', 'soundAlerts')}${allow('actions', '<path d="M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2.500 2.500 0 0 1 0 5h-2M9 5V3M12.500 5V3"/>', 'soundActions')}</div>
    <div class="sound-player">${Object.entries(parts).map(([part, [, icon]]) => `<div data-part="${part}"><button class="sound-round" data-do="pause"></button><div><div class="sound-now">${drawing(icon)}<b></b></div><input type="range" min="0" max="1" step=".01"></div>${part === 'music' ? skips : ''}</div>`).join('')}</div>`;
  const find = what => box.querySelector(what), all = what => [...box.querySelectorAll(what)];
  const tiles = all('[data-kind].sound-tile').map(tile => ({ kind: tile.dataset.kind, tile, button: tile.querySelector('button'), bar: tile.querySelector('input') }));
  const tapes = all('[data-song]').map(tile => ({ song: tile.dataset.song, tile, button: tile.querySelector('button') }));
  const rows = all('[data-part]').map(row => ({ part: row.dataset.part, pause: row.querySelector('button'), title: row.querySelector('b'), bar: row.querySelector('input') }));
  const myList = find('.my-list');
  let tab = 'room', drawn = null;

  // The names come from files, so they are only ever set as text.
  function drawMine() {
    const list = mine.list(), what = JSON.stringify([list.map(song => [song.id, song.name]), mine.folder(), t('sound')]);
    if (what === drawn) return;
    drawn = what;
    const icon = inside => { const box = document.createElement('span'); box.innerHTML = drawing(inside); return box.firstChild; };
    // away: the row has a cross.
    const row = (what, song, inside, away) => {
      const line = document.createElement('div'), pick = document.createElement(what === 'folder' ? 'div' : 'button'), name = document.createElement('span');
      name.textContent = song.name;
      pick.append(icon(inside), name);
      if (what !== 'folder') pick.dataset.own = song.id;
      line.append(pick);
      if (away) {
        const cross = document.createElement('button');
        cross.append(icon('<path d="M6 6l12 12M18 6L6 18"/>'));
        cross.dataset.away = song.id;
        cross.setAttribute('aria-label', t('soundRemove', song.name));
        line.append(cross);
      }
      return line;
    };
    const folder = mine.folder();
    myList.replaceChildren(
      ...list.filter(song => !song.path).map(song => row('song', song, parts.music[1], true)),
      ...folder === null ? [] : [row('folder', { id: 'folder/', name: folder }, folderIcon, true)],
      ...list.filter(song => song.path).map(song => row('song', song, parts.music[1], false)));
  }

  const songText = song => (isOwn(song) ? mine.list().find(({ id }) => id === song.slice(4))?.name : song && t(fileText(song))) || null;
  const press = (button, on) => { if (button.getAttribute('aria-pressed') !== String(on)) button.setAttribute('aria-pressed', on); };
  const fill = (bar, value) => { bar.value = value; bar.style.setProperty('--full', value * 100 + '%'); };
  function draw() {
    drawMine();
    const now = sounds.state(), on = Object.keys(kinds).filter(kind => now.kinds[kind].on);
    for (const { kind, tile, button, bar } of tiles) {
      const sounding = now.playing.room && now.kinds[kind].on;
      tile.classList.toggle('on', sounding);
      press(button, sounding);
      fill(bar, now.kinds[kind].level);
      bar.setAttribute('aria-label', t('soundLevel', t(kindText(kind))));
    }
    for (const select of all('select')) select.value = now.kinds[select.dataset.kind].file;
    for (const { song, tile, button } of tapes) {
      const sounding = now.playing.music && now.song === song;
      tile.classList.toggle('on', sounding);
      press(button, sounding);
    }
    for (const button of all('[data-own]')) press(button, now.playing.music && now.song === 'own:' + button.dataset.own);
    for (const button of all('[data-allow]')) button.setAttribute('aria-checked', String(now[button.dataset.allow]));
    for (const { part, pause, title, bar } of rows) {
      const name = t(parts[part][0]);
      pause.innerHTML = drawing(`<path d="${now.playing[part] ? player.pause : player.play}"/>`);
      pause.setAttribute('aria-label', t(now.playing[part] ? 'soundPause' : 'soundPlay', name));
      title.textContent = part === 'music' ? songText(now.song) ?? name : on.map(kind => t(kindText(kind))).join(t('soundComma')) || name;
      fill(bar, now.volume[part]);
      bar.setAttribute('aria-label', t('soundLevel', name));
    }
    for (const name of ['room', 'songs']) {
      find('#sound-tab-' + name).setAttribute('aria-selected', String(tab === name));
      find('#sound-' + name).hidden = tab !== name;
    }
  }

  box.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { kind, song, part } = button.parentNode.dataset, { allow, do: what, own, away, add } = button.dataset;
    if (own) sounds.pickSong('own:' + own);
    else if (away) mine.remove(away).then(() => sounds.forget(id => (away === 'folder/' ? id.startsWith(away) : id === away)), failed);
    else if (add) mine['add' + add]().catch(failed);
    else if (kind) sounds.toggle(kind);
    else if (song) sounds.pickSong(song);
    else if (allow) sounds.allow(allow);
    else if (what === 'pause') sounds.pause(part);
    else if (what) sounds.skip(what === 'next' ? 1 : -1);
    else { tab = button.id === 'sound-tab-songs' ? 'songs' : 'room'; draw(); }
  });
  box.addEventListener('input', ({ target }) => {
    const part = target.closest('[data-part]')?.dataset.part;
    if (part) { sounds.setVolume(part, Number(target.value)); fill(target, target.value); }
    else if (target.type === 'range') sounds.adjust(target.parentNode.dataset.kind, { level: Number(target.value) });
    else if (target.dataset.kind) sounds.adjust(target.dataset.kind, { file: target.value });
  });
  return { draw, show(name) { tab = name; draw(); } };
}
