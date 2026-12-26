// The cafés: one for each home, opened by whoever of the two goes in first and gone when
// the last person has left. Everything is in memory only, so a restart closes them all.
//
// Friends need no account. They come with the code of the café and knock: they wait outside, and
// see nothing of the café, until one of the two lets them in. A friend who was let in holds a pass
// for coming back after a broken connection, until the café closes or they are asked to leave.
//
// People who meet here can become friends when both say so. That needs an account: a friend's page
// tells which one is theirs, and nobody else hears more than that there is one. One of the two can
// invite their own friends: that opens the door before they come, so they need no code and no knock.
import { randomBytes, randomInt } from 'node:crypto';
import { cleanLook, cleanSaved, guestLooks } from './public/looks.js';
import { cleanCafeStatus } from './public/status.js';
import { cleanTurn } from './public/turns.js';

const homeSeats = [0, 1], guestSeats = [2, 3]; // the two from the home sit at the window
const MOST_WAITING = 3;
const KEEP = 60_000; // how long a seat waits for someone whose connection broke
const WAIT = 5 * 60_000; // how long someone may stand outside
const MOST_MESSAGES = 40; // from one page in ten seconds
// Why a page is closed. The page shows its own words for each.
const FULL = 4003, OTHER_TAB = 4004, BUSY = 4005, NO_SUCH = 4008, REFUSED = 4009, NOBODY = 4010, LEAVE = 4011;

// send(ws, data) sends to one page. moved(home) is told when somebody came, left or came back.
// atHome(home, account) says whether someone has the home open. db keeps who is friends with whom.
// invited(account) is told when what invitesFor(account) says may have changed.
export function createCafes({ version, most, cleanName, send, moved, atHome, invited, db }) {
  const cafes = new Map(); // home -> { home, code, people, waiting, passes, invites }, invites: [{ key, by, name, account }]
  const codes = new Map(); // code -> café

  function newCode(cafe) {
    codes.delete(cafe.code);
    do cafe.code = String(randomInt(1_000_000)).padStart(6, '0'); while (codes.has(cafe.code));
    codes.set(cafe.code, cafe);
  }
  function broadcast(cafe) {
    const now = Date.now(), people = [...cafe.people.values()].map(({ id, seat, account, name = '', look = null, status = 'here', away, ws, end, up, rest, from }) =>
      ({ id, seat, guest: !account, name, look, status, away, online: Boolean(ws), end, up, rest, from }));
    const waiting = [...cafe.waiting.values()].map(({ id, name, pick }) => ({ id, name, pick }));
    for (const person of cafe.people.values()) {
      const { ws, id, account } = person;
      if (ws) send(ws, { type: 'cafe', version, now, me: id, people: people.map(one => ({ ...one, ...tie(person, cafe.people.get(one.id)) })), ...(account && { code: cafe.code, waiting, pals: palsOf(cafe, person) }) });
    }
  }
  // What one person knows of another: known says that they can be blocked, tie how the two stand.
  // Whoever is blocked or ignored is not told: they only see that they asked.
  function tie(person, other) {
    if (other === person || person.account && other.account || person.who && person.who === other.who) return {};
    const known = Boolean(other.who);
    if (known && person.friends?.has(other.who)) return { known, tie: 'friend' };
    if (known && person.blocks?.has(other.who)) return { known, tie: 'blocked' };
    if (person.asked?.has(other.id)) return { known, tie: 'asked' };
    return { known, tie: other.asked?.has(person.id) && !person.ignored?.has(other.id) ? 'asks' : 'none' };
  }
  const setTies = (person, { friends, blocked }) => {
    person.friends = new Set(friends.map(one => one.id));
    person.blocks = new Set(blocked.map(one => one.id));
  };
  // Whose page this is, from the token of their account. Null without one, or when the database does not answer.
  async function whose(token) {
    try {
      const who = await db.accountFor(token);
      return who && { who, ties: await db.friends(who) };
    } catch { return null; }
  }
  function know(person, { who, ties }) {
    person.who = who;
    setTies(person, ties);
  }
  // Their list changed, here or at home.
  async function friendsChanged(accounts) {
    for (const account of accounts) {
      const theirs = [...cafes.values()].flatMap(cafe => [...new Set([...cafe.people.values(), ...cafe.passes.values()])].filter(person => person.who === account));
      if (!theirs.length) continue;
      const ties = await db.friends(account);
      for (const person of theirs) setTies(person, ties);
    }
    // This is only called for two who are no longer friends or have just become it.
    for (const cafe of cafes.values()) dropInvites(cafe, ({ by, account }) => accounts.includes(by) && accounts.includes(account));
    for (const cafe of cafes.values()) if ([...cafe.people.values()].some(person => accounts.includes(person.who))) broadcast(cafe);
  }
  // Which of their own friends someone of the home has invited, and which are here.
  const palsOf = (cafe, { account, friends }) => ({
    invited: cafe.invites.filter(invite => invite.by === account).map(invite => invite.account),
    here: [...cafe.people.values()].map(one => one.who).filter(who => friends?.has(who)),
  });
  function dropInvites(cafe, which) {
    const gone = cafe.invites.filter(which);
    cafe.invites = cafe.invites.filter(invite => !gone.includes(invite));
    for (const { account } of gone) invited(account);
  }
  const hostIn = cafe => [...cafe.people.values()].some(person => person.account && person.ws);
  const freeSeat = (cafe, seats) => seats.find(seat => ![...cafe.people.values()].some(person => person.seat === seat));
  function turnAway(cafe, reason, words) {
    for (const { ws } of cafe.waiting.values()) ws.close(reason, words);
    cafe.waiting.clear();
  }
  function changed(cafe) {
    if (!hostIn(cafe)) turnAway(cafe, NOBODY, 'Nobody to open'); // friends can stay, but nobody new gets in
    if (cafe.people.size) broadcast(cafe);
    else { cafes.delete(cafe.home); codes.delete(cafe.code); }
    for (const { account } of cafe.invites) invited(account);
    moved(cafe.home);
  }
  function remove(cafe, person) {
    if (cafe.people.get(person.id) !== person) return;
    cafe.people.delete(person.id);
    if (person.account) dropInvites(cafe, ({ by }) => by === person.account);
    changed(cafe);
  }

  // Each page: the errors it may have, and no more messages than a person could cause.
  function listen(ws, hear) {
    let count = 0, since = 0;
    ws.alive = true;
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', bytes => {
      const now = Date.now();
      if (now - since > 10_000) { since = now; count = 0; }
      if (++count > MOST_MESSAGES) return ws.terminate();
      if (bytes.length > 1024) return ws.close(1009); // only cameras at home need more
      let message;
      try { message = JSON.parse(bytes); } catch { return; }
      if (message && typeof message === 'object') hear(message);
    });
  }
  const refuse = (ws, reason, words) => { ws.on('error', () => {}); ws.close(reason, words); };

  // ---- inside
  function sit(cafe, person, ws, phone) {
    const previous = person.ws;
    Object.assign(person, { ws, phone, away: false });
    cafe.people.set(person.id, person);
    previous?.close(OTHER_TAB, 'Opened in another tab');
    ws.on('close', () => {
      if (person.ws !== ws) return;
      person.ws = null;
      person.seen = Date.now();
      if (person.account && atHome(cafe.home, person.account)) return remove(cafe, person); // gone back without saying so
      // Phones may freeze before they can say that they are away, as at home.
      if (person.phone && person.end > person.seen) person.away = true;
      changed(cafe);
    });
  }
  function hear(cafe, person, ws, message) {
    if (person.ws !== ws) return;
    if (message.leave === true) {
      person.ws = null;
      if (person.pass) cafe.passes.delete(person.pass);
      ws.close(1000, 'Bye');
      return remove(cafe, person);
    }
    if ('react' in message) return react(cafe, person, message);
    if ('befriend' in message || 'ignore' in message || 'unfriend' in message || 'block' in message) return void befriend(cafe, person, message);
    if (person.account && 'invite' in message) {
      const account = message.invite;
      if (!person.friends.has(account) || cafe.invites.some(invite => invite.by === person.account && invite.account === account)) return;
      if ([...cafe.people.values()].some(one => one.who === account)) return;
      cafe.invites.push({ key: randomBytes(16).toString('hex'), by: person.account, name: person.name ?? '', account });
      invited(account);
      return broadcast(cafe);
    }
    if (person.account && ('admit' in message || 'refuse' in message || 'remove' in message || 'recode' in message)) return decide(cafe, message);
    const turn = cleanTurn(message, Date.now()), away = message.away ?? false;
    if (!turn || typeof away !== 'boolean') return;
    Object.assign(person, turn, { away, status: cleanCafeStatus(message.status) });
    if (person.account) Object.assign(person, { name: cleanName(message.name), look: cleanLook(person.saved ?? message.look) });
    broadcast(cafe);
  }
  // Everyone sees a wave. A heart is only for the two from one home, and nobody else hears of it.
  function react(cafe, person, { react: kind, to }) {
    const other = cafe.people.get(to), now = Date.now();
    if (!other || other === person || !['wave', 'heart'].includes(kind) || now - (person.reacted ?? 0) < 2000) return;
    if (kind === 'heart' && !(person.account && other.account)) return;
    person.reacted = now;
    for (const one of cafe.people.values()) if (one.ws && (kind === 'wave' || one.account)) send(one.ws, { type: 'react', kind, from: person.id, to });
  }
  // One thing at a time from each person, because each waits for the database.
  async function befriend(cafe, person, message) {
    const other = cafe.people.get(message.befriend ?? message.ignore ?? message.unfriend ?? message.block);
    if (!other || other === person || person.account && other.account || person.busy) return;
    if ('ignore' in message) {
      (person.ignored ??= new Set()).add(other.id);
      return broadcast(cafe);
    }
    person.busy = true;
    try {
      if ('befriend' in message) await ask(cafe, person, other, message.token);
      else if (person.who && other.who && person.who !== other.who) {
        const { who } = other;
        await db['block' in message ? 'block' : 'unfriend'](person.who, who);
        await friendsChanged([person.who, who]);
        if ('block' in message && person.account && cafe.people.get(other.id) === other) decide(cafe, { remove: other.id });
      }
    } catch { if (person.ws) send(person.ws, { type: 'friend', problem: 'error' }); } finally { person.busy = false; }
  }
  // The second of the two to ask makes them friends.
  async function ask(cafe, person, other, token) {
    if (!person.account && token) {
      const found = await whose(token);
      if (found) know(person, found);
    }
    if (!person.who) throw new Error('no account');
    if (cafe.people.get(person.id) !== person || cafe.people.get(other.id) !== other || person.who === other.who) return;
    if (other.who && (person.friends.has(other.who) || person.blocks.has(other.who))) return broadcast(cafe);
    (person.asked ??= new Set()).add(other.id);
    if (!other.who || !other.asked?.has(person.id)) return broadcast(cafe);
    const result = await db.befriend(person.who, other.who);
    if (result === 'full') {
      person.asked.delete(other.id);
      if (person.ws) send(person.ws, { type: 'friend', problem: 'full' });
      return broadcast(cafe);
    }
    if (result !== 'ok') return broadcast(cafe);
    person.asked.delete(other.id);
    other.asked.delete(person.id);
    await friendsChanged([person.who, other.who]);
    for (const [one, two] of [[person, other], [other, person]]) if (one.ws) send(one.ws, { type: 'friend', name: two.name });
  }
  function letIn(cafe, guest, seat, look, saved = null) {
    const pass = randomBytes(16).toString('hex');
    guest.person = { id: guest.id, seat, name: guest.name, look, saved, pass, who: guest.who, friends: guest.friends, blocks: guest.blocks, end: 0, up: 0, rest: 0 };
    cafe.passes.set(pass, guest.person);
    send(guest.ws, { type: 'in', pass });
    sit(cafe, guest.person, guest.ws, guest.phone);
    dropInvites(cafe, ({ account }) => account === guest.who);
    changed(cafe);
  }
  // What only the two from the home can do: open the door or not, ask someone to leave, change the code.
  function decide(cafe, message) {
    const guest = cafe.waiting.get(message.admit ?? message.refuse);
    if ('admit' in message) {
      const seat = freeSeat(cafe, guestSeats);
      if (!guest || seat === undefined) return;
      cafe.waiting.delete(guest.id);
      return letIn(cafe, guest, seat, guestLooks[guest.pick]);
    }
    if ('refuse' in message) {
      if (!guest) return;
      cafe.waiting.delete(guest.id);
      guest.ws.close(REFUSED, 'Not now');
      return broadcast(cafe);
    }
    if ('remove' in message) {
      const person = cafe.people.get(message.remove);
      if (!person || person.account) return;
      const { ws } = person;
      person.ws = null;
      cafe.passes.delete(person.pass);
      cafe.people.delete(person.id);
      ws?.close(LEAVE, 'Asked to leave');
    }
    // A new code, also after someone was asked to leave: the old one no longer opens anything.
    turnAway(cafe, NO_SUCH, 'The code changed');
    newCode(cafe);
    changed(cafe);
  }

  return {
    // Someone of the home comes in. saved is what their account wears, or null: then the page says it.
    join(ws, { home, account, phone, saved, ties }) {
      let cafe = cafes.get(home);
      if (!cafe) {
        if (cafes.size >= most) return refuse(ws, BUSY, 'Server busy');
        cafe = { home, code: '', people: new Map(), waiting: new Map(), passes: new Map(), invites: [] };
        cafes.set(home, cafe);
        newCode(cafe);
      }
      const person = [...cafe.people.values()].find(other => other.account === account)
        ?? { id: randomBytes(4).toString('hex'), account, seat: freeSeat(cafe, homeSeats), end: 0, up: 0, rest: 0 };
      person.saved = saved;
      know(person, { who: account, ties });
      if (saved) person.look = cleanLook(saved);
      listen(ws, message => hear(cafe, person, ws, message));
      sit(cafe, person, ws, phone);
      changed(cafe);
    },
    // A friend with the code (six digits), a pass or an invitation. False when neither opens anything: the caller counts those.
    knock(ws, key, phone) {
      const known = key.length > 6 && [...cafes.values()].find(cafe => cafe.passes.has(key));
      if (known) {
        const person = known.passes.get(key);
        if (!known.people.has(person.id)) { // their seat did not wait this long
          const seat = freeSeat(known, guestSeats);
          if (seat === undefined) { refuse(ws, FULL, 'Full'); return true; }
          person.seat = seat;
        }
        listen(ws, message => hear(known, person, ws, message));
        send(ws, { type: 'in', pass: key });
        sit(known, person, ws, phone);
        changed(known);
        return true;
      }
      const cafe = codes.get(key) ?? [...cafes.values()].find(one => one.invites.some(invite => invite.key === key));
      if (!cafe) { refuse(ws, NO_SUCH, 'No such café'); return false; }
      const guest = { id: randomBytes(4).toString('hex'), ws, phone, since: Date.now(), person: null };
      listen(ws, async message => {
        if (guest.person) return hear(cafe, guest.person, ws, message);
        if (cafe.waiting.has(guest.id) || !message.knock || guest.asking) return;
        guest.asking = true;
        const found = message.knock.token && await whose(message.knock.token);
        const blocked = found && await db.blockedAt(cafe.home, found.who).catch(() => false);
        const saved = found && key.length > 6 ? await db.lookOf(found.who).then(cleanSaved, () => null) : null;
        guest.asking = false;
        if (ws.readyState !== ws.OPEN) return;
        // The same questions again: some time may have passed since the page was opened.
        // An invitation is only for the one it was made for.
        const asked = Boolean(found) && cafes.get(cafe.home) === cafe && cafe.invites.some(invite => invite.key === key && invite.account === found.who);
        if (codes.get(key) !== cafe && !asked) return ws.close(NO_SUCH, 'No such café');
        if (!hostIn(cafe)) return ws.close(NOBODY, 'Nobody to open');
        if (freeSeat(cafe, guestSeats) === undefined || !asked && cafe.waiting.size >= MOST_WAITING) return ws.close(FULL, 'Full');
        if (blocked) return ws.close(REFUSED, 'Not now');
        if (found) know(guest, found);
        const name = cleanName(message.knock.name).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
        if (!name) return ws.close(REFUSED, 'No name');
        Object.assign(guest, { name, pick: Number.isInteger(message.knock.look) && guestLooks[message.knock.look] ? message.knock.look : 0 });
        if (asked) return letIn(cafe, guest, freeSeat(cafe, guestSeats), cleanLook(saved) ?? guestLooks[guest.pick], saved);
        cafe.waiting.set(guest.id, guest);
        send(ws, { type: 'waiting', version });
        broadcast(cafe);
      });
      ws.on('close', () => { if (cafe.waiting.delete(guest.id)) broadcast(cafe); });
      setTimeout(() => { if (!guest.person && !cafe.waiting.has(guest.id)) ws.terminate(); }, 10_000).unref(); // said nothing
      return true;
    },
    friendsChanged,
    // Where someone is awaited now: whose name, and the key to go in with. Nothing while nobody could let them in.
    invitesFor: account => [...cafes.values()].flatMap(cafe => (hostIn(cafe) && freeSeat(cafe, guestSeats) !== undefined ? cafe.invites : [])
      .filter(invite => invite.account === account).map(({ key, name }) => ({ key, name }))),
    // Whether a pass belongs to a friend who was let in and has no account yet.
    isNewHere: pass => [...cafes.values()].some(cafe => cafe.passes.has(pass) && !cafe.passes.get(pass).who),
    isOwn: (home, code) => cafes.get(home)?.code === code,
    // What the page at home shows of the café: how many are in it, and whether the other one is. Null while it is closed.
    seenBy(home, account) {
      const people = [...cafes.get(home)?.people.values() ?? []];
      return people.length ? { count: people.length, friend: people.some(person => person.account && person.account !== account) } : null;
    },
    // They opened the home: a seat still waiting for them is free again.
    wentHome(home, account) {
      const cafe = cafes.get(home), person = [...cafe?.people.values() ?? []].find(other => other.account === account);
      if (person && !person.ws) remove(cafe, person);
    },
    // The look chosen last, on any device, is the one that everybody sees.
    wears(account, saved) {
      for (const cafe of cafes.values()) for (const person of cafe.people.values()) if (person.account === account || person.saved && person.who === account) {
        Object.assign(person, { saved, look: cleanLook(saved) });
        broadcast(cafe);
      }
    },
    close(home, reason, words) {
      const cafe = cafes.get(home);
      if (!cafe) return;
      cafes.delete(home);
      codes.delete(cafe.code);
      cafe.passes.clear();
      dropInvites(cafe, () => true);
      turnAway(cafe, NO_SUCH, 'Closed');
      const people = [...cafe.people.values()];
      cafe.people.clear();
      for (const person of people) { const { ws } = person; person.ws = null; ws?.close(person.account ? reason : NO_SUCH, words); }
    },
    // Called now and then: seats of people who did not come back, and friends nobody let in.
    sweep() {
      const now = Date.now();
      for (const cafe of [...cafes.values()]) {
        for (const guest of [...cafe.waiting.values()]) if (now - guest.since > WAIT) guest.ws.close(NOBODY, 'Nobody to open');
        for (const person of [...cafe.people.values()]) if (!person.ws && now - person.seen > KEEP && !(person.away && person.end > now)) remove(cafe, person);
      }
    },
  };
}
