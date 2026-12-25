// Every sound in Nearo and what plays it. Each person picks for themselves: the
// choices stay in this browser, and only the alerts are on until someone turns them off.
const key = 'body-doubling:sounds', playingKey = 'body-doubling:sounds-playing', pairKey = 'body-doubling:sounds-together', placeKey = 'body-doubling:sounds-place';

export const firstStations = ['lofi', 'chillhop', 'jazz', 'piano', 'rock', 'metal'], mostStations = 10;

// Seconds of the repeating part. A loop's file has .3 s to spare at both ends,
// because MP3 adds a little silence there.
const loops = {
  'fire-soft': 56, 'fire-low': 56, 'rain-soft': 56, 'ear-rain-heavy': 28, 'ear-storm': 56, 'breeze-trees': 50, 'breeze-soft': 22, 'ear-gale': 28,
  'ear-birds': 56, 'ear-night': 56, 'crickets-soft': 56, 'cicada-soft': 28, 'ear-frog': 56, 'ear-crow': 56,
  'ear-ocean': 28, 'ear-stream': 28, 'ear-drip': 56, 'water-dive': 56, 'water-calm': 56, 'water-sea': 44, 'water-deep': 56, 'ear-train': 28, 'ear-traffic': 56, 'ear-city': 28, 'ear-space': 28,
  'ear-chime': 56, 'ear-clock': 28, 'ear-vinyl': 28, 'white-soft': 28, 'pink-layers': 28, 'brown-deep': 28,
  'lofi-b': 28.23528, 'song-chill': 24, 'song-moody': 68.57143,
};
const SPARE = .3;
// Short recordings played a few times in a row, `gap` seconds apart.
const repeats = { 'kit-writing-pencil-write': [4, 1.5], 'kit-keyboard-typing-steady-long': [3, 3.3], 'steps-soft': [2, 2.48] };

// What can sound in the background: the files to choose from, the first is the usual one.
import { cleanTaste, travels } from './taste.js';
import { createTunes, isList, isRadio, isTune, numberOf, styleOf } from './tunes.js';
export const kinds = {
  fire: ['fire-soft', 'fire-low'], rain: ['rain-soft'], heavy: ['ear-rain-heavy'], storm: ['ear-storm'],
  breeze: ['breeze-trees', 'breeze-soft'], gale: ['ear-gale'], birds: ['ear-birds'], night: ['ear-night'],
  crickets: ['crickets-soft'], cicada: ['cicada-soft'], frog: ['ear-frog'], crow: ['ear-crow'],
  ocean: ['ear-ocean'], stream: ['ear-stream'], drip: ['ear-drip'], water: ['water-dive', 'water-calm', 'water-sea', 'water-deep'],
  train: ['ear-train'], traffic: ['ear-traffic'], city: ['ear-city'], space: ['ear-space'],
  chime: ['ear-chime'], clock: ['ear-clock'], vinyl: ['ear-vinyl'], cat: ['ear-cat-purr'],
  pen: ['kit-writing-pencil-write'], keys: ['kit-keyboard-typing-steady-long'],
  white: ['white-soft'], pink: ['pink-layers'], brown: ['brown-deep'],
};
// The kinds by where they belong, in the order of the panel.
export const places = {
  weather: ['rain', 'heavy', 'storm', 'breeze', 'gale'], nature: ['birds', 'night', 'crickets', 'cicada', 'frog', 'crow'],
  waters: ['ocean', 'stream', 'drip', 'water'], home: ['fire', 'chime', 'clock', 'vinyl', 'cat', 'pen', 'keys'],
  town: ['train', 'traffic', 'city', 'space'], noise: ['white', 'pink', 'brown'],
};
// Mixes to start from. They can be taken away like the ones someone keeps.
const starters = [['fire', 'rain'], ['night', 'crickets', 'stream'], ['ocean', 'breeze']].map(on => ({ on, level: {}, file: {} }));
// Mixes that go well together, for the dice.
const surprises = [
  ['rain', 'fire', 'cat'], ['heavy', 'clock', 'vinyl'], ['storm', 'fire'], ['birds', 'stream', 'breeze'], ['night', 'frog', 'crickets'], ['cicada', 'chime', 'breeze'],
  ['ocean', 'gale'], ['ocean', 'birds'], ['rain', 'train'], ['train', 'pen'], ['rain', 'keys', 'vinyl'], ['drip', 'chime', 'night'], ['fire', 'pen', 'clock'], ['gale', 'fire', 'cat'],
  ['stream', 'night', 'fire'], ['city', 'rain', 'vinyl'], ['space', 'brown'],
];
const MOST_MIXES = 12;
export const orders = ['all', 'mix', 'one']; // of your own music: one after the other, in any order, the same one again
const usual = { fire: .7, rain: .35, crickets: .35 }; // how loud until someone moves the bar
export const songs = ['lofi-b', 'song-chill', 'song-moody'];
// A song from Jamendo is kept as in tunes.js. A song of your own is kept as 'own:' and its id in my-songs.js.
export const isOwn = song => typeof song === 'string' && song.startsWith('own:');
// Things to notice, and small things people do in the room.
const alerts = { end: 'end-bowl', back: 'back-bowl', wave: 'wave-wood', heart: 'heart-box', came: 'kit-props-shop-bell' };
// Several files take turns.
const actions = { walk: 'steps-soft', sit: 'sit-chair', drink: ['drink-tea', 'drink-gulp'], cook: 'cook-pot', page: 'ear-page-turn', clink: 'clink-mugs' };
const SWITCH = 'kit-click-rocker-soft';

// The two halves of the player, each with its own volume and pause.
const parts = ['music', 'room'];

const share = value => typeof value === 'number' && value >= 0 && value <= 1;
function cleanMix(mix) {
  if (!mix || typeof mix !== 'object') return null;
  const known = (part, fits) => Object.fromEntries(Object.keys(kinds).filter(kind => fits(mix[part]?.[kind], kind)).map(kind => [kind, mix[part][kind]]));
  return {
    on: Object.keys(kinds).filter(kind => Array.isArray(mix.on) && mix.on.includes(kind)),
    level: known('level', share),
    file: known('file', (file, kind) => kinds[kind].includes(file)),
  };
}
// When the music stops for a break, see quiet() in turns.js: [least, most, usual] minutes.
export const quietRange = { every: [5, 60, 14], stop: [1, 5, 1] };
const cleanQuiet = kept => ({
  breaks: kept?.breaks === true,
  small: kept?.small === true,
  ...Object.fromEntries(Object.entries(quietRange).map(([name, [least, most, usual]]) => [name, Number.isInteger(kept?.[name]) && kept[name] >= least && kept[name] <= most ? kept[name] : usual])),
});
export function cleanSounds(kept) {
  return {
    volume: Object.fromEntries(parts.map(part => [part, [kept?.volume?.[part], kept?.volume].find(share) ?? .7])), // it was one number for both
    // On until someone turns it off. Off in choices from before that became so says nothing, so chosen tells them apart.
    alerts: kept?.alerts !== false || kept.chosen !== true,
    chosen: kept?.chosen === true,
    ...cleanQuiet(kept),
    radios: [...new Set(Array.isArray(kept?.radios) ? kept.radios.filter(isRadio) : [])].slice(0, 30),
    stations: [...new Set(Array.isArray(kept?.stations) ? kept.stations.filter(isList) : firstStations)].slice(0, mostStations),
    ...Object.fromEntries(['liked', 'never'].map(name => [name, (Array.isArray(kept?.[name]) ? kept[name] : []).filter(id => /^\d{1,12}$/.test(id)).slice(0, 500)])), // songs from Jamendo, by number
    actions: kept?.actions === true,
    song: songs.includes(kept?.song) || isOwn(kept?.song) || isTune(kept?.song) || isRadio(kept?.song) || kept?.song === 'phone' ? kept.song : null,
    songAt: Number.isSafeInteger(kept?.songAt) && kept.songAt > 0 ? kept.songAt : 0, // when it was chosen, or came by itself
    order: orders.includes(kept?.order) ? kept.order : 'all',
    mixes: (Array.isArray(kept?.mixes) ? kept.mixes : starters).map(cleanMix).filter(mix => mix?.on.length).slice(0, MOST_MIXES),
    calm: cleanMix(kept?.calm) ?? { on: [], level: {}, file: {} },
    focus: cleanMix(kept?.focus), // null: the same as calm, until something is changed during a focus
  };
}

// What a page hands to the desktop program on the same computer: what to play, and what plays in the page now.
// The program doesn't know the files, so each comes with its times. A song from your own files stays here.
export function cleanHanded(from) {
  const files = Object.values(kinds).flat(), song = songs.includes(from?.music) || isTune(from?.music) || isRadio(from?.music) ? from.music : null;
  const room = Array.isArray(from?.room) ? from.room.filter(one => files.includes(one?.file) && typeof one.level === 'number' && one.level >= 0 && one.level <= 1.5).slice(0, files.length) : [];
  return {
    music: song && { song, loop: loops[song] ?? 0 },
    room: room.map(({ file, level }) => ({ song: file, level, loop: loops[file] ?? 0, gap: loops[file] ? 0 : file === kinds.cat[0] ? .4 : 2.5 })),
    playing: Object.fromEntries(parts.map(part => [part, from?.playing?.[part] === true])),
  };
}

// changed: called whenever the panel should be drawn again. mine: your own music, see my-songs.js.
// failed: called when a song of your own cannot be played.
// clock: the time that both devices share.
export function createSounds(changed = () => {}, mine = { list: () => [], ready: Promise.resolve() }, failed = () => {}, clock = Date.now, tunes = createTunes(), phone = null) {
  let set, focusing = false, turn = 0;
  try { set = JSON.parse(localStorage.getItem(key)); } catch {}
  set = cleanSounds(set);
  if (set.song === 'phone' && !phone) set.song = null; // 'phone': the music app on the phone
  // A new version reloads the page by itself; what was playing goes on.
  const playing = { music: false, room: false };
  try {
    const kept = sessionStorage.getItem(playingKey) ?? '';
    for (const part of parts) playing[part] = kept === '1' || kept.includes(part); // '1': kept by a version with one pause for both
  } catch {}
  playing.music &&= Boolean(set.song) && set.song !== 'phone';
  playing.room &&= set.calm.on.length > 0 || Boolean(set.focus?.on.length);
  // A song heard together: { song, at }, at is when it began. Everyone plays it from the same place.
  let pair = null;
  try { pair = JSON.parse(sessionStorage.getItem(pairKey)); } catch {}
  let two = false, apart = 0; // whether the other one hears the same now
  let through = 0; // the break that someone wanted music in
  let hush = 0, hushed = null; // until when the music is silent for a break, and which part is: 'music', or 'room' without any
  const paused = new Map(); // where a song of Nearo's stopped for a break
  const place = song => Math.max(0, clock() - pair.at) / 1000 % (loops[song] ?? Infinity);
  let was = set.song;
  const keep = () => {
    if (set.song !== was) { was = set.song; set.songAt = Math.round(clock()); }
    try {
      if (pair) sessionStorage.setItem(pairKey, JSON.stringify(pair));
      else sessionStorage.removeItem(pairKey);
      localStorage.setItem(key, JSON.stringify(set));
      sessionStorage.setItem(playingKey, parts.filter(part => playing[part]).join());
    } catch {}
  };
  const mix = () => (focusing && set.focus) || set.calm;
  // The mix to change. The first change during a focus gives focusing a mix of its own.
  const ownMix = () => (focusing ? set.focus ??= structuredClone(set.calm) : set.calm);
  const levelOf = kind => mix().level[kind] ?? usual[kind] ?? .45;
  const fileOf = kind => mix().file[kind] ?? kinds[kind][0];
  // The mix that plays now, with only what can be heard in it.
  const heard = () => {
    const on = Object.keys(kinds).filter(kind => mix().on.includes(kind));
    return { on, level: Object.fromEntries(on.map(kind => [kind, levelOf(kind)])), file: Object.fromEntries(on.map(kind => [kind, fileOf(kind)])) };
  };
  // Two mixes are the same with the same sounds in them, however loud.
  const sameMix = ({ on }) => on.length === mix().on.length && on.every(kind => mix().on.includes(kind));
  // The songs that follow each other: Nearo's, the ones you picked, or your folder.
  const own = folder => mine.list().filter(song => Boolean(song.path) === folder).map(song => 'own:' + song.id);
  const album = song => (isRadio(song) ? set.radios : isTune(song) ? tunes.list(styleOf(song)).map(tune => tune.song) : isOwn(song) ? own(song.startsWith('own:folder/')) : songs);
  let more = null; // the list of songs like one that was liked, for when this one is over
  // chosen: someone skipped, instead of the song being over.
  function after(song, step, chosen = false) {
    const all = album(song), at = all.indexOf(song), wanted = song => !set.never.includes(numberOf(song));
    // Two who listen together get the same songs, whatever each of them likes.
    if (isTune(song) && (!two || chosen)) {
      const alike = step > 0 && more ? tunes.list(more).find(tune => wanted(tune.song)) : null;
      if (alike) { more = null; return alike.song; }
      const others = set.order === 'mix' ? all.filter(other => other !== song && wanted(other)) : [];
      if (others.length) return others[Math.floor(Math.random() * others.length)];
      for (let i = 1; i <= all.length; i++) {
        const next = all[(at + step * i + all.length * i) % all.length];
        if (wanted(next)) return next;
      }
      return null;
    }
    if (isOwn(song) && set.order === 'mix' && all.length > 1) return all.filter(other => other !== song)[Math.floor(Math.random() * (all.length - 1))];
    return all[at < 0 ? 0 : (at + step + all.length) % all.length] ?? null;
  }

  // What plays when a song is over.
  const following = song => (!two && set.order === 'one' ? song : after(song, 1));
  // Songs from Jamendo that two hear together follow each other at the same moments: the next begins when this one is over.
  function catchUp() {
    for (let tune; isTune(pair?.song) && (tune = tunes.find(pair.song)) && place(pair.song) >= tune.seconds - .5;) pair = { song: following(pair.song), at: pair.at + tune.seconds * 1000 };
    if (pair) set.song = pair.song;
  }

  // ---- The player.
  let context = null, sleep = 0;
  const volumes = {}; // music and room, and one for the alerts
  // Alerts follow the louder one, so turning only the rain or the music down does not hide them.
  const loudness = () => ({ ...set.volume, alerts: Math.max(...Object.values(set.volume)) });
  const loaded = new Map(), live = new Set(), beds = new Map();
  function wake() {
    if (!context) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {} // iPhone: play along with other apps
      context = new AudioContext();
      for (const [part, volume] of Object.entries(loudness())) {
        volumes[part] = context.createGain();
        volumes[part].gain.value = volume;
        volumes[part].connect(context.destination);
      }
    }
    clearTimeout(sleep);
    return context.resume();
  }
  // With nothing to play, let the phone's audio sleep.
  function rest() {
    clearTimeout(sleep);
    if (!live.size) sleep = setTimeout(() => context.suspend(), 4000);
  }
  function load(file) {
    if (!loaded.has(file)) {
      const sound = fetch('/sounds/' + file + '.mp3').then(response => {
        if (!response.ok) throw new Error(response.status);
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes));
      loaded.set(file, sound);
      sound.catch(() => loaded.delete(file));
    }
    return loaded.get(file);
  }
  // Plays a file; part: whose volume it follows; ended is called when it is over by itself or could not be played.
  function play(file, { part, level = 1, ended = () => {} }) {
    const loop = loops[file], ready = wake(), gain = context.createGain(), sources = [];
    let over = false;
    const sound = {
      alert: part === 'alerts',
      level: value => gain.gain.setTargetAtTime(value, context.currentTime, .1),
      stop() {
        if (over) return;
        finish();
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, .12);
        for (const source of sources) source.stop(now + .7);
      },
    };
    const finish = () => {
      over = true;
      live.delete(sound);
      if (loop && ![...live].some(other => other.file === file)) loaded.delete(file); // a long one takes several MB
      rest();
    };
    sound.file = file;
    sound.at = () => (sound.from === undefined ? 0 : (sound.from + context.currentTime) % loop);
    // How many seconds a song heard together is away from where it should be.
    sound.off = () => {
      if (sound.from === undefined) return 0;
      const off = Math.abs(sound.from + context.currentTime - place(file)) % loop;
      return Math.min(off, loop - off);
    };
    live.add(sound);
    gain.connect(volumes[part]);
    // Before the first tap on the page a browser plays nothing. A loop waits for
    // that; a short sound would come too late, so it is dropped.
    ready.catch(() => {});
    const allowed = loop ? null : Promise.race([ready, new Promise((_, no) => setTimeout(no, 1500, new Error('not allowed yet')))]);
    Promise.all([load(file), allowed]).then(([buffer]) => {
      if (over) return;
      const at = context.currentTime + .02, [times, gap] = repeats[file] ?? [1, 0];
      gain.gain.setValueAtTime(loop ? 0 : level, at);
      if (loop) gain.gain.linearRampToValueAtTime(level, at + .8);
      const from = !loop ? 0 : pair?.song === file ? place(file) + .02 : paused.get(file) ?? 0;
      paused.delete(file);
      if (loop) sound.from = from - at;
      for (let i = 0; i < times; i++) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        if (loop) Object.assign(source, { loop: true, loopStart: SPARE, loopEnd: SPARE + loop });
        source.connect(gain);
        source.start(at + i * gap, loop ? SPARE + from % loop : 0);
        sources.push(source);
      }
      if (!loop) sources.at(-1).onended = () => { if (!over) { finish(); ended(); } };
    }).catch(() => { if (!over) { finish(); ended(true); } });
    return sound;
  }

  // Plays a song of your own, straight from its file: as a loop like the others it would take up to 100 MB.
  let walled = false; // whether songs from Jamendo cannot go through the page's own volume
  // Safari on an iPhone lets a song begin by itself only in a player that was once started by a tap, so a player
  // that is done is used again for the next song.
  const spare = [];
  function playerFor(mixed) {
    const at = spare.findIndex(player => Boolean(player.out) === mixed);
    if (at >= 0) return spare.splice(at, 1)[0];
    const audio = new Audio();
    if (mixed) audio.crossOrigin = 'anonymous';
    audio.load(); // still within the tap; the song's address comes later
    return { audio, out: mixed ? context.createMediaElementSource(audio) : null };
  }
  let left = null; // where a song that is no loop was paused: { song, at }
  // From one page to the next, the cabin and the café, a song goes on from where it was.
  try {
    const kept = JSON.parse(sessionStorage.getItem(placeKey));
    sessionStorage.removeItem(placeKey);
    if (kept?.song === set.song && kept.at > 0) {
      if (loops[kept.song]) paused.set(kept.song, kept.at);
      else left = { song: kept.song, at: kept.at };
    }
  } catch {}
  addEventListener('pagehide', () => {
    if (!set.song || isRadio(set.song)) return;
    const at = beds.get('song')?.sound.at() || paused.get(set.song) || (left?.song === set.song && left.at);
    try { if (at) sessionStorage.setItem(placeKey, JSON.stringify({ song: set.song, at })); } catch {}
  });
  function stream(song, ended) {
    wake().catch(() => {});
    const tune = isTune(song), radio = isRadio(song), plain = radio || tune && walled, player = playerFor(!plain), { audio } = player, events = new AbortController(), { signal } = events, gain = context.createGain(), url = {};
    let over = false;
    const finish = () => {
      over = true;
      live.delete(sound);
      removeEventListener('pointerup', again, true);
      rest();
    };
    const close = () => {
      if (signal.aborted) return;
      events.abort();
      audio.pause();
      audio.removeAttribute('src');
      URL.revokeObjectURL(url.now);
      player.out?.disconnect();
      gain.disconnect();
      spare.push(player);
    };
    const fail = () => { if (!over) { finish(); close(); ended(true); } };
    // Before the first tap on the page a browser plays nothing: then that tap starts it.
    const again = () => audio.src && audio.play().catch(error => { if (!['NotAllowedError', 'AbortError'].includes(error.name)) fail(); });
    const sound = {
      file: song,
      level: value => gain.gain.setTargetAtTime(value, context.currentTime, .1),
      at: () => audio.currentTime,
      loud() { if (plain) audio.volume = set.volume.music; },
      stop() {
        if (over) return;
        finish();
        left = radio ? null : { song, at: audio.currentTime };
        gain.gain.setTargetAtTime(0, context.currentTime, .12);
        setTimeout(close, 700);
      },
    };
    // Heard together: a second and a half is close enough for a song from the network.
    if (tune) Object.assign(sound, {
      off: () => (audio.paused || !audio.duration || Math.abs(audio.currentTime - place(song)) < 1.5 ? 0 : 2),
      follow() { if (place(song) < audio.duration) audio.currentTime = place(song); },
    });
    live.add(sound);
    if (plain) sound.loud();
    else {
      player.out.connect(gain);
      gain.connect(volumes.music);
    }
    addEventListener('pointerup', again, true);
    audio.addEventListener('playing', () => removeEventListener('pointerup', again, true), { once: true, signal });
    audio.addEventListener('error', () => {
      if (!tune || plain || over) return fail();
      // Perhaps Jamendo does not let the page mix its songs: then the browser plays them itself.
      walled = true;
      finish();
      close();
      const bed = beds.get('song');
      if (bed?.sound === sound) bed.sound = stream(song, ended);
    }, { signal });
    audio.addEventListener('ended', () => { if (!over) { finish(); close(); left = null; ended(false); } }, { signal });
    (radio ? Promise.resolve({ audio: song.slice(6) }) : tune ? tunes.get(song) : mine.ready.then(() => mine.file(song.slice(4)))).then(file => {
      if (over) return;
      audio.src = file.audio ? file.audio : url.now = URL.createObjectURL(file);
      if (pair?.song === song) {
        // Its list may only have come in now: perhaps the next song is already on.
        if (place(song) >= file.seconds - .5) { sound.stop(); beds.delete('song'); return update(); }
        audio.currentTime = place(song);
      } else if (left?.song === song) audio.currentTime = left.at;
      return again();
    }).catch(fail);
    return sound;
  }

  // ---- The background: one bed per kind, and one for the song.
  let misses = 0; // songs of your own in a row that could not be played
  function lay(name, file, level) {
    const bed = { file, level };
    beds.set(name, bed);
    if (isOwn(file) || isTune(file) || isRadio(file)) {
      bed.sound = stream(file, wrong => {
        if (beds.get(name) !== bed) return;
        beds.delete(name);
        const all = album(file);
        misses = wrong ? misses + 1 : 0;
        if (wrong) failed();
        if (pair && !wrong && misses < 5) {
          const { seconds } = tunes.find(file);
          pair = { song: following(file), at: pair.at + seconds * 1000 };
          set.song = pair.song;
        } else if (misses < Math.min(all.length, 5)) set.song = wrong ? after(file, 1) : following(file);
        else { misses = 0; playing.music = false; }
        update();
      });
      return;
    }
    bed.sound = play(file, {
      part: name === 'song' ? 'music' : 'room',
      level,
      ended(failed) { // writing, typing and purring pause for a moment, then go on
        setTimeout(() => { if (beds.get(name) === bed) lay(name, file, bed.level); }, failed ? 15_000 : name === 'cat' ? 400 : 2500);
      },
    });
  }
  // A phone that slept, or a page that waited for its first tap, is late: then the song starts again in the right place.
  setInterval(() => {
    const bed = beds.get('song');
    if (!pair || !bed || context?.state !== 'running' || !(bed.sound.off?.() > .15)) return;
    if (bed.sound.follow) return bed.sound.follow();
    bed.sound.stop();
    lay('song', bed.file, bed.level);
  }, 3000);
  function sync() {
    if (pair && playing.music && set.song === pair.song && !beds.has('song')) catchUp();
    // Whoever shows what they hear goes on showing it with the next song they pick.
    if (pair && (!playing.music || set.song !== pair.song)) {
      pair = playing.music && travels(set.song) ? { song: set.song, at: Math.round(clock()) } : null;
      keep();
    }
    hushed = !hush ? null : playing.music && set.song ? 'music' : 'room';
    const wanted = new Map();
    if (playing.room && hushed !== 'room') for (const kind of mix().on) wanted.set(kind, [fileOf(kind), levelOf(kind) * 1.4]);
    if (playing.music && set.song && set.song !== 'phone' && hushed !== 'music') wanted.set('song', [set.song, 1]);
    for (const [name, bed] of beds) {
      if (wanted.get(name)?.[0] === bed.file) continue;
      beds.delete(name);
      if (hushed === 'music' && name === 'song' && loops[bed.file]) paused.set(bed.file, bed.sound.at());
      bed.sound.stop();
    }
    for (const [name, [file, level]] of wanted) {
      const bed = beds.get(name);
      if (!bed) lay(name, file, level);
      else if (bed.level !== level) { bed.level = level; bed.sound.level(level); }
    }
    tellPhone();
    changed();
  }
  const update = () => { keep(); sync(); };

  // The phone's app keeps what plays here going behind other apps, with buttons of its own.
  let last = null; // what they paused, or what played last
  function tellPhone() {
    const music = playing.music && Boolean(set.song) && set.song !== 'phone', room = playing.room && mix().on.length > 0;
    if (music || room) last = { music, room };
    const waits = last?.music && set.song && set.song !== 'phone' || last?.room && mix().on.length > 0;
    phone?.mine(music ? 'music' : room ? 'room' : waits ? 'paused' : 'off', button => {
      if (button === 'next' || button === 'previous') {
        if (!set.song || set.song === 'phone') return;
        set.song = after(set.song, button === 'next' ? 1 : -1);
        playing.music = Boolean(set.song);
      } else for (const part of parts) if (last?.[part] && !(part === 'music' && set.song === 'phone')) playing[part] = button === 'play';
      update();
    });
  }

  // Any tap lets the browser play what is waiting.
  for (const event of ['pointerup', 'keydown']) document.addEventListener(event, () => {
    if (live.size || set.alerts || set.actions) { wake().catch(() => {}); rest(); }
  }, true);
  // iPhones can come back from the background silent although they say they are playing.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && live.size) context.suspend().then(() => context.resume()).catch(() => {});
  });
  if (playing.music || playing.room) sync();
  else tellPhone();
  // What the phone says. Nearo's own sounds count as playing there, so then only silence tells something;
  // and while the music rests it is quiet, but not stopped.
  phone?.listen(on => {
    if (set.song !== 'phone' || on === playing.music || (on ? live.size : hush)) return;
    playing.music = on;
    update();
  });
  function press(button) {
    const own = beds.has('song');
    set.song = 'phone';
    playing.music = button !== 'pause';
    update();
    setTimeout(phone.press, own ? 900 : 0, button); // Nearo's own song has to be over, or the button could mean that one
  }

  return {
    // What the panel shows.
    state: () => ({
      playing: { ...playing }, hush: hushed && playing[hushed] ? { part: hushed, until: hush } : null, quiet: cleanQuiet(set), focusing, song: set.song, stations: set.stations, radios: set.radios, liked: set.liked, never: set.never, order: set.order, together: pair && { ...pair }, two: Boolean(pair) && two, canShare: playing.music && travels(set.song), volume: { ...set.volume }, alerts: set.alerts, actions: set.actions,
      mixes: set.mixes.map(mix => ({ on: mix.on, now: sameMix(mix) })),
      kinds: Object.fromEntries(Object.keys(kinds).map(kind => [kind, { on: mix().on.includes(kind), level: levelOf(kind), file: fileOf(kind) }])),
    }),
    // For the desktop program, see cleanHanded.
    hand: () => ({ music: set.song, room: mix().on.map(kind => ({ file: fileOf(kind), level: levelOf(kind) * 1.4 })), playing: { music: playing.music && set.song !== 'phone', room: playing.room } }),
    // The desktop program plays this part now, so it stops here.
    took(part) {
      if (!parts.includes(part) || !playing[part] || part === 'music' && set.song === 'phone') return;
      playing[part] = false;
      update();
    },
    toggle(kind) {
      const bed = ownMix(), on = bed.on.includes(kind);
      bed.on = on ? bed.on.filter(name => name !== kind) : [...bed.on, kind];
      if (!on) playing.room = true;
      else if (!bed.on.length) playing.room = false;
      update();
    },
    // change: { level } or { file }. Changing something also turns it on.
    adjust(kind, change) {
      const own = ownMix();
      for (const [part, value] of Object.entries(change)) own[part][kind] = value;
      if (!own.on.includes(kind)) own.on.push(kind);
      playing.room = true;
      update();
    },
    pickSong(song) {
      if (song === 'phone') return press(set.song === 'phone' && playing.music ? 'pause' : 'play');
      playing.music = song !== set.song || !playing.music; // the one that plays is only paused
      set.song = song;
      play(SWITCH, { part: 'music' });
      update();
    },
    // Keeps the mix of now, or takes it away when it is already kept.
    keepMix() {
      const at = set.mixes.findIndex(sameMix);
      if (at >= 0) set.mixes.splice(at, 1);
      else if (mix().on.length) set.mixes = [heard(), ...set.mixes].slice(0, MOST_MIXES);
      update();
    },
    // Plays a kept mix, or pauses the one that plays.
    pickMix(at) {
      const picked = set.mixes[at];
      if (sameMix(picked)) playing.room = !playing.room;
      else {
        Object.assign(ownMix(), structuredClone(picked));
        playing.room = true;
      }
      update();
    },
    surprise() {
      const others = surprises.filter(on => !sameMix({ on }));
      Object.assign(ownMix(), { on: [...others[Math.floor(Math.random() * others.length)]], level: {}, file: {} });
      playing.room = true;
      update();
    },
    // The room sounds the way it looks: something in it was switched on or off.
    follow(kind, on) {
      if (on === (playing.room && mix().on.includes(kind))) return;
      if (!on && !playing.room) return;
      if (on && !playing.room) ownMix().on = []; // it starts with this sound alone, not with what was paused
      this.toggle(kind);
    },
    addRadio(song) {
      set.radios = [song, ...set.radios.filter(other => other !== song)].slice(0, 30);
      if (set.song !== song || !playing.music) this.pickSong(song);
    },
    dropRadio(song) {
      set.radios = set.radios.filter(other => other !== song);
      if (set.song === song) { set.song = null; playing.music = false; }
      update();
    },
    // A list from Jamendo you turned to stays at hand; the one that came first goes when there are too many.
    keepStation(list) {
      if (set.stations.includes(list)) return;
      set.stations = [list, ...set.stations].slice(0, mostStations);
      keep();
    },
    dropStation(list) { set.stations = set.stations.filter(other => other !== list); keep(); changed(); },
    // A song from Jamendo: more like it, or never again. Once more takes it back.
    like(song) {
      const id = numberOf(song), liked = set.liked.includes(id);
      set.liked = liked ? set.liked.filter(other => other !== id) : [id, ...set.liked].slice(0, 500);
      more = liked ? null : 'like-' + id;
      if (more) tunes.load(more).catch(() => {});
      keep();
      changed();
    },
    never(song) {
      const next = after(song, 1), id = numberOf(song);
      set.never = [id, ...set.never].slice(0, 500);
      set.liked = set.liked.filter(other => other !== id);
      if (set.song === song) set.song = next === song ? null : next;
      playing.music &&= Boolean(set.song);
      update();
    },
    nextOrder() {
      set.order = orders[(orders.indexOf(set.order) + 1) % orders.length];
      keep();
      changed();
    },
    // A song of your own was taken away.
    forget(gone) {
      if (!isOwn(set.song) || !gone(set.song.slice(4))) return;
      set.song = null;
      playing.music = false;
      update();
    },
    // Plays one of Nearo's songs from the same place as the other one, or starts it for both.
    // A song that already plays goes on from where it is.
    joinSong(song, at = Math.round(clock() - (beds.get('song')?.file === song ? beds.get('song').sound.at() : 0) * 1000)) {
      beds.get('song')?.sound.stop();
      beds.delete('song');
      pair = { song, at };
      set.song = song;
      playing.music = true;
      update();
    },
    // What your other devices share with this one, see taste.js.
    taste: () => cleanTaste({ liked: set.liked, never: set.never, stations: set.stations, song: set.song, at: set.songAt }, Infinity),
    // Nothing starts to play, and a song that plays stays.
    takeTaste({ liked, never, stations, song, at }) {
      Object.assign(set, { liked, never, stations });
      if (song && at > set.songAt && !playing.music) { set.song = was = song; set.songAt = at; }
      keep();
      changed();
    },
    // Whether the other one hears the same. Their next song begins a moment before or after yours, so it takes a while to count as apart.
    both(same) {
      if (same) { clearTimeout(apart); apart = 0; two = true; }
      else if (two) apart ||= setTimeout(() => { apart = 0; two = false; changed(); }, 10_000);
    },
    skip(step) {
      if (set.song === 'phone') return press(step > 0 ? 'next' : 'previous');
      set.song = set.song ? after(set.song, step, true) : songs.at(step > 0 ? 0 : -1);
      playing.music = true;
      update();
    },
    // part: 'music' or 'room'.
    pause(part) {
      if (hushed === part && playing[part]) {
        through = hush; // plays on through this break
        hush = 0;
        if (part === 'music' && set.song === 'phone') phone.press('play');
        return update();
      }
      if (part === 'music' && set.song === 'phone') return press(playing.music ? 'pause' : 'play');
      playing[part] = !playing[part];
      // Nothing chosen yet.
      if (part === 'music') set.song ??= songs[0];
      else if (playing.room && !mix().on.length) ownMix().on.push('fire');
      update();
    },
    setVolume(part, volume) {
      set.volume[part] = volume;
      if (context) for (const [name, value] of Object.entries(loudness())) volumes[name].gain.setTargetAtTime(value, context.currentTime, .05);
      beds.get('song')?.sound.loud?.();
      keep();
    },
    // The music is silent until then, 0: it plays. Called all the time.
    rest(until) {
      if (until && until === through) until = 0;
      if (hush === until) return;
      hush = until;
      if (!until) phone?.ask();
      sync();
    },
    // The phone stops its music for these by itself. A song of Nearo's own is stopped by rest().
    planRests: rests => phone?.plan(playing.music && set.song !== 'phone' ? [] : rests),
    setQuiet(change) {
      Object.assign(set, cleanQuiet({ ...set, ...change }));
      keep();
      changed();
    },
    // which: 'alerts' or 'actions'. Turning one on lets you hear an example.
    allow(which) {
      set[which] = !set[which];
      if (which === 'alerts') set.chosen = true;
      if (set[which]) which === 'alerts' ? play(alerts.wave, { part: 'alerts' }) : play(actions.page, { part: 'room' });
      keep();
      changed();
    },
    setFocus(on) {
      if (focusing === on) return;
      focusing = on;
      sync();
    },
    // Something to notice. During a focus app.js decides whether it may be heard.
    alert(name) { if (set.alerts) play(alerts[name], { part: 'alerts' }); },
    // Someone does something in the room. Never during a focus. Returns { stop }.
    action(name) {
      if (!set.actions || focusing) return null;
      const files = [actions[name]].flat();
      return play(files[turn++ % files.length], { part: 'room', level: .8 });
    },
    ringing: () => [...live].some(sound => sound.alert),
  };
}

// Calls back at a moment, also while the page is hidden: browsers slow down a
// hidden page's own timers to once a minute, but not a worker's.
export function createAlarm(ring) {
  let worker = null, set = 0;
  return moment => {
    if (moment === set) return;
    set = moment;
    try {
      worker ??= Object.assign(new Worker(URL.createObjectURL(new Blob(
        ['let t; onmessage = e => { clearTimeout(t); if (e.data) t = setTimeout(() => postMessage(0), e.data); };'], { type: 'text/javascript' }))), { onmessage: ring });
      worker.postMessage(moment ? Math.max(1, moment - Date.now() + 20) : 0);
    } catch {} // without a worker the page's own clock still rings, a little late
  };
}
