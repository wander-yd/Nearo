// What a test can tell about a part of a page that people look at and touch. It knows nothing about
// Nearo, so another project can copy it. It finds mistakes, not whether something looks good.

// Problems of what is visible inside `selector`, as readable lines. Nothing found: an empty list.
export const problems = (page, selector, { touch = 44, text = 12.5 } = {}) => page.evaluate(([selector, touch, text]) => {
  const root = document.querySelector(selector), found = [];
  const visible = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' "' + (el.getAttribute('aria-label') || el.textContent.trim() || JSON.stringify({ ...el.dataset })).slice(0, 24) + '"';
  const slides = el => { // it stands in a row that can be pushed sideways
    for (let box = el; box && box !== root; box = box.parentElement) if (/auto|scroll/.test(getComputedStyle(box).overflowX) && box.scrollWidth > box.clientWidth) return true;
    return false;
  };
  const say = (el, what) => found.push(name(el) + ': ' + what);

  for (const el of root.querySelectorAll('button, a[href], select, input:not([type=file], [type=hidden]), [role=button]:not(svg *)')) {
    if (!visible(el)) continue;
    // The label around a small box can be touched too.
    const boxes = [el, ...(el.labels ?? [])].map(each => each.getBoundingClientRect());
    const wide = Math.max(...boxes.map(box => box.width)), high = Math.max(...boxes.map(box => box.height));
    if (Math.round(wide) < touch || Math.round(high) < touch) say(el, `${Math.round(wide)} × ${Math.round(high)}, too small to touch (${touch})`);
    if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.textContent.trim() && !el.labels?.length && !el.title) say(el, 'has no name');
  }
  for (const el of [root, ...root.querySelectorAll('*:not(svg *)')]) {
    if (!visible(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.width && (box.left < -1 || box.right > innerWidth + 1) && !slides(el)) say(el, 'sticks out of the screen');
    if (el.matches('button') && el.scrollWidth > el.clientWidth + 1) say(el, 'its words do not fit');
    const own = [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.data.trim());
    if (own && parseFloat(getComputedStyle(el).fontSize) < text) say(el, getComputedStyle(el).fontSize + ', too small to read (' + text + 'px)');
  }
  return found;
}, [selector, touch, text]);
