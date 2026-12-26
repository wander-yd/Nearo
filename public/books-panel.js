// The panel behind the bookshelf: a shelf of covers for each of you, with how far every book is.
// Reading apps send no pictures, so each book gets a plain cover whose colours follow from its title.
const covers = [['#c05548', '#e0b050'], ['#4f7f9a', '#e6cf9c'], ['#5f8f6a', '#e6cf9c'], ['#e0b050', '#c05548'], ['#8a5a9a', '#e0b050'], ['#3f5a80', '#e6cf9c'], ['#d98a9c', '#f3ead6'], ['#6f9f94', '#e0b050'], ['#e6cf9c', '#c05548']];
const pale = ['#e0b050', '#e6cf9c', '#d98a9c', '#6f9f94']; // these need dark letters
const coverOf = title => covers[[...title].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7) % covers.length];

const isByHand = id => Boolean(id?.startsWith('by-hand-')); // see books.js of the server
const HEAD = 65; // pixels of a portrait that hold the head

// Someone else's books come without the time they were read: those they are in the middle of first, furthest first.
export const inOrder = books => books.toSorted((a, b) => a.finished - b.finished || b.percent - a.percent);

// people: { mine, theirs }, each { name, look }; theirs is null without a partner.
export function setupBooks({ byId, api, t, signedIn, ensureAccount, people, portraits }) {
  const shelves = byId('books-shelves'), status = byId('books-status'), view = byId('books-view');
  const form = byId('book-form'), title = byId('book-title'), far = byId('book-far'), remove = byId('book-remove'), warning = byId('book-warning');
  let known = { mine: [], theirs: [] }, loaded = false, asked = 0;

  function paint(jacket, title) {
    const [colour, band] = coverOf(title);
    jacket.style.setProperty('--cover', colour);
    jacket.style.setProperty('--band', band);
    jacket.classList.toggle('pale', pale.includes(colour));
  }
  // The ones written down by hand can be tapped to change them.
  function cover({ id, title, percent, finished }) {
    const item = document.createElement('li'), jacket = document.createElement(isByHand(id) ? 'button' : 'div'), name = document.createElement('b'), bar = document.createElement('div'), far = document.createElement('span');
    const part = finished ? 100 : percent;
    jacket.className = 'jacket';
    paint(jacket, title);
    if (isByHand(id)) jacket.addEventListener('click', () => edit({ id, title, percent }));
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
    if (own && loaded) {
      const item = document.createElement('li'), add = document.createElement('button');
      add.className = 'jacket new';
      add.ariaLabel = t('bookAdd');
      add.textContent = '＋';
      add.addEventListener('click', () => edit({ id: null, title: '', percent: 0 }));
      item.append(add);
      list.append(item);
    }
    list.append(...books.map(cover));
    box.append(head, list);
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

  // ---- Writing a book down by hand, or changing one.
  let editing = null; // its id, or null for a new one
  function edit(book) {
    editing = book.id;
    title.value = book.title;
    far.value = book.percent;
    remove.hidden = !book.id;
    byId('book-heading').textContent = t(book.id ? 'books' : 'bookAdd');
    warning.textContent = '';
    preview();
    view.hidden = true;
    form.hidden = false;
    if (book.id) form.querySelector('#book-back').focus(); else title.focus();
  }
  function shut() {
    form.hidden = true;
    view.hidden = false;
  }
  function preview() {
    const name = title.value.trim(), done = far.value === '100';
    byId('book-name').textContent = name;
    paint(byId('book-cover'), name);
    far.style.setProperty('--at', far.value + '%');
    byId('book-part').textContent = done ? '✓' : far.value + '%';
    far.ariaValueText = done ? t('booksDone') : far.value + '%';
  }
  // Sends one change; the shelf is read again after it.
  async function change(path, options) {
    for (const button of form.querySelectorAll('button')) button.disabled = true;
    warning.textContent = '';
    try {
      await ensureAccount();
      const response = await api('/api/me/books' + path, options);
      if (!response.ok && response.status !== 404) throw new Error(response.status); // 404: removed on another device
      shut();
      await open();
      shelves.querySelector('.new')?.focus({ preventScroll: true });
    } catch (error) { warning.textContent = t(error.key ?? 'accountError'); }
    for (const button of form.querySelectorAll('button')) button.disabled = false;
  }
  form.addEventListener('input', preview);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = title.value.trim().replace(/\s+/g, ' ');
    if (!name) return title.focus();
    const same = text => text.normalize('NFKC').toLowerCase();
    if (known.mine.some(book => book.id !== editing && same(book.title) === same(name))) return void (warning.textContent = t('bookTwice'));
    change(editing ? '/' + editing : '', { method: editing ? 'PUT' : 'POST', body: { title: name, percent: Number(far.value) } });
  });
  remove.addEventListener('click', () => change('/' + editing, { method: 'DELETE' }));
  byId('book-back').addEventListener('click', shut);

  async function open() {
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
  }
  return {
    draw,
    open() {
      shut();
      return open();
    },
  };
}
