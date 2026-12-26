// What the animal that keeps you company can be, and how it is dressed. Used by the page and the server.
// The first of each list is the usual one. A pet: { animal, styles }, where styles keeps what each
// animal had on: { cat: { coat, load, wear } }. room/animals.js draws them.
export const animals = ['cat', 'capybara', 'shiba', 'rabbit', 'penguin', 'shark', 'duck'];
export const coats = {
  cat: ['grey', 'orange', 'black', 'white', 'calico', 'brown'],
  capybara: ['brown', 'cream', 'cocoa', 'pink'],
  shiba: ['red', 'black', 'cream'],
  rabbit: ['brown', 'white', 'grey'],
  penguin: ['navy', 'baby'],
  shark: ['blue', 'grey', 'pink'],
  duck: ['yellow', 'white', 'mallard'],
};
// The cat carries things on its back, the others on their head.
const onHead = ['yuzu', 'duck', 'berry', 'towel', 'sprout'];
export const loads = {
  cat: ['toast', 'onigiri', 'pudding', 'salmon', 'cake', 'none'],
  capybara: [...onHead, 'none'],
  shiba: ['none', ...onHead], rabbit: ['none', ...onHead], penguin: ['none', ...onHead],
  shark: ['none', ...onHead], duck: ['none', ...onHead],
};
export const wears = ['beret', 'straw', 'party', 'crown', 'flower', 'bow', 'scarf'];
// Things of which only one can be worn at a time are in one group. The people in looks.js use these too.
// chosen(): what is known of `asked`, in the order of `all`, one from each group.
export const chosen = (all, asked, groups) => all.filter(name => asked.includes(name) && !groups.some(group => group.includes(name) && group.find(other => asked.includes(other)) !== name));
// swapped(): puts something on or takes it off; what cannot go with it comes off.
export function swapped(all, worn, name, groups) {
  if (worn.includes(name)) return worn.filter(other => other !== name);
  const group = groups.find(group => group.includes(name)) ?? [];
  return all.filter(other => other === name || (worn.includes(other) && !group.includes(other)));
}
const together = [['beret', 'straw', 'party', 'crown'], ['flower', 'bow']];
export const hats = together[0];

export const usualStyle = animal => ({ coat: coats[animal][0], load: loads[animal][0], wear: [] });
function cleanStyle(animal, style) {
  const usual = usualStyle(animal);
  return {
    coat: coats[animal].includes(style?.coat) ? style.coat : usual.coat,
    load: loads[animal].includes(style?.load) ? style.load : usual.load,
    wear: chosen(wears, Array.isArray(style?.wear) ? style.wear : [], together),
  };
}
// A checked copy, or null when no animal was picked.
export function cleanPet(pet) {
  if (!animals.includes(pet?.animal)) return null;
  const styles = Object(pet.styles);
  return { animal: pet.animal, styles: Object.fromEntries(animals.filter(name => Object.hasOwn(styles, name)).map(name => [name, cleanStyle(name, styles[name])])) };
}
export const styleOf = (pet, animal = pet.animal) => pet.styles[animal] ?? usualStyle(animal);
export const dressed = (pet, change) => ({ ...pet, styles: { ...pet.styles, [pet.animal]: { ...styleOf(pet), ...change } } });
export const toggled = (wear, name) => swapped(wears, wear, name, together);
const any = list => list[Math.floor(Math.random() * list.length)];
// Something else to wear, never what it has on now.
export function surprise(pet) {
  for (;;) {
    let wear = [];
    for (const name of [any([...hats, '']), any(['flower', 'bow', '', '']), any(['scarf', ''])]) if (name) wear = toggled(wear, name);
    const next = dressed(pet, { coat: any(coats[pet.animal]), load: any(loads[pet.animal]), wear });
    if (JSON.stringify(styleOf(next)) !== JSON.stringify(styleOf(pet))) return next;
  }
}
