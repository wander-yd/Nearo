// What a person can wear, and how looks are checked. Used by the page and the server.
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

// What is saved: the look being worn, which of the two saved looks that is, and the other one.
export function cleanSaved(saved) {
  const look = cleanLook(saved);
  return look && { ...look, slot: saved.slot === 1 ? 1 : 0, other: cleanLook(saved.other) };
}
