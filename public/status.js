// What someone can say they are doing while no timer runs. Used by the page and the server.
export const statuses = { here: '🙂', rest: '🛋️', eat: '🍜', cook: '🍲', phone: '📱', laptop: '💻', sleep: '🌙', out: '🧳' };

const graphemes = text => Array.from(new Intl.Segmenter().segment(text), part => part.segment);
const isEmoji = text => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(text);

// Your own status: a few words and one emoji. Null when there is neither.
export function cleanCustom(custom) {
  const text = value => (typeof value === 'string' ? value.slice(0, 200).replace(/\p{Cc}/gu, ' ').trim() : '');
  const words = graphemes(text(custom?.words)).slice(0, 20).join('').trim();
  const emoji = graphemes(text(custom?.emoji)).find(isEmoji) ?? '';
  return words || emoji ? { emoji: emoji || '💬', words } : null;
}

export function cleanStatus(value, custom) {
  if (value === 'custom' && cleanCustom(custom)) return 'custom';
  return Object.hasOwn(statuses, value ?? '') ? value : 'here';
}
