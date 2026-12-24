// A server that starts must not block one that is already running on the same database.
// Needs Postgres: set TEST_DATABASE_URL, otherwise this is skipped.
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';

const database = process.env.TEST_DATABASE_URL;

// Sets the tables up in a process of its own, as a server does. Fails after 10 seconds.
const start = () => promisify(execFile)(process.execPath, ['-e', "import('./db.js').then(db => db.setup()).then(() => process.exit())"],
  { cwd: new URL('..', import.meta.url), env: { ...process.env, DATABASE_URL: database }, timeout: 10_000 });

test('a server starts while another one is reading and writing', { skip: database ? false : 'set TEST_DATABASE_URL to run this test' }, async () => {
  await start();
  const running = new pg.Client({ connectionString: database });
  await running.connect();
  try {
    await running.query('BEGIN');
    // The locks a running server holds while it reads and changes these tables.
    await running.query('LOCK TABLE accounts, account_rooms, pairings IN ROW EXCLUSIVE MODE');
    await start();
  } finally {
    await running.end();
  }
});
