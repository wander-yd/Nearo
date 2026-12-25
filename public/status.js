// What someone can say they are doing while no timer runs. Used by the page and the server.
export const statuses = { here: '🙂', rest: '🛋️', eat: '🍜', cook: '🍲', phone: '📱', laptop: '💻', gym: '💪', yoga: '🧘', sleep: '🌙', out: '🧳' };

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

// What someone is seen doing for a status they wrote, by its emoji. The others just sit.
const ownPoses = { '📚': 'read', '📖': 'read', '☕': 'drink', '🍵': 'drink', '🧋': 'drink', '🏋️': 'gym', '💪': 'gym', '🧘': 'yoga' };
export const ownPose = emoji => ownPoses[emoji] ?? 'sit';
const poses = { here: 'sit', rest: 'rest', eat: 'eat', cook: 'cook', phone: 'phone', laptop: 'laptop', gym: 'gym', yoga: 'yoga', sleep: 'sleep', out: 'out' };
// Someone in the room, on the page and on the desktop. state: idle, focus, phone (a focus left for the phone)
// or break. The status counts only while idle.
// act: what they do during a focus (see turns.js).
const focusPoses = { laptop: 'laptop', read: 'read' };
export function poseOf(state, status, act) {
  const idle = state === 'idle';
  return {
    pose: idle ? poses[status.kind] ?? ownPose(status.emoji) : state === 'focus' ? focusPoses[act] ?? 'focus' : state === 'phone' ? 'phone' : state === 'break' ? poses.rest : 'sit',
    free: idle && status.kind === 'here',
    mood: idle && status.kind === 'sleep' ? 'sleepy' : undefined,
  };
}

// The emoji that fits the words, so nobody has to look for one.
const meanings = [
  ['🛁', /\b(shower\w*|bath\w*|wash\w*)\b|洗澡|冲凉|沖涼|泡澡/i],
  ['📚', /\b(read\w*|books?|stud(y|ying)|homework)\b|看书|看書|阅读|閱讀|读书|讀書|功课|功課|温习|溫習/i],
  ['☕', /\b(coffee|tea|cocoa|drink\w*)\b|咖啡|喝/i],
  ['🎮', /\b(gam(e|es|ing)|play\w*)\b|游戏|遊戲|打机|打機/i],
  ['🎵', /\b(music|songs?|sing\w*|guitar|piano)\b|音乐|音樂|听歌|聽歌|唱/i],
  ['🧘', /\b(yoga|stretch\w*)\b|瑜伽|拉伸|伸展/i],
  ['💪', /\b(gym|workout|weights?|dumbbells?)\b|健身|举铁|舉鐵|哑铃|啞鈴/i],
  ['🏃', /\b(run\w*|walk\w*|sports?|exercis\w*)\b|运动|運動|跑|散步/i],
  ['🧹', /\b(clean\w*|tidy\w*|laundry|chores?)\b|打扫|打掃|收拾|家务|家務|洗衣/i],
  ['🎨', /\b(draw\w*|paint\w*|art)\b|画|畫/i],
  ['💤', /\b(nap\w*|sleep\w*)\b|睡|休息/i],
];
export const emojiFor = words => meanings.find(([, meaning]) => meaning.test(words))?.[0] ?? '💬';
