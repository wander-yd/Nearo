// How the home is furnished: what the two people share, checked the same way in the page and on the server.
// The colours themselves are in room/furniture.js. The first of each is the usual one.
export const parts = {
  sofa: ['purple', 'green', 'cream'],
  rug: ['red', 'blue', 'green'],
  wall: ['sage', 'blue', 'rose'],
  season: ['none', 'christmas', 'newyear', 'valentine'],
};
export const usual = Object.freeze(Object.fromEntries(Object.entries(parts).map(([part, [first]]) => [part, first])));
// Everything at once.
export const sets = {
  cabin: usual,
  blue: { sofa: 'cream', rug: 'blue', wall: 'blue', season: 'none' },
  christmas: { ...usual, season: 'christmas' },
  newyear: { ...usual, sofa: 'cream', season: 'newyear' },
  valentine: { ...usual, wall: 'rose', season: 'valentine' },
};
// A full, checked copy; anything unknown becomes the usual choice.
export const cleanDecor = value => Object.fromEntries(Object.entries(parts).map(([part, choices]) => [part, choices.includes(value?.[part]) ? value[part] : choices[0]]));
export const setOf = decor => Object.keys(sets).find(name => Object.keys(parts).every(part => sets[name][part] === decor[part]));
