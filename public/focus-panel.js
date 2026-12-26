// The panel behind "Start focus": rhythms, your own one, two switches, and
// joining the friend's focus. What you chose is kept on this device.
import { cleanRhythm, fitsHour, focusRange, restRange, rhythms, stopAt } from '/turns.js';

const key = 'body-doubling:focus';
const OWN = rhythms.length, FRIEND = 'friend';

// begin(rhythm, onHour) and join() start a focus; resized() is told when the panel changes height.
export function mountFocusPanel(root, { t, time, begin, join, resized }) {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(key)) ?? {}; } catch {}
  let own = cleanRhythm(kept.own), onHour = kept.onHour === true, next = kept.next === true;
  let pick = Number.isInteger(kept.pick) && kept.pick >= 0 && kept.pick < OWN + (own ? 1 : 0) ? kept.pick : 0;
  let draft = null, friend = null, withFriend = false, shown = '';
  const save = () => { try { localStorage.setItem(key, JSON.stringify({ pick, own, onHour, next })); } catch {} };
  const list = () => (own ? [...rhythms, own] : rhythms);
  const find = name => root.querySelector(`[data-focus=${name}]`);
  const choose = find('choose'), form = find('own'), tiles = find('tiles'), go = find('go'), together = find('friend');

  function tile(rhythm, index) {
    const button = document.createElement('button');
    const [focus, rest] = rhythm, big = document.createElement('b'), small = document.createElement('span');
    button.className = 'rhythm';
    button.dataset.rhythm = index;
    big.textContent = focus || '∞';
    small.textContent = rest || t('countUp');
    button.setAttribute('aria-label', focus ? t('rhythmIs', focus, rest) : t('countUp'));
    button.setAttribute('aria-pressed', String(!withFriend && pick === index));
    button.append(big, small);
    return button;
  }
  function draw() {
    choose.hidden = Boolean(draft);
    form.hidden = !draft;
    if (draft) for (const [index, name] of ['focus', 'rest'].entries()) form.querySelector(`output[name=${name}]`).textContent = draft[index];
    const back = root.contains(document.activeElement) && document.activeElement.dataset.rhythm;
    tiles.replaceChildren(...list().map(tile));
    if (!own) {
      const add = document.createElement('button');
      add.className = 'rhythm rhythm-new';
      add.dataset.rhythm = OWN;
      add.textContent = '+';
      add.setAttribute('aria-label', t('ownRhythm'));
      tiles.append(add);
    }
    if (back) tiles.querySelector(`[data-rhythm="${back}"]`)?.focus();
    const rhythm = withFriend ? null : list()[pick];
    for (const [name, on, can] of [['onHour', onHour, rhythm && fitsHour(rhythm)], ['next', next, rhythm?.[0]]]) {
      const button = find(name);
      button.disabled = !can;
      button.setAttribute('aria-checked', String(Boolean(on && can)));
    }
    together.setAttribute('aria-pressed', String(withFriend));
    tick();
    resized();
  }
  // The times move on while the panel is open.
  function tick() {
    const now = Date.now(), rhythm = withFriend ? null : list()[pick];
    const end = withFriend ? friend.end : rhythm[0] ? stopAt(rhythm, now, onHour) : 0;
    const text = end ? t('startUntil', time(end)) : t('startNow');
    if (go.textContent !== text) go.textContent = text;
    if (friend) find('left').textContent = t('minutesLeft', Math.max(1, Math.ceil((friend.end - now) / 60_000)));
  }

  tiles.addEventListener('click', event => {
    const index = Number(event.target.closest('button')?.dataset.rhythm ?? NaN);
    if (Number.isNaN(index)) return;
    // Your own: + makes it, and a tap on the chosen one changes it.
    if (index === OWN && (!own || (pick === OWN && !withFriend))) draft = own ? [...own] : [40, 10];
    else { pick = index; withFriend = false; save(); }
    draw();
    if (draft) root.focus({ preventScroll: true });
  });
  find('onHour').addEventListener('click', () => { onHour = !onHour; save(); draw(); });
  find('next').addEventListener('click', () => { next = !next; save(); draw(); });
  together.addEventListener('click', () => { withFriend = true; draw(); });
  go.addEventListener('click', () => (withFriend ? join() : begin(list()[pick], onHour)));
  form.addEventListener('click', event => {
    const { step } = event.target.closest('button')?.dataset ?? {};
    if (!step) return;
    const index = step.startsWith('rest') ? 1 : 0, [least, most] = index ? restRange : focusRange;
    draft[index] = Math.min(most, Math.max(least, draft[index] + (step.endsWith('more') ? 5 : -5)));
    draw();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    own = draft;
    draft = null;
    pick = OWN;
    withFriend = false;
    save();
    draw();
    go.focus({ preventScroll: true });
  });
  find('back').addEventListener('click', () => { draft = null; draw(); });

  return {
    open() { draft = null; withFriend = Boolean(friend); draw(); },
    // friend: { name, end } while there is a focus to join, else null. Called all the time.
    keepUp(now) {
      friend = now;
      const name = friend ? t('withFriend', friend.name) : '';
      if (name !== shown) {
        shown = name;
        together.hidden = !friend;
        find('friend-name').textContent = name;
        if (!friend) withFriend = false;
        if (!root.hidden) draw();
      } else if (!root.hidden) tick();
    },
    draw,
    chosen: () => [list()[pick], onHour],
    // The rhythm for the next round, or null when it should not start by itself.
    again: () => (next && list()[pick][0] ? [list()[pick], onHour] : null),
  };
}
