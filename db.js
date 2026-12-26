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
const inviteLife = 24 * 60 * 60_000;

let ready = null;
export function setup() {
  if (!enabled) return Promise.resolve();
  // One server at a time: two that start together would both try to make the same table.
  ready ??= pool.query(`
    SELECT pg_advisory_xact_lock(6327602);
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
    -- Columns added later; after the first tables so a new database works too. Only the missing ones:
    -- even with IF NOT EXISTS, ALTER TABLE locks out every query, and a server already running on this
    -- database can then deadlock with the one that starts.
    -- merged_into: set when the last device of an account moved to another one. The row stays, so nothing is lost.
    -- music: liked and unwanted songs, stations and the last song, see public/taste.js.
    -- home: the room a person has to themselves while not paired.
    DO $$
    DECLARE added text[];
    BEGIN
      FOREACH added SLICE 1 IN ARRAY ARRAY[
        ['accounts', 'self_id', 'text'],
        ['accounts', 'look', 'jsonb'],
        ['accounts', 'music', 'jsonb'],
        ['accounts', 'merged_into', 'uuid'],
        ['accounts', 'home', 'text'],
        ['account_rooms', 'auto', 'boolean'],
        ['photos', 'small', 'bytea'],
        ['photos', 'words', 'bytea'],
        ['photos', 'kept', 'boolean NOT NULL DEFAULT false'],
        ['photos', 'sealed', 'boolean NOT NULL DEFAULT false']
      ] LOOP
        -- A table that is not there yet is made below, with everything.
        IF to_regclass(added[1]) IS NOT NULL AND NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = to_regclass(added[1]) AND attname = added[2] AND NOT attisdropped) THEN
          EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS %I %s', added[1], added[2], added[3]);
        END IF;
      END LOOP;
    END $$;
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
    -- Ways to sign in without another device.
    CREATE TABLE IF NOT EXISTS passkeys (
      id text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      public_key bytea NOT NULL,
      counter bigint NOT NULL DEFAULT 0,
      transports text[] NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS google_logins (
      sub text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      email text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    -- Two people who share a home. Unpairing sets ended_at; the row stays, so the same two get the same home back.
    CREATE TABLE IF NOT EXISTS pairings (
      id uuid PRIMARY KEY,
      a uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      b uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      room text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      ended_at timestamptz
    );
    CREATE TABLE IF NOT EXISTS invites (
      code_hash text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
    -- Someone opened a personal link and would like to pair; its owner has to agree.
    CREATE TABLE IF NOT EXISTS pair_asks (
      from_account uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      to_link text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (from_account, to_link)
    );
    -- Photos two paired people show each other for a day, or longer when kept. Only read while that pairing lasts.
    -- sealed: locked by the page that sent it; the few without are from before 2026-12-25 and gone after a day.
    CREATE TABLE IF NOT EXISTS photos (
      id uuid PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      pairing_id uuid NOT NULL REFERENCES pairings(id) ON DELETE CASCADE,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      seen_at timestamptz,
      heart boolean NOT NULL DEFAULT false,
      wave boolean NOT NULL DEFAULT false,
      small bytea,
      words bytea,
      kept boolean NOT NULL DEFAULT false,
      sealed boolean NOT NULL DEFAULT false
    );
    -- The public keys of the devices that may open photos, and each photo's own key locked for each of them.
    CREATE TABLE IF NOT EXISTS photo_devices (
      id text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      key text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS photo_keys (
      photo_id uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
      device_id text NOT NULL REFERENCES photo_devices(id) ON DELETE CASCADE,
      wrapped text NOT NULL,
      PRIMARY KEY (photo_id, device_id)
    );
    -- How a home is furnished (public/decor.js). A home without a row looks as usual.
    CREATE TABLE IF NOT EXISTS home_decor (
      room text PRIMARY KEY,
      decor jsonb NOT NULL
    );
    -- Books from someone's own reading app. Its key can send books and nothing else, and is stored hashed.
    CREATE TABLE IF NOT EXISTS books (
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      id text NOT NULL,
      title text NOT NULL,
      author text NOT NULL DEFAULT '',
      percent real NOT NULL,
      finished boolean NOT NULL,
      last_read timestamptz NOT NULL,
      PRIMARY KEY (account_id, id)
    );
    CREATE TABLE IF NOT EXISTS reading_keys (
      id uuid PRIMARY KEY,
      key_hash text NOT NULL UNIQUE,
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    -- Friends for the café, once for each two (a < b), and who does not want to meet whom. Nothing to do with pairings.
    CREATE TABLE IF NOT EXISTS friends (
      a uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      b uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (a, b),
      CHECK (a < b)
    );
    CREATE TABLE IF NOT EXISTS blocks (
      account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      blocked uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (account_id, blocked)
    );
    -- CREATE INDEX locks out every change to its table, too.
    DO $$ BEGIN
      IF to_regclass('pairings_room') IS NULL THEN CREATE INDEX IF NOT EXISTS pairings_room ON pairings (room); END IF;
      IF to_regclass('accounts_home') IS NULL THEN CREATE INDEX IF NOT EXISTS accounts_home ON accounts (home); END IF;
    END $$;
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

// Runs work(run) as one step. Pairings and friends change one at a time, so nobody ends up in two pairs.
async function pairingStep(work) {
  await setup();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(6327601)');
    const result = await work((text, values) => client.query(text, values));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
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

// A link stays with the account that has it, unless nobody can open that account any more.
async function addLink(accountId, self) {
  if (!self) return;
  await query(`
    INSERT INTO account_links (code, account_id) VALUES ($1, $2)
    ON CONFLICT (code) DO UPDATE SET account_id = EXCLUDED.account_id
      WHERE NOT EXISTS (SELECT 1 FROM devices WHERE devices.account_id = account_links.account_id)
        AND NOT EXISTS (SELECT 1 FROM passkeys WHERE passkeys.account_id = account_links.account_id)
        AND NOT EXISTS (SELECT 1 FROM google_logins WHERE google_logins.account_id = account_links.account_id)
  `, [publicCode(self), accountId]);
}

// Who a personal link belongs to. account is null when its owner has none yet.
export async function linkOwner(code) {
  const { rows } = await query(`
    SELECT a.id, a.name FROM account_links l JOIN accounts a ON a.id = l.account_id WHERE l.code = $1
  `, [code]);
  return { account: rows[0]?.id ?? null, name: rows[0]?.name ?? '' };
}

const activePair = 'SELECT id, a, b, room FROM pairings WHERE ended_at IS NULL AND (a = $1 OR b = $1)';

// Where this person's Nearo opens, who they are paired with and who asks to be.
export async function pairing(accountId) {
  const [own, active, asks] = await Promise.all([
    query('UPDATE accounts SET home = COALESCE(home, $2) WHERE id = $1 RETURNING home', [accountId, randomBytes(12).toString('hex')]),
    query(`
      SELECT p.room, o.id, o.name FROM (${activePair}) p
      JOIN accounts o ON o.id = CASE WHEN p.a = $1 THEN p.b ELSE p.a END
    `, [accountId]),
    query(`
      SELECT a.id, max(a.name) AS name FROM pair_asks k JOIN accounts a ON a.id = k.from_account JOIN account_links l ON l.code = k.to_link
      WHERE l.account_id = $1 AND a.id <> $1 AND k.created_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM pairings p WHERE p.ended_at IS NULL AND (p.a IN (a.id, $1) OR p.b IN (a.id, $1)))
      GROUP BY a.id ORDER BY max(k.created_at) DESC LIMIT 5
    `, [accountId]),
  ]);
  const pair = active.rows[0];
  return {
    home: pair?.room ?? own.rows[0]?.home ?? null,
    pair: pair ? { name: pair.name } : null,
    asks: asks.rows,
  };
}

// The home someone shares, or null while they are not paired.
export async function sharedHome(accountId) {
  return (await query(activePair, [accountId])).rows[0]?.room ?? null;
}

export async function partnerOf(accountId) {
  const { rows } = await query(activePair, [accountId]);
  return rows[0] ? (rows[0].a === accountId ? rows[0].b : rows[0].a) : null;
}

// The accounts that may enter a room, or null when it is an ordinary room that
// anyone with its link can enter. Nobody may enter a home whose pairing ended.
export async function residents(room) {
  const { rows } = await query(`
    SELECT ARRAY[a, b] AS people, ended_at IS NULL AS open FROM pairings WHERE room = $1
    UNION ALL SELECT ARRAY[id], merged_into IS NULL FROM accounts WHERE home = $1
    ORDER BY open DESC LIMIT 1
  `, [room]);
  return rows[0] ? (rows[0].open ? rows[0].people : []) : null;
}

export async function decorOf(room) {
  return (await query('SELECT decor FROM home_decor WHERE room = $1', [room])).rows[0]?.decor ?? null;
}
export async function setDecor(room, decor) {
  await query('INSERT INTO home_decor (room, decor) VALUES ($1, $2) ON CONFLICT (room) DO UPDATE SET decor = EXCLUDED.decor', [room, decor]);
}

// The home of two people: the one they had before, else the room both used most
// recently, else the one their personal links make (pairRoom does the sum).
async function homeFor(run, a, b, pairRoom) {
  const before = await run('SELECT room FROM pairings WHERE (a = $1 AND b = $2) OR (a = $2 AND b = $1) ORDER BY created_at DESC LIMIT 1', [a, b]);
  if (before.rows[0]) return before.rows[0].room;
  const free = code => `NOT EXISTS (SELECT 1 FROM pairings WHERE room = ${code}) AND NOT EXISTS (SELECT 1 FROM accounts WHERE home = ${code})`;
  const both = await run(`
    SELECT code FROM account_rooms WHERE account_id IN ($1, $2) AND ${free('code')}
    GROUP BY code HAVING count(*) = 2 ORDER BY min(last) DESC, code LIMIT 1
  `, [a, b]);
  if (both.rows[0]) return both.rows[0].code;
  const { rows } = await run('SELECT self_id FROM accounts WHERE id IN ($1, $2)', [a, b]);
  if (rows.length === 2 && rows.every(row => row.self_id)) {
    const code = pairRoom(...rows.map(row => publicCode(row.self_id)));
    if ((await run(`SELECT ${free('$1::text')} AS free`, [code])).rows[0].free) return code;
  }
  return randomBytes(12).toString('hex');
}

// Returns { room, people }, or { problem } when it cannot be done.
async function pairUp(run, a, b, pairRoom) {
  if (a === b) return { problem: 'own' };
  const { rows } = await run('SELECT a, b, room FROM pairings WHERE ended_at IS NULL AND (a IN ($1, $2) OR b IN ($1, $2))', [a, b]);
  const together = rows.find(row => [row.a, row.b].includes(a) && [row.a, row.b].includes(b));
  if (rows.length && !together) return { problem: 'taken' };
  const room = together?.room ?? await homeFor(run, a, b, pairRoom);
  if (!together) await run('INSERT INTO pairings (id, a, b, room) VALUES ($1, $2, $3, $4)', [randomUUID(), a, b, room]);
  await run('DELETE FROM invites WHERE account_id IN ($1, $2)', [a, b]);
  await run('DELETE FROM pair_asks WHERE from_account IN ($1, $2)', [a, b]);
  return { room, people: [a, b] };
}

// Eight digits for the other person, stored hashed, single use, one day. An
// earlier one stays good: it may already be in a message.
export async function createInvite(accountId) {
  const code = String(randomInt(0, 100_000_000)).padStart(8, '0');
  const expires = Date.now() + inviteLife;
  await query('DELETE FROM invites WHERE expires_at < now()');
  await query('INSERT INTO invites (code_hash, account_id, expires_at) VALUES ($1, $2, $3)', [hash(code), accountId, new Date(expires)]);
  return { code, expires };
}

// Who made an invite, without using it up.
export async function inviteFrom(code) {
  const { rows } = await query(`
    SELECT a.id, a.name FROM invites i JOIN accounts a ON a.id = i.account_id WHERE i.code_hash = $1 AND i.expires_at > now()
  `, [hash(code)]);
  return rows[0] ?? null;
}

export function acceptInvite(accountId, code, pairRoom) {
  return pairingStep(async run => {
    const { rows } = await run('SELECT account_id FROM invites WHERE code_hash = $1 AND expires_at > now()', [hash(code)]);
    return rows[0] ? pairUp(run, rows[0].account_id, accountId, pairRoom) : { problem: 'gone' };
  });
}

export async function askToPair(accountId, link) {
  await query(`
    INSERT INTO pair_asks (from_account, to_link) VALUES ($1, $2)
    ON CONFLICT (from_account, to_link) DO UPDATE SET created_at = now()
  `, [accountId, link]);
}

const askFrom = 'FROM pair_asks WHERE from_account = $2 AND to_link IN (SELECT code FROM account_links WHERE account_id = $1)';
export function acceptAsk(accountId, from, pairRoom) {
  return pairingStep(async run => {
    const { rows } = await run('SELECT 1 ' + askFrom, [accountId, from]);
    return rows[0] ? pairUp(run, from, accountId, pairRoom) : { problem: 'gone' };
  });
}
export async function refuseAsk(accountId, from) {
  await query('DELETE ' + askFrom, [accountId, from]);
}

// Ends the pairing for both at once. Returns { room, people }, or null when there was none.
export function unpair(accountId) {
  return pairingStep(async run => {
    const { rows } = await run('UPDATE pairings SET ended_at = now() WHERE ended_at IS NULL AND (a = $1 OR b = $1) RETURNING id, a, b, room', [accountId]);
    if (rows[0]) await run('DELETE FROM photos WHERE pairing_id = $1', [rows[0].id]);
    return rows[0] ? { room: rows[0].room, people: [rows[0].a, rows[0].b] } : null;
  });
}

// An account that joins another brings its pairing. The other account's own
// pairing wins, and nobody can be paired with themselves.
function movePairing(from, to) {
  return pairingStep(async run => {
    await run(`
      UPDATE pairings SET ended_at = now() WHERE ended_at IS NULL AND (a = $1 OR b = $1)
        AND (a = $2 OR b = $2 OR EXISTS (SELECT 1 FROM pairings p WHERE p.ended_at IS NULL AND (p.a = $2 OR p.b = $2)))
    `, [from, to]);
    await run('UPDATE pairings SET a = CASE WHEN a = $1 THEN $2::uuid ELSE a END, b = CASE WHEN b = $1 THEN $2::uuid ELSE b END WHERE a = $1 OR b = $1', [from, to]);
    await run('UPDATE photos SET account_id = $2 WHERE account_id = $1', [from, to]);
    await run('UPDATE photo_devices SET account_id = $2 WHERE account_id = $1', [from, to]);
    await run('DELETE FROM photos USING pairings p WHERE p.id = photos.pairing_id AND p.ended_at IS NOT NULL');
    await run('UPDATE invites SET account_id = $2 WHERE account_id = $1', [from, to]);
    await run('INSERT INTO pair_asks (from_account, to_link, created_at) SELECT $2::uuid, to_link, created_at FROM pair_asks WHERE from_account = $1 ON CONFLICT DO NOTHING', [from, to]);
    await run('DELETE FROM pair_asks WHERE from_account = $1', [from]);
  });
}

// ---- Friends: people who met at the café and both agreed. The list is each person's own.
export const maxFriends = 20; // per person
const friendsOf = 'SELECT CASE WHEN a = $1 THEN b ELSE a END AS id FROM friends WHERE a = $1 OR b = $1';

// Everyone someone is friends with and everyone they blocked, with their names.
export async function friends(accountId) {
  const { rows } = await query(`
    SELECT o.id, o.name, false AS blocked FROM (${friendsOf}) f JOIN accounts o ON o.id = f.id
    UNION ALL SELECT o.id, o.name, true FROM blocks k JOIN accounts o ON o.id = k.blocked WHERE k.account_id = $1
    ORDER BY name, id
  `, [accountId]);
  const pick = blocked => rows.filter(row => row.blocked === blocked).map(({ id, name }) => ({ id, name }));
  return { friends: pick(false), blocked: pick(true) };
}

// Call this only when both agreed. Returns 'ok', 'full' when either has no room left, or 'no'.
export function befriend(one, other) {
  return pairingStep(async run => {
    const { rows: [state] } = await run(`
      SELECT (SELECT count(*) FROM accounts WHERE id IN ($1, $2) AND merged_into IS NULL) = 2
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE (account_id, blocked) IN (($1::uuid, $2::uuid), ($2::uuid, $1::uuid))) AS able,
        EXISTS (SELECT 1 FROM friends WHERE a = LEAST($1::uuid, $2::uuid) AND b = GREATEST($1::uuid, $2::uuid)) AS already,
        GREATEST((SELECT count(*) FROM friends WHERE $1 IN (a, b)), (SELECT count(*) FROM friends WHERE $2 IN (a, b)))::int AS most
    `, [one, other]);
    if (!state.able) return 'no';
    if (state.already) return 'ok';
    if (state.most >= maxFriends) return 'full';
    await run('INSERT INTO friends (a, b) VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid))', [one, other]);
    return 'ok';
  });
}

const dropFriend = 'DELETE FROM friends WHERE a = LEAST($1::uuid, $2::uuid) AND b = GREATEST($1::uuid, $2::uuid)';
// Gone from both lists.
export async function unfriend(accountId, other) {
  await query(dropFriend, [accountId, other]);
}

// They can no longer become friends, and the blocked one is refused at the door of the café.
export function block(accountId, other) {
  return pairingStep(async run => {
    await run(dropFriend, [accountId, other]);
    await run('INSERT INTO blocks (account_id, blocked) VALUES ($1, $2) ON CONFLICT DO NOTHING', [accountId, other]);
  });
}
export async function unblock(accountId, other) {
  await query('DELETE FROM blocks WHERE account_id = $1 AND blocked = $2', [accountId, other]);
}

// Whether one of the two who live in this home blocked someone.
export async function blockedAt(room, accountId) {
  const { rows } = await query(`
    SELECT 1 FROM pairings p JOIN blocks k ON k.account_id IN (p.a, p.b) WHERE p.room = $1 AND p.ended_at IS NULL AND k.blocked = $2 LIMIT 1
  `, [room, accountId]);
  return rows.length > 0;
}

// An account that joins another brings its friends and whom it blocked. A block wins over a friend.
function moveFriends(from, to) {
  return pairingStep(async run => {
    await run(`
      INSERT INTO friends (a, b, created_at) SELECT LEAST($2::uuid, f.id), GREATEST($2::uuid, f.id), f.created_at
      FROM (SELECT CASE WHEN a = $1 THEN b ELSE a END AS id, created_at FROM friends WHERE a = $1 OR b = $1) f WHERE f.id <> $2 ON CONFLICT DO NOTHING
    `, [from, to]);
    await run('DELETE FROM friends WHERE a = $1 OR b = $1', [from]);
    await run(`
      INSERT INTO blocks (account_id, blocked, created_at)
      SELECT CASE WHEN account_id = $1 THEN $2::uuid ELSE account_id END, CASE WHEN blocked = $1 THEN $2::uuid ELSE blocked END, created_at
      FROM blocks WHERE (account_id = $1 OR blocked = $1) AND $2 NOT IN (account_id, blocked) ON CONFLICT DO NOTHING
    `, [from, to]);
    await run('DELETE FROM blocks WHERE account_id = $1 OR blocked = $1', [from]);
    await run('DELETE FROM friends f USING blocks k WHERE $1 IN (f.a, f.b) AND ((k.account_id = f.a AND k.blocked = f.b) OR (k.account_id = f.b AND k.blocked = f.a))', [to]);
  });
}

// ---- Photos: seen by the two who are paired, for a day, or for as long as their sender keeps them.
// The pages lock them first (public/lock.js): picture, small picture and words are only bytes here.
const photoLife = "interval '24 hours'";
export const maxPhotos = 20; // per person at a time, besides the kept ones
export const maxKept = 200; // per person; the free database holds 1 GB for everything
const maxPhotoDevices = 20; // per person
const live = `(f.kept OR f.created_at > now() - ${photoLife})`;
// $1 is the asking account. Joins every read to a pairing that still stands.
const sharedPhotos = `photos f JOIN pairings p ON p.id = f.pairing_id AND p.ended_at IS NULL AND (p.a = $1 OR p.b = $1) AND ${live}`;

export async function dropOldPhotos() {
  await query(`DELETE FROM photos f WHERE NOT ${live}`);
}

// A device that can be given the keys of photos. Its id is a hash of its public key.
// True when it is new here, so that the other devices can hand it what it is missing.
export async function addPhotoDevice(accountId, id, key) {
  const { rows } = await query(`
    INSERT INTO photo_devices (id, account_id, key) VALUES ($2, $1, $3)
    ON CONFLICT (id) DO UPDATE SET account_id = $1, last_seen = now()
    RETURNING created_at = last_seen AS new
  `, [accountId, id, key]);
  if (rows[0].new) {
    await query(`DELETE FROM photo_devices WHERE account_id = $1
      AND id NOT IN (SELECT id FROM photo_devices WHERE account_id = $1 ORDER BY last_seen DESC LIMIT $2)`, [accountId, maxPhotoDevices]);
  }
  return rows[0].new;
}

const pairDevices = 'SELECT d.id FROM photo_devices d JOIN pairings p ON p.ended_at IS NULL AND (p.a = $1 OR p.b = $1) AND d.account_id IN (p.a, p.b)';

// keys: { device id: the photo's key, locked for that device }.
// Returns 'ok', 'alone' or 'full'. The page makes the id, so sending the same photo again
// replaces what may have arrived the first time, unless it was already seen.
export function addPhoto(accountId, id, { data, small, words, keys }) {
  return pairingStep(async run => {
    await run(`DELETE FROM photos f WHERE NOT ${live}`);
    const pair = (await run(activePair, [accountId])).rows[0];
    if (!pair) return 'alone';
    await run('DELETE FROM photos WHERE id = $1 AND account_id = $2 AND seen_at IS NULL AND NOT kept', [id, accountId]);
    const { rows: [{ count }] } = await run('SELECT count(*)::int AS count FROM photos WHERE account_id = $1 AND NOT kept', [accountId]);
    if (count >= maxPhotos) return 'full';
    const { rowCount } = await run(`INSERT INTO photos (id, account_id, pairing_id, data, small, words, sealed)
      VALUES ($1, $2, $3, $4, $5, $6, true) ON CONFLICT DO NOTHING`, [id, accountId, pair.id, data, small, words]);
    if (rowCount) {
      await run(`INSERT INTO photo_keys (photo_id, device_id, wrapped)
        SELECT $2, key, value FROM jsonb_each_text($3) WHERE key IN (${pairDevices})`, [accountId, id, JSON.stringify(keys)]);
    }
    return 'ok';
  });
}

// For one device: every photo with the key it was given, and who still needs one.
export async function photos(accountId, device) {
  const { rows } = await query(`
    SELECT f.id, f.account_id = $1 AS mine, f.created_at, f.seen_at IS NOT NULL AS seen, f.heart, f.wave, f.kept, f.sealed, f.words,
      (SELECT k.wrapped FROM photo_keys k WHERE k.photo_id = f.id AND k.device_id = $2) AS key,
      ARRAY(SELECT d.id FROM photo_devices d WHERE d.account_id IN (p.a, p.b)
        AND NOT EXISTS (SELECT 1 FROM photo_keys k WHERE k.photo_id = f.id AND k.device_id = d.id)) AS missing
    FROM ${sharedPhotos} ORDER BY f.created_at DESC
  `, [accountId, device]);
  const { rows: devices } = await query(`SELECT id, key, account_id = $1 AS mine FROM photo_devices WHERE id IN (${pairDevices})`, [accountId]);
  return { photos: rows.map(({ created_at: at, words, ...row }) => ({ ...row, words: words?.toString('base64') ?? '', at: at.getTime() })), devices };
}

// part: data or small.
export async function photo(accountId, id, part) {
  const { rows } = await query(`SELECT f.${part === 'small' ? 'small' : 'data'} AS bytes, f.sealed FROM ${sharedPhotos} WHERE f.id = $2`, [accountId, id]);
  return rows[0]?.bytes ? rows[0] : null;
}

// Keys that one device locked for another: [{ photo, device, key }]. True when any was new.
export async function givePhotoKeys(accountId, keys) {
  const { rowCount } = await query(`
    INSERT INTO photo_keys (photo_id, device_id, wrapped)
    SELECT g.photo, g.device, g.key FROM jsonb_to_recordset($2) AS g(photo uuid, device text, key text)
    WHERE g.device IN (${pairDevices}) AND g.photo IN (SELECT f.id FROM ${sharedPhotos}) ON CONFLICT DO NOTHING
  `, [accountId, JSON.stringify(keys)]);
  return rowCount > 0;
}

// Only the one it was sent to can see or answer it. True when it was there.
export async function answerPhoto(accountId, id, { heart = false, wave = false }) {
  const { rowCount } = await query(`
    UPDATE photos SET seen_at = COALESCE(seen_at, now()), heart = heart OR $3, wave = wave OR $4
    WHERE id = $2 AND account_id <> $1 AND id IN (SELECT f.id FROM ${sharedPhotos})
  `, [accountId, id, heart, wave]);
  return rowCount > 0;
}

// Only its sender keeps a photo. Returns 'ok', 'gone' or 'full'.
export function keepPhoto(accountId, id, kept) {
  return pairingStep(async run => {
    const { rows: [{ count }] } = await run('SELECT count(*)::int AS count FROM photos WHERE account_id = $1 AND kept AND id <> $2', [accountId, id]);
    if (kept && count >= maxKept) return 'full';
    const { rowCount } = await run(`UPDATE photos SET kept = $3 WHERE id = $2 AND account_id = $1 AND sealed AND id IN (SELECT f.id FROM ${sharedPhotos})`, [accountId, id, kept]);
    return rowCount ? 'ok' : 'gone';
  });
}

export async function removePhoto(accountId, id) {
  await query('DELETE FROM photos WHERE id = $2 AND account_id = $1', [accountId, id]);
}

// ---- Books: sent by a reading app with its own key, read by both while they are paired.
const maxBooks = 2000; // per person

// The key is only ever returned here.
export async function createReadingKey(accountId) {
  const key = 'nearo-read-' + newToken();
  await query('INSERT INTO reading_keys (id, key_hash, account_id) VALUES ($1, $2, $3)', [randomUUID(), hash(key), accountId]);
  return key;
}

export async function readingKeys(accountId) {
  const { rows } = await query('SELECT id, created_at FROM reading_keys WHERE account_id = $1 ORDER BY created_at', [accountId]);
  return rows.map(row => ({ id: row.id, added: row.created_at.getTime() }));
}

export async function removeReadingKey(accountId, id) {
  await query('DELETE FROM reading_keys WHERE account_id = $1 AND id = $2', [accountId, id]);
}

export async function readerFor(key) {
  if (typeof key !== 'string' || !key.startsWith('nearo-read-')) return null;
  return (await query('SELECT account_id FROM reading_keys WHERE key_hash = $1', [hash(key)])).rows[0]?.account_id ?? null;
}

// books are checked by the server, see books.js. Older news about a book changes nothing.
// Returns how many were saved, or null when there is no room for the new ones.
export async function saveBooks(accountId, books) {
  const { rows } = await query(`
    WITH sent AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS s(id text, title text, author text, percent real, finished boolean, last_read timestamptz)),
      room AS (SELECT (SELECT count(*) FROM books WHERE account_id = $1 AND id NOT IN (SELECT id FROM sent)) + (SELECT count(*) FROM sent) <= $3 AS enough),
      saved AS (
        INSERT INTO books (account_id, id, title, author, percent, finished, last_read)
        SELECT $1, sent.* FROM sent, room WHERE room.enough
        ON CONFLICT (account_id, id) DO UPDATE SET title = EXCLUDED.title, author = EXCLUDED.author,
          percent = EXCLUDED.percent, finished = EXCLUDED.finished, last_read = EXCLUDED.last_read
          WHERE EXCLUDED.last_read >= books.last_read
        RETURNING id
      )
    SELECT (SELECT enough FROM room) AS enough, (SELECT count(*)::int FROM saved) AS saved
  `, [accountId, JSON.stringify(books), maxBooks]);
  return rows[0].enough ? rows[0].saved : null;
}

export const hasBook = async (accountId, id) => (await query('SELECT 1 FROM books WHERE account_id = $1 AND id = $2', [accountId, id])).rows.length > 0;
export const removeBook = (accountId, id) => query('DELETE FROM books WHERE account_id = $1 AND id = $2', [accountId, id]);

// Your own books, and of the paired one's only the title and how far they are.
export async function books(accountId) {
  const [mine, theirs] = await Promise.all([
    query('SELECT id, title, author, percent, finished, last_read FROM books WHERE account_id = $1 ORDER BY last_read DESC, id', [accountId]),
    query(`
      SELECT b.title, b.percent, b.finished FROM (${activePair}) p
      JOIN books b ON b.account_id = CASE WHEN p.a = $1 THEN p.b ELSE p.a END ORDER BY b.title, b.id
    `, [accountId]),
  ]);
  return { mine: mine.rows.map(({ last_read: read, ...book }) => ({ ...book, lastRead: read.toISOString() })), theirs: theirs.rows };
}

async function moveBooks(from, to) {
  await query(`
    INSERT INTO books (account_id, id, title, author, percent, finished, last_read)
    SELECT $2, id, title, author, percent, finished, last_read FROM books WHERE account_id = $1
    ON CONFLICT (account_id, id) DO UPDATE SET title = EXCLUDED.title, author = EXCLUDED.author,
      percent = EXCLUDED.percent, finished = EXCLUDED.finished, last_read = EXCLUDED.last_read
      WHERE EXCLUDED.last_read > books.last_read
  `, [from, to]);
}

// self is the creating device's private person id; every linked device takes it,
// so they all share one personal link.
// Whether there is any account yet: false also until setup() has looked. Never goes back to false.
export let inUse = false;
export async function anyone() {
  inUse ||= (await query('SELECT EXISTS (SELECT 1 FROM accounts) AS some')).rows[0].some;
  return inUse;
}

export async function createAccount(name, rooms, self, look) {
  const id = randomUUID();
  await query('INSERT INTO accounts (id, name, self_id, look) VALUES ($1, $2, $3, $4)',
    [id, name, self, look ? JSON.stringify(look) : null]);
  inUse = true;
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
    query('SELECT name, self_id, look, music FROM accounts WHERE id = $1', [accountId]),
    query('SELECT code, name, last, person_id, auto FROM account_rooms WHERE account_id = $1 ORDER BY last DESC', [accountId]),
  ]);
  return {
    name: account.rows[0]?.name ?? '',
    self: account.rows[0]?.self_id ?? null,
    look: account.rows[0]?.look ?? null,
    music: account.rows[0]?.music ?? null,
    rooms: rooms.rows.map(row => ({ code: row.code, name: row.name, last: Number(row.last), id: row.person_id, auto: row.auto })),
  };
}

export async function lookOf(accountId) {
  return (await query('SELECT look FROM accounts WHERE id = $1', [accountId])).rows[0]?.look ?? null;
}

// look is already checked by the server, see cleanSaved in public/looks.js.
export async function setLook(accountId, look) {
  await query('UPDATE accounts SET look = $2 WHERE id = $1', [accountId, JSON.stringify(look)]);
}

export async function musicOf(accountId) {
  return (await query('SELECT music FROM accounts WHERE id = $1', [accountId])).rows[0]?.music ?? null;
}
// change(music) gives the new one. The row is locked meanwhile, so two devices cannot undo each other.
export async function changeMusic(accountId, change) {
  await setup();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT music FROM accounts WHERE id = $1 FOR UPDATE', [accountId]);
    const music = change(rows[0]?.music ?? null);
    await client.query('UPDATE accounts SET music = $2 WHERE id = $1', [accountId, JSON.stringify(music)]);
    await client.query('COMMIT');
    return music;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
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

// Whether a code is for signing in a device, without using it up.
export async function isPairCode(code) {
  return (await query('SELECT 1 FROM pair_codes WHERE code_hash = $1 AND expires_at > now()', [hash(code)])).rows.length > 0;
}

// Moves a device to the account that made the code.
export async function claimPairCode(code, from) {
  const { rows } = await query(
    'DELETE FROM pair_codes WHERE code_hash = $1 AND expires_at > now() RETURNING account_id',
    [hash(code)],
  );
  return rows[0] ? joinAccount(rows[0].account_id, from) : null;
}

// token is the device's own when it already had an account; that account's rooms
// come along, and when no other device uses it, so do its personal links, books
// and ways to sign in. Nothing is deleted. Returns the device's token.
async function joinAccount(accountId, { rooms, self, token }) {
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
    for (const table of ['account_links', 'passkeys', 'google_logins', 'reading_keys']) {
      await query(`UPDATE ${table} SET account_id = $2 WHERE account_id = $1`, [before, accountId]);
    }
    await moveBooks(before, accountId);
    await movePairing(before, accountId);
    await moveFriends(before, accountId);
    await query('UPDATE accounts SET merged_into = $2 WHERE id = $1', [before, accountId]);
  }
  return token;
}

// Someone proved who they are with a passkey or Google. An account this browser
// made by itself joins theirs. One with its own way to sign in is a person's
// account too, maybe someone else's on a shared computer: the device leaves it
// as it is and must forget it (switched).
export async function signIn(accountId, from) {
  const before = await accountFor(from.token);
  if (!before || before === accountId || !await hasSignIns(before)) {
    return { token: await joinAccount(accountId, from), switched: false };
  }
  await mergeRooms(before, from.rooms);
  await query('UPDATE devices SET account_id = $2 WHERE token_hash = $1', [hash(from.token), accountId]);
  return { token: from.token, switched: true };
}

async function hasSignIns(accountId) {
  const { rows } = await query(`
    SELECT 1 FROM passkeys WHERE account_id = $1 UNION ALL SELECT 1 FROM google_logins WHERE account_id = $1 LIMIT 1
  `, [accountId]);
  return rows.length > 0;
}

export async function signIns(accountId) {
  const [passkeys, google] = await Promise.all([
    query('SELECT id, transports, created_at FROM passkeys WHERE account_id = $1 ORDER BY created_at', [accountId]),
    query('SELECT sub, email, created_at FROM google_logins WHERE account_id = $1 ORDER BY created_at', [accountId]),
  ]);
  return {
    passkeys: passkeys.rows.map(row => ({ id: row.id, transports: row.transports, added: row.created_at.getTime() })),
    google: google.rows.map(row => ({ id: row.sub, email: row.email, added: row.created_at.getTime() })),
  };
}

export async function addPasskey(accountId, { id, publicKey, counter, transports = [] }) {
  await query(`
    INSERT INTO passkeys (id, account_id, public_key, counter, transports) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT DO NOTHING
  `, [id, accountId, Buffer.from(publicKey), counter, transports]);
}

export async function passkey(id) {
  const { rows } = await query('SELECT * FROM passkeys WHERE id = $1', [id]);
  const row = rows[0];
  return row ? { id, account: row.account_id, publicKey: new Uint8Array(row.public_key), counter: Number(row.counter), transports: row.transports } : null;
}

export async function countPasskey(id, counter) {
  await query('UPDATE passkeys SET counter = $2 WHERE id = $1', [id, counter]);
}

export async function googleAccount(sub) {
  const { rows } = await query('SELECT account_id FROM google_logins WHERE sub = $1', [sub]);
  return rows[0]?.account_id ?? null;
}

// False when this Google account already opens another Nearo account.
export async function addGoogle(accountId, { sub, email }) {
  const { rows } = await query(`
    INSERT INTO google_logins (sub, account_id, email) VALUES ($1, $2, $3)
    ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email WHERE google_logins.account_id = EXCLUDED.account_id
    RETURNING sub
  `, [sub, accountId, email]);
  return rows.length > 0;
}

export async function removeSignIn(accountId, kind, id) {
  if (kind === 'google') await query('DELETE FROM google_logins WHERE account_id = $1 AND sub = $2', [accountId, id]);
  else await query('DELETE FROM passkeys WHERE account_id = $1 AND id = $2', [accountId, id]);
}
