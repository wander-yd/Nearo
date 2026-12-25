// The cafés: one for each home, opened by whoever of the two goes in first and gone when
// the last person has left. Everything is in memory only, so a restart closes them all.
//
// Friends need no account. They come with the code of the café and knock: they wait outside, and
// see nothing of the café, until one of the two lets them in. A friend who was let in holds a pass
// for coming back after a broken connection, until the café closes or they are asked to leave.
import { randomBytes, randomInt } from 'node:crypto';
import { cleanLook, guestLooks } from './public/looks.js';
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
// atHome(home, account) says whether someone has the home open.
export function createCafes({ version, most, cleanName, send, moved, atHome }) {
  const cafes = new Map(); // home -> { home, code, people, waiting, passes }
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
    for (const { ws, id, account } of cafe.people.values()) {
      if (ws) send(ws, { type: 'cafe', version, now, me: id, people, ...(account && { code: cafe.code, waiting }) });
    }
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
    moved(cafe.home);
  }
  function remove(cafe, person) {
    if (cafe.people.get(person.id) !== person) return;
    cafe.people.delete(person.id);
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
  // What only the two from the home can do: open the door or not, ask someone to leave, change the code.
  function decide(cafe, message) {
    const guest = cafe.waiting.get(message.admit ?? message.refuse);
    if ('admit' in message) {
      const seat = freeSeat(cafe, guestSeats);
      if (!guest || seat === undefined) return;
      cafe.waiting.delete(guest.id);
      const pass = randomBytes(16).toString('hex');
      guest.person = { id: guest.id, seat, name: guest.name, look: guestLooks[guest.pick], pass, end: 0, up: 0, rest: 0 };
      cafe.passes.set(pass, guest.person);
      send(guest.ws, { type: 'in', pass });
      sit(cafe, guest.person, guest.ws, guest.phone);
      return changed(cafe);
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
    join(ws, { home, account, phone, saved }) {
      let cafe = cafes.get(home);
      if (!cafe) {
        if (cafes.size >= most) return refuse(ws, BUSY, 'Server busy');
        cafe = { home, code: '', people: new Map(), waiting: new Map(), passes: new Map() };
        cafes.set(home, cafe);
        newCode(cafe);
      }
      const person = [...cafe.people.values()].find(other => other.account === account)
        ?? { id: randomBytes(4).toString('hex'), account, seat: freeSeat(cafe, homeSeats), end: 0, up: 0, rest: 0 };
      person.saved = saved;
      if (saved) person.look = cleanLook(saved);
      listen(ws, message => hear(cafe, person, ws, message));
      sit(cafe, person, ws, phone);
      changed(cafe);
    },
    // A friend with the code (six digits) or a pass. False when neither opens anything: the caller counts those.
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
      const cafe = codes.get(key);
      if (!cafe) { refuse(ws, NO_SUCH, 'No such café'); return false; }
      const guest = { id: randomBytes(4).toString('hex'), ws, phone, since: Date.now(), person: null };
      listen(ws, message => {
        if (guest.person) return hear(cafe, guest.person, ws, message);
        if (cafe.waiting.has(guest.id) || !message.knock) return;
        // The same questions again: some time may have passed since the page was opened.
        if (codes.get(key) !== cafe) return ws.close(NO_SUCH, 'No such café');
        if (!hostIn(cafe)) return ws.close(NOBODY, 'Nobody to open');
        if (freeSeat(cafe, guestSeats) === undefined || cafe.waiting.size >= MOST_WAITING) return ws.close(FULL, 'Full');
        const name = cleanName(message.knock.name).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
        if (!name) return ws.close(REFUSED, 'No name');
        Object.assign(guest, { name, pick: Number.isInteger(message.knock.look) && guestLooks[message.knock.look] ? message.knock.look : 0 });
        cafe.waiting.set(guest.id, guest);
        send(ws, { type: 'waiting', version });
        broadcast(cafe);
      });
      ws.on('close', () => { if (cafe.waiting.delete(guest.id)) broadcast(cafe); });
      setTimeout(() => { if (!guest.person && !cafe.waiting.has(guest.id)) ws.terminate(); }, 10_000).unref(); // said nothing
      return true;
    },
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
      for (const cafe of cafes.values()) for (const person of cafe.people.values()) if (person.account === account) {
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
