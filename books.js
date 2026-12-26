// Books sent by a reading app (PUT /api/reading). Only these six fields are ever kept.
export const maxSent = 500;
const isTime = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,9})?)?Z$/;
const words = (value, most) => typeof value === 'string' ? Array.from(value.replace(/\p{Cc}/gu, ' ').trim()).slice(0, most).join('').trim() : null;

// Books written down by hand on the shelf in the cabin have ids of their own, which no app may send.
export const byHand = 'by-hand-';
export const isByHand = id => typeof id === 'string' && /^by-hand-[a-f0-9]{32}$/.test(id);

// A book written down by hand: { title, percent }, or null. All of it read is the same as finished.
export function cleanHandBook(data) {
  const title = words(data?.title, 300);
  return title && Number.isInteger(data.percent) && data.percent >= 0 && data.percent <= 100 ? { title, author: '', percent: data.percent, finished: data.percent === 100 } : null;
}

// Returns { books }, or { problem } that names the first field that is wrong. The same book sent
// twice counts once, as it was last read. now: a phone whose clock is ahead must not block later news.
export function cleanBooks(data, now) {
  if (!Array.isArray(data?.books)) return { problem: 'books' };
  if (data.books.length > maxSent) return { problem: 'too many' };
  const books = new Map();
  for (const [index, sent] of data.books.entries()) {
    const wrong = field => ({ problem: field, index });
    const title = words(sent?.title, 300), author = words(sent?.author ?? '', 200);
    const lastRead = typeof sent?.lastRead === 'string' && isTime.test(sent.lastRead) ? Date.parse(sent.lastRead) : NaN;
    if (typeof sent?.id !== 'string' || !/^[\w-]{16,128}$/.test(sent.id) || sent.id.startsWith(byHand)) return wrong('id');
    if (!title) return wrong('title');
    if (author === null) return wrong('author');
    if (typeof sent.percent !== 'number' || !(sent.percent >= 0 && sent.percent <= 100)) return wrong('percent');
    if (Number.isNaN(lastRead)) return wrong('lastRead');
    if (typeof sent.finished !== 'boolean') return wrong('finished');
    const book = { id: sent.id, title, author, percent: Math.round(sent.percent * 10) / 10, finished: sent.finished, last_read: new Date(Math.min(lastRead, now)).toISOString() };
    if (!(books.get(book.id)?.last_read > book.last_read)) books.set(book.id, book);
  }
  return { books: [...books.values()] };
}
