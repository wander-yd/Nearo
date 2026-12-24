// Every sound in Nearo and what plays it. Each person picks for themselves: the
// choices stay in this browser, and all of it is off until someone turns it on.
const key = 'body-doubling:sounds', playingKey = 'body-doubling:sounds-playing';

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
const usual = { fire: .7, rain: .35, crickets: .35 }; // how loud until someone moves the bar
export const songs = ['lofi-b', 'song-chill', 'song-moody'];
// Things to notice, and small things people do in the room.
const alerts = { end: 'end-bowl', back: 'back-bowl', wave: 'wave-wood', heart: 'heart-box', came: 'kit-props-shop-bell' };
// Several files take turns.
const actions = { walk: 'steps-soft', sit: 'sit-chair', drink: ['drink-tea', 'drink-gulp'], cook: 'cook-pot', page: 'ear-page-turn' };
const SWITCH = 'kit-click-rocker-soft';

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
export function cleanSounds(kept) {
  return {
    volume: share(kept?.volume) ? kept.volume : .7,
    alerts: kept?.alerts === true,
    actions: kept?.actions === true,
    song: songs.includes(kept?.song) ? kept.song : null,
    calm: cleanMix(kept?.calm) ?? { on: [], level: {}, file: {} },
    focus: cleanMix(kept?.focus), // null: the same as calm, until something is changed during a focus
  };
}

// changed: called whenever the panel should be drawn again.
export function createSounds(changed = () => {}) {
  let set, playing = false, focusing = false, turn = 0;
  try { set = JSON.parse(localStorage.getItem(key)); } catch {}
  set = cleanSounds(set);
  // A new version reloads the page by itself; what was playing goes on.
  try { playing = sessionStorage.getItem(playingKey) === '1'; } catch {}
  const keep = () => {
    try {
      localStorage.setItem(key, JSON.stringify(set));
      if (playing) sessionStorage.setItem(playingKey, '1');
      else sessionStorage.removeItem(playingKey);
    } catch {}
  };
  const mix = () => (focusing && set.focus) || set.calm;
  // The mix to change. The first change during a focus gives focusing a mix of its own.
  const ownMix = () => (focusing ? set.focus ??= structuredClone(set.calm) : set.calm);
  const levelOf = kind => mix().level[kind] ?? usual[kind] ?? .45;
  const fileOf = kind => mix().file[kind] ?? kinds[kind][0];

  // ---- The player.
  let context = null, master, sleep = 0;
  const loaded = new Map(), live = new Set(), beds = new Map();
  function wake() {
    if (!context) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {} // iPhone: play along with other apps
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = set.volume;
      master.connect(context.destination);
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
  // Plays a file; ended is called when it is over by itself or could not be played.
  function play(file, { level = 1, ended = () => {}, alert = false } = {}) {
    const loop = loops[file], ready = wake(), gain = context.createGain(), sources = [];
    let over = false;
    const sound = {
      alert,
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
    live.add(sound);
    gain.connect(master);
    // Before the first tap on the page a browser plays nothing. A loop waits for
    // that; a short sound would come too late, so it is dropped.
    ready.catch(() => {});
    const allowed = loop ? null : Promise.race([ready, new Promise((_, no) => setTimeout(no, 1500, new Error('not allowed yet')))]);
    Promise.all([load(file), allowed]).then(([buffer]) => {
      if (over) return;
      const at = context.currentTime + .02, [times, gap] = repeats[file] ?? [1, 0];
      gain.gain.setValueAtTime(loop ? 0 : level, at);
      if (loop) gain.gain.linearRampToValueAtTime(level, at + .8);
      for (let i = 0; i < times; i++) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        if (loop) Object.assign(source, { loop: true, loopStart: SPARE, loopEnd: SPARE + loop });
        source.connect(gain);
        source.start(at + i * gap, loop ? SPARE : 0);
        sources.push(source);
      }
      if (!loop) sources.at(-1).onended = () => { if (!over) { finish(); ended(); } };
    }).catch(() => { if (!over) { finish(); ended(true); } });
    return sound;
  }

  // ---- The background: one bed per kind, and one for the song.
  function lay(name, file, level) {
    const bed = { file, level };
    beds.set(name, bed);
    bed.sound = play(file, {
      level,
      ended(failed) { // writing, typing and purring pause for a moment, then go on
        setTimeout(() => { if (beds.get(name) === bed) lay(name, file, bed.level); }, failed ? 15_000 : name === 'cat' ? 400 : 2500);
      },
    });
  }
  function sync() {
    const wanted = new Map();
    if (playing) {
      for (const kind of mix().on) wanted.set(kind, [fileOf(kind), levelOf(kind) * 1.4]);
      if (set.song) wanted.set('song', [set.song, 1]);
    }
    for (const [name, bed] of beds) {
      if (wanted.get(name)?.[0] === bed.file) continue;
      beds.delete(name);
      bed.sound.stop();
    }
    for (const [name, [file, level]] of wanted) {
      const bed = beds.get(name);
      if (!bed) lay(name, file, level);
      else if (bed.level !== level) { bed.level = level; bed.sound.level(level); }
    }
    changed();
  }
  const update = () => { keep(); sync(); };

  // Any tap lets the browser play what is waiting.
  for (const event of ['pointerup', 'keydown']) document.addEventListener(event, () => {
    if (live.size || set.alerts || set.actions) { wake().catch(() => {}); rest(); }
  }, true);
  // iPhones can come back from the background silent although they say they are playing.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && live.size) context.suspend().then(() => context.resume()).catch(() => {});
  });
  if (playing) sync();

  return {
    // What the panel shows.
    state: () => ({
      playing, focusing, song: set.song, volume: set.volume, alerts: set.alerts, actions: set.actions,
      kinds: Object.fromEntries(Object.keys(kinds).map(kind => [kind, { on: mix().on.includes(kind), level: levelOf(kind), file: fileOf(kind) }])),
    }),
    toggle(kind) {
      const on = mix().on.includes(kind);
      if (on && !playing) playing = true; // it was only paused
      else {
        const own = ownMix();
        own.on = on ? own.on.filter(name => name !== kind) : [...own.on, kind];
        if (!on) playing = true;
        else if (!own.on.length && !set.song) playing = false;
      }
      update();
    },
    // change: { level } or { file }. Changing something also turns it on.
    adjust(kind, change) {
      const own = ownMix();
      for (const [part, value] of Object.entries(change)) own[part][kind] = value;
      if (!own.on.includes(kind)) own.on.push(kind);
      playing = true;
      update();
    },
    pickSong(song) {
      const off = song === set.song && playing;
      set.song = off ? null : song;
      playing = !off || mix().on.length > 0;
      play(SWITCH);
      update();
    },
    skip(step) {
      const at = songs.indexOf(set.song);
      set.song = songs[at < 0 ? (step > 0 ? 0 : songs.length - 1) : (at + step + songs.length) % songs.length];
      playing = true;
      update();
    },
    pause() {
      playing = !playing;
      if (playing && !set.song && !mix().on.length) ownMix().on.push('fire'); // nothing chosen yet
      update();
    },
    setVolume(volume) {
      set.volume = volume;
      master?.gain.setTargetAtTime(volume, context.currentTime, .05);
      keep();
    },
    // which: 'alerts' or 'actions'. Turning one on lets you hear an example.
    allow(which) {
      set[which] = !set[which];
      if (set[which]) play(which === 'alerts' ? alerts.wave : actions.page);
      keep();
      changed();
    },
    setFocus(on) {
      if (focusing === on) return;
      focusing = on;
      sync();
    },
    // Something to notice. During a focus app.js decides whether it may be heard.
    alert(name) { if (set.alerts) play(alerts[name], { alert: true }); },
    // Someone does something in the room. Never during a focus. Returns { stop }.
    action(name) {
      if (!set.actions || focusing) return null;
      const files = [actions[name]].flat();
      return play(files[turn++ % files.length], { level: .8 });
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
