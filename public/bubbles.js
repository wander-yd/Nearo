// The small bubbles by people's heads: an icon for what they are doing. The words show for a
// moment when it changes; after that a tap on the bubble or the person opens the card with them.
const WORDS_FOR = 5000, SMALL = 14;

// An emoji drawn small and shown larger, so that it has pixels like the room.
const drawn = new Map();
export function pixels(emoji) {
  if (drawn.has(emoji)) return drawn.get(emoji);
  if (emoji === '🐾') { // drawn here: a brown paw stands out on paper, and some devices have a blue one
    const paw = Object.assign(document.createElement('canvas'), { width: SMALL, height: SMALL }), at = paw.getContext('2d');
    for (const [colour, boxes] of [
      ['#4a3240', [[3, 0, 4, 5], [7, 0, 4, 5], [0, 3, 4, 5], [10, 3, 4, 5], [3, 6, 8, 7], [2, 8, 10, 5]]],
      ['#f0a48e', [[4, 1, 2, 3], [8, 1, 2, 3], [1, 4, 2, 3], [11, 4, 2, 3], [5, 7, 4, 2], [3, 9, 8, 3]]],
    ]) { at.fillStyle = colour; for (const box of boxes) at.fillRect(...box); }
    drawn.set(emoji, `url(${paw.toDataURL()})`);
    return drawn.get(emoji);
  }
  const [large, small] = [112, SMALL].map(size => Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true }));
  large.font = '92px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  large.textAlign = 'center';
  large.textBaseline = 'middle';
  large.fillText(emoji, 56, 62);
  small.imageSmoothingQuality = 'high';
  small.drawImage(large.canvas, 0, 0, SMALL, SMALL);
  const image = small.getImageData(0, 0, SMALL, SMALL);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 110 ? 255 : 0; // no soft edges
  small.putImageData(image, 0, 0);
  drawn.set(emoji, `url(${small.canvas.toDataURL()})`);
  return drawn.get(emoji);
}

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export function createBubbles(stage, people) {
  const bubbles = people.map(person => {
    const el = person.querySelector('.bubble'), hit = person.querySelector('.hit');
    const [icon, words, label, later] = ['emoji', 'words', 'label', 'later'].map(part => el.querySelector('.bubble-' + part));
    later.style.backgroundImage = pixels('🔕');
    el.addEventListener('click', event => { event.stopPropagation(); hit.click(); });
    return { person, el, hit, icon, words, label, later, said: '', until: 0, spot: -1 };
  });

  // emoji: nothing to show without one. words: their own. label: what a ready-made status is called.
  // later: they see reactions afterwards. brief: only for a moment, such as a sip.
  function say(index, { emoji = '', words = '', label = '', later = false, brief = false }) {
    const one = bubbles[index], now = Date.now(), said = emoji && emoji + words + label;
    if (!brief && one.said !== said) { one.said = said; one.until = now + WORDS_FOR; }
    if (one.icon.textContent !== emoji) {
      one.icon.textContent = emoji;
      one.icon.style.backgroundImage = emoji ? pixels(emoji) : '';
    }
    setText(one.words, words);
    setText(one.label, words ? '' : label);
    // 💬 is what words get when nobody picked an emoji. It says nothing, so the words stay instead.
    const wordy = emoji === '💬' && Boolean(words);
    one.el.classList.toggle('wordy', wordy);
    one.el.classList.toggle('talks', wordy || (!brief && now < one.until));
    one.later.hidden = !later;
    one.el.hidden = !emoji;
  }

  // Beside or above the head, never over something to tap (the fire is large enough to spare a corner), a person or the other bubble if there is another place.
  function place() {
    if (bubbles.every(({ el }) => !el.offsetWidth)) return;
    const home = stage.getBoundingClientRect(), bodies = bubbles.map(({ hit }) => hit.getBoundingClientRect());
    const taken = [...stage.querySelectorAll('[data-object]:not([data-object=fire]), #photo-new, #ask-pair')].map(el => el.getBoundingClientRect()).filter(box => box.width);
    const placed = bubbles.map(({ person, el }) => ({ at: person.getBoundingClientRect(), w: el.offsetWidth, h: el.offsetHeight }));
    bubbles.forEach((one, i) => {
      const { at, w, h } = placed[i], body = bodies[i];
      if (!w) return;
      const up = -h - 7, side = body.width * .42 + 9, low = body.height * .2 - h / 2;
      const spots = [['up', -w / 2, up], ['up', -10, up], ['up', 10 - w, up], ['up', -w * .28, up], ['up', -w * .72, up],
        ...[0, 14, 30].flatMap(down => [['right', side, low + down], ['left', -side - w, low + down]])];
      const wrong = [...taken, { left: bodies[1 - i].left + 6, right: bodies[1 - i].right - 6, top: bodies[1 - i].top + 2, bottom: bodies[1 - i].bottom - 6 }];
      const boxOf = ([, x, y], gap = 0) => ({ left: at.left + x - gap, right: at.left + x + w + gap, top: at.top + y - gap, bottom: at.top + y + h + gap });
      const cost = (spot, n) => {
        const box = boxOf(spot, 2), out = Math.max(0, home.left + 4 - box.left) + Math.max(0, box.right - home.right + 4);
        const over = wrong.reduce((sum, other) => { const area = overlap(box, other); return sum + area + (area && 300); }, 0);
        return over + out * 100 + n * 4 - (one.spot === n ? 40 : 0); // staying is better than jumping about
      };
      const costs = spots.map(cost);
      one.spot = costs.indexOf(Math.min(...costs));
      const best = spots[one.spot], [kind, x, y] = best;
      if (one.el.dataset.side !== kind) one.el.dataset.side = kind;
      one.el.style.setProperty('--tail', Math.round(-x - 5) + 'px');
      one.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      taken.push(boxOf(best));
    });
  }
  return { say, place };
}
