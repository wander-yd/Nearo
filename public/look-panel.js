// The look panel has two sides, you and your pet, each with a few short tabs. Each choice is a
// picture of you or the pet wearing it, drawn from the room; hair and shirt colours are plain dots.
import { extras, hairColours, hairs, presets, shirts, tops, MOST_OUTFITS, NAME_LENGTH } from './looks.js';
import { animals, coats, dressed, loads, styleOf, surprise, toggled, wears } from './pets.js';

const sides = {
  me: { outfits: 'lookOutfits', hair: 'lookHair', clothes: 'lookTop', extras: 'lookExtras' },
  pet: { animal: 'petAnimal', coat: 'petCoat', load: 'petLoad', wear: 'petWear' },
};
// Which square of a picture a button shows: left, top and side.
const whole = [36, 38, 84], head = [50, 38, 56], chest = [50, 72, 56], pet = [45, 46, 67.2], cat = [45, 52, 67.2]; // the cat lies low
const parts = { ears: head, headphones: [60, 80, 34], ribbons: [35, 58, 84], charm: [66, 82, 34] };
const BIG = 336; // the square on the button's canvas; whole pixels for the usual crops

// Fills `panel`. my: what the page lends it:
// t: the text for a key. outfits(): what is saved, see cleanSaved(). wear(saved): changes it.
// pet(): the pet and how it is dressed, see pets.js. kept(), keep(looks): looks from before this device joined an account.
// portraits(list): pictures from the room. looked(): the tab or side changed.
export function mountLookPanel(panel, my) {
  const { t } = my, box = panel.querySelector('#look-choices'), undo = panel.querySelector('#look-undo'), dice = panel.querySelector('#look-dice');
  const sideButtons = [...panel.querySelectorAll('[data-side]')];
  let side = 'me', tab = 'outfits', adding = false, naming = false, built = '', items = [], before = [];

  const make = (tag, options = {}, ...inside) => { const made = Object.assign(document.createElement(tag), options); made.append(...inside); return made; };
  const worn = () => my.outfits();
  // Outfits with the same name get a number.
  function names() {
    const seen = new Map();
    return worn().outfits.map(({ from, name }) => {
      const text = name || t(from), n = (seen.get(text) ?? 0) + 1;
      seen.set(text, n);
      return n > 1 ? text + ' ' + n : text;
    });
  }

  // Every change can be taken back until the panel closes.
  function change(act) {
    before.push(worn());
    act();
    draw();
  }
  function wearPart(next) {
    const { slot, outfits } = worn(), look = { ...outfits[slot], ...next };
    change(() => my.wear({ ...worn(), ...look, outfits: outfits.map((outfit, i) => (i === slot ? look : outfit)) }));
  }
  const wearOutfit = (outfits, slot) => change(() => my.wear({ ...worn(), ...outfits[slot], slot, outfits }));
  const changePet = pet => change(() => my.wear({ ...worn(), pet }));
  function add(outfit, keptAt) {
    adding = false;
    if (keptAt !== undefined) my.keep(my.kept().filter((_, i) => i !== keptAt));
    const { outfits } = worn();
    wearOutfit([...outfits, { from: 'me', name: '', ...outfit }], outfits.length);
  }

  // ---- buttons. who(): the person or animal on it; on(): whether it is what you have now.
  function tile({ data, text, square, who, on, act }) {
    const picture = make('span', { className: 'tile-picture' }), button = make('button', {}, picture, make('span', { textContent: text }));
    Object.assign(button.dataset, data);
    items.push({ button, picture, square, who, on });
    button.addEventListener('click', act);
    return button;
  }
  function dots(part, colours, label) {
    return make('div', { className: 'look-colours', role: 'group', ariaLabel: t(label) }, ...colours.map((colour, i) => {
      const dot = make('span'), button = make('button', { ariaLabel: t((part === 'shirt' ? 'shirt' : 'hair') + i) }, dot);
      dot.style.background = colour;
      button.dataset[part] = i;
      button.addEventListener('click', () => wearPart({ [part]: i }));
      items.push({ button, on: () => worn()[part] === i });
      return button;
    }));
  }
  const tiles = (...list) => make('div', { className: 'tiles' }, ...list);
  const person = look => ({ look, pose: 'sit' });
  const look = () => { const { slot, outfits, pet, ...rest } = worn(); return rest; };
  const company = pet => ({ cat: pet.animal, asleep: false, plans: '', style: styleOf(pet) });
  const style = () => styleOf(my.pet());
  // One choice for the pet, shown on the pet as it is now.
  const petTile = (part, name, on, next) => tile({ data: { [part]: name }, text: t(part === 'pet' ? name : part + '-' + name), square: next(true).animal === 'cat' ? cat : pet, on, who: () => company(next(true)), act: () => changePet(next(false)) });
  const plain = (text, data, act, options) => {
    const button = make('button', { textContent: text, ...options });
    Object.assign(button.dataset, data);
    button.addEventListener('click', act);
    return button;
  };
  const more = (...list) => make('div', { className: 'look-more' }, ...list);

  const contents = {
    outfits() {
      const { slot, outfits } = worn(), called = names();
      if (adding) {
        const current = outfits[slot], kept = my.kept();
        const ready = (from, look) => tile({ data: { add: from }, text: t(from), square: whole, who: () => person(look), act: () => add({ ...look, from }) });
        return [
          tiles(
            tile({ data: { add: 'copy' }, text: t('outfitCopy'), square: whole, who: () => person(look()), act: () => add(current) }),
            ...Object.entries(presets).map(([from, look]) => ready(from, look)),
            ...kept.map((look, i) => tile({ data: { kept: i }, text: t('keptN', i + 1), square: whole, who: () => person(look), act: () => add(look, i) })),
          ),
          more(plain(t('signInBack'), { do: 'back' }, () => { adding = false; draw(); }),
            ...(kept.length ? [plain(t('keptRemove'), { do: 'forget' }, () => { if (confirm(t('keptConfirm'))) { my.keep([]); draw(); } })] : [])),
        ];
      }
      const list = outfits.map((outfit, i) => tile({ data: { outfit: i }, text: called[i], square: whole, on: () => worn().slot === i, who: () => { const { from, name, ...look } = worn().outfits[i]; return person(look); }, act: () => { if (worn().slot !== i) wearOutfit(outfits, i); } }));
      if (outfits.length < MOST_OUTFITS) {
        const plus = make('button', { className: 'tile-new' }, make('span', { className: 'tile-picture', textContent: '＋', ariaHidden: 'true' }), make('span', { textContent: t('outfitNew') }));
        plus.dataset.do = 'new';
        plus.addEventListener('click', () => { adding = true; draw(); });
        list.push(plus);
      }
      if (naming) {
        const input = make('input', { value: called[slot], maxLength: NAME_LENGTH, ariaLabel: t('outfitName'), autocomplete: 'off', enterKeyHint: 'done' });
        const form = make('form', { className: 'look-more' }, input, make('button', { className: 'primary', textContent: t('albumSave') }));
        form.addEventListener('submit', event => {
          event.preventDefault();
          naming = false;
          const name = input.value.trim();
          if (name === called[slot]) draw(); else wearPart({ name });
        });
        return [tiles(...list), form];
      }
      return [tiles(...list), more(
        plain(t('outfitRename'), { do: 'rename' }, () => { naming = true; draw(); box.querySelector('input').select(); }),
        plain(t('outfitRemove'), { do: 'remove' }, () => wearOutfit(outfits.filter((_, i) => i !== slot), Math.max(0, slot - 1)), { disabled: outfits.length < 2 }),
      )];
    },
    hair: () => [
      tiles(...hairs.map(hair => tile({ data: { hair }, text: t(hair), square: head, on: () => worn().hair === hair, who: () => person({ ...look(), hair, hood: false }), act: () => wearPart({ hair }) }))),
      dots('hairColour', hairColours.map(([colour]) => colour), 'lookHairColour'),
    ],
    clothes: () => [
      tiles(
        ...tops.map(top => tile({ data: { top }, text: t(top), square: chest, on: () => worn().top === top, who: () => person({ ...look(), top, hood: false }), act: () => wearPart({ top }) })),
        ...[true, false].map(hood => tile({ data: { hood }, text: t(hood ? 'hoodUp' : 'hoodDown'), square: head, on: () => worn().hood === hood, who: () => person({ ...look(), hood }), act: () => wearPart({ hood }) })),
      ),
      dots('shirt', shirts, 'lookShirt'),
    ],
    // Cat ears are on the hood: putting them on puts it up, or nobody would see them.
    extras: () => [tiles(...extras.map(extra => tile({
      data: { extras: extra }, text: t(extra), square: parts[extra], on: () => worn().extras.includes(extra),
      who: () => person({ ...look(), hood: extra === 'ears', extras: [extra] }),
      act: () => {
        const on = !worn().extras.includes(extra);
        wearPart({ extras: extras.filter(name => (name === extra ? on : worn().extras.includes(name))), ...(on && extra === 'ears' && { hood: true }) });
      },
    })))],
    animal: () => [tiles(...animals.map(name => petTile('pet', name, () => my.pet().animal === name, () => ({ ...my.pet(), animal: name }))))],
    coat: () => [tiles(...coats[my.pet().animal].map(coat => petTile('coat', coat, () => style().coat === coat, () => dressed(my.pet(), { coat }))))],
    load: () => [tiles(...loads[my.pet().animal].map(load => petTile('load', load, () => style().load === load, () => dressed(my.pet(), { load }))))],
    // The pictures show each thing on, also when a tap would take it off.
    wear: () => [tiles(
      petTile('wear', 'none', () => !style().wear.length, () => dressed(my.pet(), { wear: [] })),
      ...wears.map(name => petTile('wear', name, () => style().wear.includes(name), shown => (shown && style().wear.includes(name) ? my.pet() : dressed(my.pet(), { wear: toggled(style().wear, name) })))),
    )],
  };

  // ---- drawing
  const row = make('div', { className: 'look-tabs', role: 'tablist' }), body = make('div', { id: 'look-tab', role: 'tabpanel' });
  const makeTab = ([name, text]) => {
    const button = make('button', { id: 'look-tab-' + name, role: 'tab' });
    button.dataset.tab = name;
    button.dataset.i18n = text;
    button.textContent = t(text);
    button.setAttribute('aria-controls', 'look-tab');
    button.addEventListener('click', () => { tab = name; adding = naming = false; draw(); my.looked(); });
    return button;
  };
  const tabButtons = Object.fromEntries(Object.entries(sides).map(([name, tabs]) => [name, Object.entries(tabs).map(makeTab)]));
  box.replaceChildren(row, body);

  function turnTo(next) {
    side = next;
    tab = Object.keys(sides[side])[0];
    adding = naming = false;
    row.replaceChildren(...tabButtons[side]);
    for (const button of sideButtons) button.setAttribute('aria-pressed', String(button.dataset.side === side));
    dice.hidden = side !== 'pet';
  }
  for (const button of sideButtons) button.addEventListener('click', () => {
    if (button.dataset.side === side) return;
    turnTo(button.dataset.side);
    draw();
    my.looked();
  });
  turnTo('me');

  function draw() {
    const { slot, outfits } = worn();
    // The buttons are only made again when there are other ones; else a tap would lose the focus.
    const shape = JSON.stringify([tab, adding, naming, t('me'), tab === 'outfits' && [names(), slot, my.kept().length], side === 'pet' && tab !== 'animal' && my.pet().animal]);
    if (shape !== built) {
      const data = document.activeElement?.closest('#look-tab') && { ...document.activeElement.dataset };
      built = shape;
      items = [];
      body.replaceChildren(...contents[tab]());
      body.setAttribute('aria-labelledby', 'look-tab-' + tab);
      for (const button of tabButtons[side]) button.setAttribute('aria-selected', String(button.dataset.tab === tab));
      if (data) ([...body.querySelectorAll('button')].find(button => Object.keys(data).length && Object.entries(data).every(([key, value]) => button.dataset[key] === value))
        ?? body.querySelector('[aria-pressed=true], [data-outfit="' + slot + '"], button')).focus({ preventScroll: true });
    }
    for (const { button, on } of items) if (on) button.setAttribute('aria-pressed', String(on()));
    undo.disabled = !before.length;
    my.portraits(items.filter(({ who }) => who).map(({ picture, square: [x, y, side], who }) => ({
      who: who(),
      done(image) {
        picture.parentNode.parentNode?.classList.toggle('bare', !image);
        if (!image) return picture.replaceChildren();
        let canvas = picture.firstChild;
        if (!canvas) picture.append(canvas = make('canvas', { width: BIG, height: BIG }));
        const ink = canvas.getContext('2d');
        ink.imageSmoothingEnabled = false;
        ink.clearRect(0, 0, BIG, BIG);
        ink.drawImage(image, x, y, side, side, 0, 0, BIG, BIG);
      },
    })));
  }

  undo.addEventListener('click', () => {
    naming = adding = false;
    my.wear(before.pop());
    draw();
    if (undo.disabled) box.querySelector('[aria-selected=true]').focus();
  });

  dice.addEventListener('click', () => changePet(surprise(my.pet())));

  return {
    draw,
    open(first = 'me') { turnTo(first); before = []; built = ''; draw(); },
    close() { my.portraits([]); },
    // Hair hides under a hood, so on this tab it comes down, on your own screen only.
    get hoodless() { return tab === 'hair'; },
    get petting() { return side === 'pet'; },
  };
}
