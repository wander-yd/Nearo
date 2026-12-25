import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChange, changeOf, cleanChange, cleanTaste } from '../public/taste.js';

const taste = more => ({ ...cleanTaste(null, 0), ...more });
test('devices send changes, and none of them is lost', () => {
  const base = taste({ liked: ['1', '2'], stations: ['lofi'] });
  const one = changeOf(base, taste({ liked: ['3', '1', '2'], stations: ['lofi'] })), other = changeOf(base, taste({ liked: ['2'], never: ['1'], stations: ['rock', 'lofi'] }));
  assert.deepEqual(applyChange(applyChange(base, one), other), taste({ liked: ['3', '2'], never: ['1'], stations: ['rock', 'lofi'] }));
  assert.equal(changeOf(base, base), null);
  assert.deepEqual(applyChange(taste({ never: ['5'] }), changeOf(base, taste({ liked: ['5', '1', '2'], stations: ['lofi'] }))).never, [], 'the later word counts');
});
test('a full list pushes its last one out without taking it from the others', () => {
  const styles = ['lofi', 'jazz', 'rock', 'metal', 'piano', 'pop', 'folk', 'soul', 'blues', 'funk'], full = taste({ stations: styles });
  assert.deepEqual(changeOf(full, taste({ stations: ['latin', ...styles.slice(0, 9)] })).stations, { add: ['latin'], drop: [] });
});
test('the last song is the one chosen last, and nothing of your own is told', () => {
  const now = 1e12, before = taste({ song: 'lofi-b', at: now - 5 });
  assert.equal(applyChange(before, cleanChange({ song: 'jam:rock/1', at: now - 9 }, now)).song, 'lofi-b');
  assert.deepEqual(applyChange(before, cleanChange({ song: 'jam:rock/1', at: now + 1e9 }, now)), { ...before, song: 'jam:rock/1', at: now });
  for (const song of ['own:3', 'radio:https://radio.example/', 'phone', 7]) assert.equal(cleanTaste({ song, at: 1 }, now).song, null);
  assert.deepEqual(cleanChange({ liked: { add: ['1', '1', 'x', 7], drop: 'no' }, stations: { add: ['polka'] } }, now).liked, { add: ['1'], drop: [] });
});
