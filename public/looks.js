// What a person can wear, and how looks are checked. Used by the page and the server.
import { cleanPet } from './pets.js';

// A look: { hair, hairColour, top, shirt, hood, extras }. Colours are places in the lists below,
// so only add to the end of a list, never remove or reorder.
export const hairs = ['buzz', 'short', 'long', 'messy'];
export const tops = ['hoodie', 'jacket'];
export const extras = ['ears', 'headphones', 'ribbons', 'charm'];

// The hair, and its shine.
export const hairColours = [
  ['#24222b', '#3b3846'], ['#3b2a26', '#5e4640'], ['#6b4030', '#87563c'],
  ['#6d6160', '#8d817e'], ['#c0925a', '#dcb57c'], ['#7b6698', '#a598bf'],
];
// Green, purple, blue, orange, black, white, charcoal. The first four are from the first version.
export const shirts = ['#8fb06a', '#b48aa8', '#7fa6c9', '#e0a066', '#34323d', '#f1ece2', '#40373b'];

export const presets = {
  black: { hair: 'buzz', hairColour: 0, top: 'hoodie', shirt: 4, hood: true, extras: ['ears'] },
  white: { hair: 'long', hairColour: 1, top: 'hoodie', shirt: 5, hood: true, extras: ['ears'] },
  wander: { hair: 'messy', hairColour: 3, top: 'jacket', shirt: 6, hood: false, extras: ['headphones', 'ribbons', 'charm'] },
};

const place = (value, list, otherwise) => (Number.isInteger(value) && value >= 0 && value < list.length ? value : otherwise);

// A checked copy, or null when nothing usable was picked. Looks saved by the first
// version hold only hair and shirt; the rest is filled in to look the same as before.
export function cleanLook(look) {
  const shirt = place(look?.shirt, shirts, -1);
  if (!hairs.includes(look?.hair) || shirt < 0) return null;
  return {
    hair: look.hair,
    hairColour: place(look.hairColour, hairColours, 2),
    top: tops.includes(look.top) ? look.top : 'hoodie',
    shirt,
    hood: look.hood === true,
    extras: extras.filter(extra => Array.isArray(look.extras) && look.extras.includes(extra)),
  };
}

// Up to four outfits. Each knows where it came from, which is its name until its owner types one.
export const MOST_OUTFITS = 4;
export const NAME_LENGTH = 12;
const sources = ['me', ...Object.keys(presets)];
export function cleanOutfit(outfit, from = 'me') {
  const look = cleanLook(outfit);
  return look && {
    ...look,
    from: sources.includes(outfit.from) ? outfit.from : from,
    name: typeof outfit.name === 'string' ? [...outfit.name.replace(/\p{C}/gu, '').trim()].slice(0, NAME_LENGTH).join('') : '',
  };
}

// What is saved: the look being worn, all outfits, which of them (slot) is the one worn, and
// the pet once one was picked (see pets.js).
// Before there were outfits it was the look, a slot (0 yourself, 1 Wander) and the other look.
export function cleanSaved(saved) {
  const look = cleanLook(saved);
  if (!look) return null;
  let outfits, slot = 0;
  if (Array.isArray(saved.outfits)) {
    const kept = saved.outfits.slice(0, MOST_OUTFITS).map((outfit, i) => ({ outfit: cleanOutfit(outfit), worn: i === saved.slot })).filter(({ outfit }) => outfit);
    outfits = kept.map(({ outfit }) => outfit);
    slot = Math.max(0, kept.findIndex(({ worn }) => worn));
  } else {
    const second = saved.slot === 1, worn = cleanOutfit({ ...look, from: second ? 'wander' : 'me' });
    const other = cleanOutfit(cleanLook(saved.other) ?? (second ? null : presets.wander), second ? 'me' : 'wander');
    outfits = second ? [other, worn].filter(Boolean) : [worn, other];
    slot = outfits.indexOf(worn);
  }
  outfits[slot] = { from: 'me', name: '', ...outfits[slot], ...look };
  const pet = cleanPet(saved.pet);
  return { ...look, slot, outfits, ...(pet && { pet }) };
}
