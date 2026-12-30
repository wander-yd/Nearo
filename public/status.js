// Everything someone can do, by the tab it stands under. Used by the page and the server.
export const groups = {
  work: { write: '📖', laptop: '💻', code: '⌨️', read: '📚', draw: '🎨', knit: '🧶', clean: '🧹', water: '🪴' },
  daily: { here: '🙂', walk: '🚶', rest: '🛋️', nap: '💤', eat: '🍜', drink: '☕', cook: '🍲', sleep: '🌙', out: '🧳' },
  fun: { game: '🎮', music: '🎧', guitar: '🎸', gym: '💪', yoga: '🧘', bath: '🛁', phone: '📱' },
};
export const statuses = Object.assign({}, ...Object.values(groups));
// During a focus: all but the ones that mean you stopped.
export const fitsFocus = kind => Object.hasOwn(statuses, kind ?? '') && !['here', 'rest', 'phone', 'sleep', 'out'].includes(kind);

// The few that fit a café. Nobody can write their own there, because friends see them too.
export const cafeStatuses = { here: '🙂', laptop: '💻', drink: '☕', eat: '🍜', phone: '📱' };
export const cleanCafeStatus = value => (Object.hasOwn(cafeStatuses, value ?? '') ? value : 'here');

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

// What someone does during a focus: one of the above, or their own words. { act, own }, where own is only there for 'custom'.
export function cleanAct({ act, own } = {}) {
  const custom = act === 'custom' ? cleanCustom(own) : null;
  return { act: custom ? 'custom' : fitsFocus(act) ? act : 'write', own: custom };
}

// What a page hands the desktop program, which has no list of its own: what was used last, now and during a
// focus, what they do in the next one, and the ones they wrote.
export function cleanChoices(from) {
  const list = (value, most) => (Array.isArray(value) ? value.slice(0, most) : []);
  const own = list(from?.own, 15).map(one => cleanCustom(one)).filter(Boolean);
  return { now: list(from?.now, 8).filter(kind => Object.hasOwn(statuses, kind ?? '')), focus: list(from?.focus, 8).map(one => cleanAct(one ?? {})), next: cleanAct(from?.next ?? {}), own: own.map(one => ({ ...one, does: ownDoes(one.emoji) })) };
}

// What was written in a floating room and goes into the page's list.
export const cleanWritten = list => (Array.isArray(list) ? list.slice(0, 15).map(one => cleanCustom(one)).filter(Boolean) : []);

// What someone is seen doing for a status they wrote, by its emoji. The others just sit, or write during a focus.
const same = Object.fromEntries(Object.entries(statuses).filter(([kind]) => fitsFocus(kind)).map(([kind, emoji]) => [emoji, kind]));
const does = { ...same, '🛋️': 'rest', '📱': 'phone', '📖': 'read', '✏️': 'write', '📝': 'write', '🍵': 'drink', '🧋': 'drink', '🏋️': 'gym', '🏃': 'walk', '👟': 'walk', '🌱': 'water', '🎵': 'music' };
export const ownDoes = emoji => does[emoji] ?? 'here';
// What can be chosen to go with words of your own: what you are seen doing, and the emoji that stands for it.
export const motions = ['here', ...Object.keys(statuses).filter(kind => !['here', 'sleep', 'out'].includes(kind))].map(kind => [kind, { here: '💬', write: '✏️' }[kind] ?? statuses[kind]]);
const poses = { here: 'sit', write: 'focus' }; // the others are called what they are
const poseFor = kind => poses[kind] ?? kind;
// Someone in the room, on the page and on the desktop. state: idle, focus, phone (a focus left for the phone)
// or break. The status counts only while idle, and what they do meanwhile (see cleanAct) only during a focus.
export function poseOf(state, status, { act, own } = {}) {
  const idle = state === 'idle';
  const kind = idle ? (Object.hasOwn(statuses, status.kind) ? status.kind : ownDoes(status.emoji)) : 'here';
  const busy = act === 'custom' ? ownDoes(own?.emoji) : act;
  return {
    pose: idle ? poseFor(kind) : state === 'focus' ? poseFor(fitsFocus(busy) ? busy : 'write') : { phone: 'phone', break: 'rest' }[state] ?? 'sit',
    free: idle && status.kind === 'here',
    mood: idle && status.kind === 'sleep' ? 'sleepy' : undefined,
  };
}

// The emoji that fits the words, so nobody has to look for one.
const meanings = [
  ['⌨️', /\b(cod(e|ing)|program\w*|debug\w*)\b|编程|編程|写代码|寫程式|写程序/i],
  ['💻', /\b(laptop|computer|emails?)\b|电脑|電腦/i],
  ['🧶', /\b(knit\w*|crochet\w*)\b|织毛线|織毛線|毛线|毛線/i],
  ['✏️', /\b(writ\w*|notes?|diary)\b|写字|寫字|写作|寫作|笔记|筆記|日记|日記/i],
  ['🪴', /\b(plants?|garden\w*)\b|浇花|澆花|植物/i],
  ['🎸', /\b(guitar)\b|吉他/i],
  ['🛁', /\b(shower\w*|bath\w*|wash\w*)\b|洗澡|冲凉|沖涼|泡澡/i],
  ['📚', /\b(read\w*|books?|stud(y|ying)|homework)\b|看书|看書|阅读|閱讀|读书|讀書|功课|功課|温习|溫習/i],
  ['☕', /\b(coffee|tea|cocoa|drink\w*)\b|咖啡|喝/i],
  ['🎮', /\b(gam(e|es|ing)|play\w*)\b|游戏|遊戲|打机|打機/i],
  ['🎵', /\b(music|songs?|sing\w*|piano)\b|音乐|音樂|听歌|聽歌|唱/i],
  ['🧘', /\b(yoga|stretch\w*)\b|瑜伽|拉伸|伸展/i],
  ['💪', /\b(gym|workout|weights?|dumbbells?)\b|健身|举铁|舉鐵|哑铃|啞鈴/i],
  ['🚶', /\b(walk\w*|pac(e|ing)|strol\w*)\b|散步|走/i],
  ['🏃', /\b(run\w*|sports?|exercis\w*)\b|运动|運動|跑/i],
  ['🧹', /\b(clean\w*|tidy\w*|laundry|chores?)\b|打扫|打掃|收拾|家务|家務|洗衣/i],
  ['🎨', /\b(draw\w*|paint\w*|art)\b|画|畫/i],
  ['📱', /\b(call(s|ing)?|phone|video chat)\b|电话|電話|通话|通話|视频|視訊/i],
  ['💤', /\b(nap\w*|sleep\w*)\b|睡|休息/i],
];
// The same rules for the floating rooms, which can't run this file.
export const fitting = { does, emojis: motions.map(([, emoji]) => emoji), meanings: meanings.map(([emoji, meaning]) => [emoji, meaning.source]) };
const unlettered = words => { const all = graphemes(words.trim()); return all.length > 0 && all.every(one => isEmoji(one) || !one.trim()) ? all.filter(isEmoji) : null; };
// Words that are only emoji: the first one is the status, the others stay as its words.
export function fromWords(words, emoji) {
  const [first, ...others] = unlettered(words) ?? [];
  return cleanCustom(first ? { emoji: first, words: others.join('') } : { emoji, words });
}
export const emojiFor = words => unlettered(words)?.[0] ?? meanings.find(([, meaning]) => meaning.test(words))?.[0] ?? '💬';
