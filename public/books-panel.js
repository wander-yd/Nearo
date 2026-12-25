// The panel behind the bookshelf: a shelf of covers for each of you, with how far every book is.
// Reading apps send no pictures, so each book gets a plain cover whose colours follow from its title.
const covers = [['#c05548', '#e0b050'], ['#4f7f9a', '#e6cf9c'], ['#5f8f6a', '#e6cf9c'], ['#e0b050', '#c05548'], ['#8a5a9a', '#e0b050'], ['#3f5a80', '#e6cf9c'], ['#d98a9c', '#f3ead6'], ['#6f9f94', '#e0b050'], ['#e6cf9c', '#c05548']];
const pale = ['#e0b050', '#e6cf9c', '#d98a9c', '#6f9f94']; // these need dark letters
const coverOf = title => covers[[...title].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7) % covers.length];

const HEAD = 65; // pixels of a portrait that hold the head

// Someone else's books come without the time they were read: those they are in the middle of first, furthest first.
export const inOrder = books => books.toSorted((a, b) => a.finished - b.finished || b.percent - a.percent);

// people: { mine, theirs }, each { name, look }; theirs is null without a partner.
export function setupBooks({ byId, api, t, signedIn, people, portraits }) {
  const shelves = byId('books-shelves'), status = byId('books-status');
  let known = { mine: [], theirs: [] }, loaded = false, asked = 0;

  function cover({ title, percent, finished }) {
    const item = document.createElement('li'), jacket = document.createElement('div'), name = document.createElement('b'), bar = document.createElement('div'), far = document.createElement('span');
    const [colour, band] = coverOf(title), part = finished ? 100 : percent;
    jacket.className = 'jacket';
    jacket.style.setProperty('--cover', colour);
    jacket.style.setProperty('--band', band);
    jacket.classList.toggle('pale', pale.includes(colour));
    name.textContent = title;
    name.translate = false;
    jacket.title = title;
    jacket.append(name);
    bar.className = finished ? 'far done' : 'far';
    bar.style.setProperty('--part', part + '%');
    far.textContent = finished ? '✓' : Math.floor(percent) + '%';
    if (finished) { far.role = 'img'; far.ariaLabel = t('booksDone'); }
    item.append(jacket, bar, far);
    return item;
  }
  function shelf(person, books, own) {
    const box = document.createElement('section'), head = document.createElement('h3'), face = document.createElement('canvas'), list = document.createElement('ul');
    face.hidden = true;
    head.append(face, person.name);
    list.className = 'covers';
    list.ariaLabel = person.name;
    list.tabIndex = books.length ? 0 : -1; // the arrow keys move along it
    list.append(...books.map(cover));
    box.append(head, list);
    if (own && loaded && !books.length) { // where to get them from
      const connect = document.createElement('button');
      connect.className = 'subtle wide';
      connect.textContent = t('reading');
      connect.addEventListener('click', () => byId('reading-row').click());
      box.append(connect);
    }
    return { box, who: { look: person.look }, face };
  }
  function draw() {
    const { mine, theirs } = people();
    const both = [shelf(mine, known.mine, true), ...(theirs ? [shelf(theirs, inOrder(known.theirs), false)] : [])];
    shelves.replaceChildren(...both.map(({ box }) => box));
    portraits(both.map(({ who, face }) => ({ who, done: picture => {
      if (!picture) return; // no 3D room to draw it in
      Object.assign(face, { width: HEAD, height: HEAD, hidden: false });
      face.getContext('2d').drawImage(picture, 42, 25, HEAD, HEAD, 0, 0, HEAD, HEAD);
    } })));
  }
  return {
    draw,
    async open() {
      const turn = ++asked;
      status.textContent = '';
      draw();
      try {
        const response = signedIn() ? await api('/api/reading') : null;
        if (response && !response.ok) throw new Error(response.status);
        const books = response ? await response.json() : { mine: [], theirs: [] };
        if (turn !== asked) return;
        known = books;
        loaded = true;
        draw();
      } catch { if (turn === asked) status.textContent = t('accountError'); }
    },
  };
}
