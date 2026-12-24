// The cafés: one for each home, opened by whoever of the two goes in first and gone when
// the last person has left. Everything is in memory only, so a restart closes them all.
import { randomBytes } from 'node:crypto';
import { cleanLook } from './public/looks.js';
import { cleanCafeStatus } from './public/status.js';
import { cleanTurn } from './public/turns.js';

const homeSeats = [0, 1]; // the two at the window, for the people of the home; 2 and 3 are for friends
const KEEP = 60_000; // how long a seat waits for someone whose connection broke

// send(ws, data) sends to one page. moved(home) is told when somebody came, left or came back.
// atHome(home, account) says whether someone has the home open.
export function createCafes({ version, most, cleanName, send, moved, atHome }) {
  const cafes = new Map(); // home -> Map of person id -> person

  function broadcast(home) {
    const cafe = cafes.get(home);
    if (!cafe) return;
    const now = Date.now(), people = [...cafe.values()].map(({ id, seat, name = '', look = null, status = 'here', away, ws, end, up, rest, from }) =>
      ({ id, seat, name, look, status, away, online: Boolean(ws), end, up, rest, from }));
    for (const person of cafe.values()) if (person.ws) send(person.ws, { type: 'cafe', version, now, me: person.id, people });
  }
  function remove(home, person) {
    const cafe = cafes.get(home);
    if (cafe?.get(person.id) !== person) return;
    cafe.delete(person.id);
    if (!cafe.size) cafes.delete(home);
    else broadcast(home);
    moved(home);
  }

  // Someone of the home comes in. saved is what their account wears, or null: then the page says it.
  function join(ws, { home, account, phone, saved }) {
    ws.on('error', () => ws.terminate());
    if (!cafes.has(home)) {
      if (cafes.size >= most) return ws.close(4005, 'Server busy');
      cafes.set(home, new Map());
    }
    const cafe = cafes.get(home), people = [...cafe.values()];
    const person = people.find(other => other.account === account)
      ?? { id: randomBytes(4).toString('hex'), account, seat: homeSeats.find(seat => !people.some(other => other.seat === seat)), end: 0, up: 0, rest: 0 };
    const previous = person.ws;
    Object.assign(person, { ws, phone, saved, away: false });
    if (saved) person.look = cleanLook(saved);
    cafe.set(person.id, person);
    previous?.close(4004, 'Opened in another tab');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', bytes => {
      if (person.ws !== ws) return;
      let message;
      try { message = JSON.parse(bytes); } catch { return; }
      if (!message || typeof message !== 'object') return;
      if (message.leave === true) {
        person.ws = null;
        ws.close(1000, 'Bye');
        return remove(home, person);
      }
      if ('react' in message) return react(cafe, person, message);
      const turn = cleanTurn(message, Date.now());
      if (!turn || typeof (message.away ?? false) !== 'boolean') return;
      Object.assign(person, turn, { away: message.away ?? false, name: cleanName(message.name), look: cleanLook(person.saved ?? message.look), status: cleanCafeStatus(message.status) });
      broadcast(home);
    });
    ws.on('close', () => {
      if (person.ws !== ws) return;
      person.ws = null;
      person.seen = Date.now();
      if (atHome(home, account)) return remove(home, person); // gone back without saying so
      // Phones may freeze before they can say that they are away, as at home.
      if (person.phone && person.end > person.seen) person.away = true;
      broadcast(home);
    });
    broadcast(home);
    moved(home);
  }

  // Everyone sees a wave. A heart is only for the two from one home, and nobody else hears of it.
  function react(cafe, person, { react: kind, to }) {
    const other = cafe.get(to), now = Date.now();
    if (!other || other === person || !['wave', 'heart'].includes(kind) || now - (person.reacted ?? 0) < 2000) return;
    if (kind === 'heart' && !(person.account && other.account)) return;
    person.reacted = now;
    for (const one of cafe.values()) if (one.ws && (kind === 'wave' || one.account)) send(one.ws, { type: 'react', kind, from: person.id, to });
  }

  return {
    join,
    // What the page at home shows of the café: how many are in it, and whether the other one is. Null while it is closed.
    seenBy(home, account) {
      const people = [...cafes.get(home)?.values() ?? []];
      return people.length ? { count: people.length, friend: people.some(person => person.account && person.account !== account) } : null;
    },
    // They opened the home: a seat still waiting for them is free again.
    wentHome(home, account) {
      const person = [...cafes.get(home)?.values() ?? []].find(other => other.account === account);
      if (person && !person.ws) remove(home, person);
    },
    // The look chosen last, on any device, is the one that everybody sees.
    wears(account, saved) {
      for (const [home, cafe] of cafes) for (const person of cafe.values()) if (person.account === account) {
        Object.assign(person, { saved, look: cleanLook(saved) });
        broadcast(home);
      }
    },
    close(home, reason, words) {
      const people = [...cafes.get(home)?.values() ?? []];
      cafes.delete(home);
      for (const { ws } of people) ws?.close(reason, words);
    },
    // Called now and then: seats of people who did not come back.
    sweep() {
      const now = Date.now();
      for (const [home, cafe] of cafes) for (const person of [...cafe.values()]) {
        if (!person.ws && now - person.seen > KEEP && !(person.away && person.end > now)) remove(home, person);
      }
    },
  };
}
