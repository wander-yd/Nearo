// Looks are checked the same way in the page and on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, cleanSaved, presets, MOST_OUTFITS } from '../public/looks.js';
import { cleanDecor, setOf, sets, usual } from '../public/decor.js';

test('looks from the first version get the missing parts filled in', () => {
  assert.deepEqual(cleanLook({ hair: 'short', shirt: 2 }), { hair: 'short', hairColour: 2, top: 'hoodie', shirt: 2, hood: false, extras: [] });
});

test('anything unknown is dropped', () => {
  for (const bad of [null, 1, 'x', {}, { hair: 'short' }, { hair: 'short', shirt: 99 }, { hair: 'short', shirt: 1.5 }, { hair: 'toString', shirt: 0 }]) assert.equal(cleanLook(bad), null);
  assert.deepEqual(cleanLook({ ...presets.wander, extras: ['ears', 'ears', 'x', 1], top: 'x', hood: 1, hairColour: -1, more: 'y' }),
    { hair: 'messy', hairColour: 2, top: 'hoodie', shirt: 6, hood: false, extras: ['ears'] });
  for (const look of Object.values(presets)) assert.deepEqual(cleanLook(look), look);
});

test('the two looks from before become outfits', () => {
  const old = cleanLook({ hair: 'long', shirt: 0 });
  assert.deepEqual(cleanSaved({ hair: 'long', shirt: 0 }), { ...old, slot: 0, outfits: [{ ...old, from: 'me', name: '' }, { ...presets.wander, from: 'wander', name: '' }] });
  assert.deepEqual(cleanSaved({ ...presets.wander, slot: 1, other: old }), { ...presets.wander, slot: 1, outfits: [{ ...old, from: 'me', name: '' }, { ...presets.wander, from: 'wander', name: '' }] });
  assert.deepEqual(cleanSaved({ ...presets.black, slot: 1, other: { hair: 'x' } }), { ...presets.black, slot: 0, outfits: [{ ...presets.black, from: 'wander', name: '' }] });
});

test('outfits are checked, and the one worn stays the one worn', () => {
  const white = { ...presets.white, from: 'white', name: '  毛衣\n日子一二三四五六七八九十 ' };
  const saved = cleanSaved({ ...presets.white, slot: 1, outfits: [{ hair: 'x' }, white, { ...presets.black, from: 'x', name: 5, more: 1 }] });
  assert.deepEqual(saved, { ...presets.white, slot: 0, outfits: [{ ...presets.white, from: 'white', name: '毛衣日子一二三四五六七八' }, { ...presets.black, from: 'me', name: '' }] });
  assert.deepEqual(cleanSaved(saved), saved, 'checking twice changes nothing');
  assert.equal(cleanSaved({ ...presets.black, slot: 9, outfits: Array(9).fill(presets.black) }).outfits.length, MOST_OUTFITS);
  assert.deepEqual(cleanSaved({ ...presets.black, slot: 0, outfits: [] }).outfits, [{ ...presets.black, from: 'me', name: '' }]);
});

test('decor is checked the same way, and a set is recognised', () => {
  assert.deepEqual(cleanDecor(null), usual);
  assert.deepEqual(cleanDecor({ sofa: 'green', rug: 'toString', wall: 5, more: 1 }), { ...usual, sofa: 'green' });
  for (const [name, set] of Object.entries(sets)) {
    assert.deepEqual(cleanDecor(set), set);
    assert.equal(setOf(cleanDecor(set)), name);
  }
  assert.equal(setOf({ ...usual, sofa: 'green' }), undefined);
});
