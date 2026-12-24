// Optional account storage. Without DATABASE_URL the app runs exactly as
// before and every account endpoint reports that accounts are off.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';

const url = process.env.DATABASE_URL;
export const enabled = Boolean(url);

const pool = enabled
  // SSL follows the connection string (Neon's includes sslmode=require).
  ? new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 })
  : null;
pool?.on('error', () => {});

// The public code of a personal link: a hash of the person's private id. The
// same sum is written in SQL in setup(), for accounts made before account_links.
export const publicCode = self => createHash('sha256').update('nearo-link:' + self).digest('hex').slice(0, 16);

const hash = value => createHash('sha256').update(value).digest('hex');
const pairLife = 10 * 60_000;

let ready = null;
export function setup() {
  if (!enabled) return Promise.resolve();
  ready ??= pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id uuid PRIMARY KEY,
      name text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS devices (
      token_hash text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS account_rooms (
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      code text NOT NULL,
      name text NOT NULL,
      last bigint NOT NULL DEFAULT 0,
      person_id text NOT NULL,
      PRIMARY KEY (account_id, code)
    );
    CREATE TABLE IF NOT EXISTS pair_codes (
      code_hash text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
    -- Columns added later; after every CREATE so a new database works too.
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS self_id text;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS look jsonb;
    ALTER TABLE account_rooms ADD COLUMN IF NOT EXISTS auto boolean;
    -- Set when the last device of an account moved to another one. The row stays, so nothing is lost.
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS merged_into uuid;
    -- Every personal link that means this account, also those its devices had before they joined.
    CREATE TABLE IF NOT EXISTS account_links (
      code text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO account_links (code, account_id)
      SELECT left(encode(sha256(convert_to('nearo-link:' || self_id, 'UTF8')), 'hex'), 16), id
      FROM accounts WHERE self_id IS NOT NULL AND merged_into IS NULL ORDER BY created_at
      ON CONFLICT DO NOTHING;
  `).catch(error => {
    ready = null;
    throw error;
  });
  return ready;
}

async function query(text, values) {
  await setup();
  return pool.query(text, values);
}

function newToken() {
  return randomBytes(32).toString('base64url');
}

async function addDevice(accountId) {
  const token = newToken();
  await query('INSERT INTO devices (token_hash, account_id) VALUES ($1, $2)', [hash(token), accountId]);
  return token;
}

// Rooms already known to this account keep their name and identity; new ones are added.
// Names that clash with another room get a " (2)" style suffix.
async function mergeRooms(accountId, rooms) {
  const { rows } = await query('SELECT code, name FROM account_rooms WHERE account_id = $1', [accountId]);
  const codes = new Set(rows.map(row => row.code));
  const names = new Set(rows.map(row => row.name));
  for (const room of rooms) {
    let name = room.name;
    if (!codes.has(room.code)) {
      for (let n = 2; names.has(name); n++) name = room.name + ' (' + n + ')';
      names.add(name);
      codes.add(room.code);
    }
    await query(`
      INSERT INTO account_rooms (account_id, code, name, last, person_id, auto)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (account_id, code) DO UPDATE SET last = GREATEST(account_rooms.last, EXCLUDED.last)
    `, [accountId, room.code, name, room.last, room.id, room.auto]);
  }
}

// A link stays with the account that has it, unless no device can open that account any more.
async function addLink(accountId, self) {
  if (!self) return;
  await query(`
    INSERT INTO account_links (code, account_id) VALUES ($1, $2)
    ON CONFLICT (code) DO UPDATE SET account_id = EXCLUDED.account_id
      WHERE NOT EXISTS (SELECT 1 FROM devices WHERE devices.account_id = account_links.account_id)
  `, [publicCode(self), accountId]);
}

// Everyone a personal link can mean: the account and all its links, main one first.
// Without an account it is just the link itself.
async function linksOf(accountId, code) {
  const { rows } = await query(`
    SELECT l.code, l.account_id, a.self_id FROM account_links l JOIN accounts a ON a.id = l.account_id
    WHERE l.account_id = COALESCE($1, (SELECT account_id FROM account_links WHERE code = $2))
    ORDER BY l.created_at, l.code
  `, [accountId, code]);
  const main = rows[0]?.self_id ? publicCode(rows[0].self_id) : code;
  return { account: accountId ?? rows[0]?.account_id ?? null, codes: [...new Set([main, ...rows.map(row => row.code), code])] };
}

// The room for two people. Each may have had several links, and every two links
// make another room, so both sides must land in the same one: the room either of
// them used last, or the one their main links make. pairRoom does the sum.
// Returns null when both links are the same person's.
export async function sharedRoom(accountId, mine, friend, pairRoom) {
  const [me, them] = await Promise.all([linksOf(accountId, mine), linksOf(null, friend)]);
  if (me.codes.includes(friend) || (me.account && me.account === them.account)) return null;
  const choices = me.codes.flatMap(a => them.codes.map(b => pairRoom(a, b)));
  if (choices.length > 1) {
    const { rows } = await query(`
      SELECT code FROM account_rooms WHERE code = ANY($1) AND account_id = ANY($2::uuid[])
      GROUP BY code ORDER BY max(last) DESC, code LIMIT 1
    `, [choices, [me.account, them.account].filter(Boolean)]);
    if (rows[0]) return rows[0].code;
  }
  return choices[0];
}

// self is the creating device's private person id; every linked device takes it,
// so they all share one personal link.
export async function createAccount(name, rooms, self, look) {
  const id = randomUUID();
  await query('INSERT INTO accounts (id, name, self_id, look) VALUES ($1, $2, $3, $4)',
    [id, name, self, look ? JSON.stringify(look) : null]);
  await mergeRooms(id, rooms);
  const token = await addDevice(id);
  await addLink(id, self);
  return token;
}

export async function accountFor(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const { rows } = await query(
    'UPDATE devices SET last_seen = now() WHERE token_hash = $1 RETURNING account_id',
    [hash(token)],
  );
  return rows[0]?.account_id ?? null;
}

export async function profile(accountId) {
  const [account, rooms] = await Promise.all([
    query('SELECT name, self_id, look FROM accounts WHERE id = $1', [accountId]),
    query('SELECT code, name, last, person_id, auto FROM account_rooms WHERE account_id = $1 ORDER BY last DESC', [accountId]),
  ]);
  return {
    name: account.rows[0]?.name ?? '',
    self: account.rows[0]?.self_id ?? null,
    look: account.rows[0]?.look ?? null,
    rooms: rooms.rows.map(row => ({ code: row.code, name: row.name, last: Number(row.last), id: row.person_id, auto: row.auto })),
  };
}

// look is already checked by the server, see cleanSaved in public/looks.js.
export async function setLook(accountId, look) {
  await query('UPDATE accounts SET look = $2 WHERE id = $1', [accountId, JSON.stringify(look)]);
}

export async function setName(accountId, name) {
  await query('UPDATE accounts SET name = $2 WHERE id = $1', [accountId, name]);
}

// Accounts made before personal links have no person id yet; the first device to ask sets it.
export async function setSelfIfMissing(accountId, self) {
  await query('UPDATE accounts SET self_id = $2 WHERE id = $1 AND self_id IS NULL', [accountId, self]);
  await addLink(accountId, self);
}

export async function saveRoom(accountId, room) {
  await query(`
    INSERT INTO account_rooms (account_id, code, name, last, person_id, auto)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (account_id, code) DO UPDATE
      SET name = EXCLUDED.name, last = GREATEST(account_rooms.last, EXCLUDED.last), auto = EXCLUDED.auto
  `, [accountId, room.code, room.name, room.last, room.id, room.auto]);
}

export async function removeRoom(accountId, code) {
  await query('DELETE FROM account_rooms WHERE account_id = $1 AND code = $2', [accountId, code]);
}

// Eight digits, shown as 1234 5678. Stored hashed, single use, ten minutes.
export async function createPairCode(accountId) {
  const code = String(randomInt(0, 100_000_000)).padStart(8, '0');
  await query('DELETE FROM pair_codes WHERE expires_at < now() OR account_id = $1', [accountId]);
  await query(
    'INSERT INTO pair_codes (code_hash, account_id, expires_at) VALUES ($1, $2, $3)',
    [hash(code), accountId, new Date(Date.now() + pairLife)],
  );
  return { code, expires: Date.now() + pairLife };
}

// Moves a device to the account that made the code. token is the device's own
// when it already had an account; that account's rooms come along, and when no
// other device uses it, so do its personal links. Nothing is deleted.
export async function claimPairCode(code, { rooms, self, token }) {
  const { rows } = await query(
    'DELETE FROM pair_codes WHERE code_hash = $1 AND expires_at > now() RETURNING account_id',
    [hash(code)],
  );
  const accountId = rows[0]?.account_id;
  if (!accountId) return null;
  const before = await accountFor(token);
  if (before === accountId) return token;
  await mergeRooms(accountId, rooms);
  if (!before) {
    const fresh = await addDevice(accountId);
    await addLink(accountId, self);
    return fresh;
  }
  await mergeRooms(accountId, (await profile(before)).rooms);
  await query('UPDATE devices SET account_id = $2 WHERE token_hash = $1', [hash(token), accountId]);
  const left = await query('SELECT 1 FROM devices WHERE account_id = $1 LIMIT 1', [before]);
  if (!left.rows.length) {
    await query('UPDATE account_links SET account_id = $2 WHERE account_id = $1', [before, accountId]);
    await query('UPDATE accounts SET merged_into = $2 WHERE id = $1', [before, accountId]);
  }
  return token;
}
