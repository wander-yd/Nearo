// Looks are checked the same way in the page and on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, cleanSaved, presets } from '../public/looks.js';

test('looks from the first version get the missing parts filled in', () => {
  assert.deepEqual(cleanLook({ hair: 'short', shirt: 2 }), { hair: 'short', hairColour: 2, top: 'hoodie', shirt: 2, hood: false, extras: [] });
  assert.deepEqual(cleanSaved({ hair: 'long', shirt: 0 }).slot, 0);
  assert.equal(cleanSaved({ hair: 'long', shirt: 0 }).other, null);
});

test('anything unknown is dropped', () => {
  for (const bad of [null, 1, 'x', {}, { hair: 'short' }, { hair: 'short', shirt: 99 }, { hair: 'short', shirt: 1.5 }, { hair: 'toString', shirt: 0 }]) assert.equal(cleanLook(bad), null);
  assert.deepEqual(cleanLook({ ...presets.wander, extras: ['ears', 'ears', 'x', 1], top: 'x', hood: 1, hairColour: -1, more: 'y' }),
    { hair: 'messy', hairColour: 2, top: 'hoodie', shirt: 6, hood: false, extras: ['ears'] });
  for (const look of Object.values(presets)) assert.deepEqual(cleanLook(look), look);
  assert.deepEqual(cleanSaved({ ...presets.black, slot: 1, other: { hair: 'x' } }), { ...presets.black, slot: 1, other: null });
});
