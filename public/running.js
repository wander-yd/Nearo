// What goes on behind other apps, each with a switch, and one button for all of it. Only in Nearo's Android app:
// everywhere else it all ends with the page. The menu shows what is on before you open it.
// parts: { name: { has(), on(), set(on), value?() } }, by the data-running of its row.
export function createRunning({ stage, parts }) {
  const door = stage.querySelector('#running-row'), icons = stage.querySelector('#running-now'), all = stage.querySelector('#running-off');
  const rows = [...stage.querySelectorAll('[data-running]')];
  const small = Object.fromEntries(rows.map(row => [row.dataset.running, icons.appendChild(row.querySelector('.i').cloneNode(true))]));
  const isOn = name => parts[name].has() && parts[name].on();
  function draw() {
    for (const row of rows) {
      const name = row.dataset.running, on = isOn(name), value = row.querySelector('.value');
      row.hidden = !parts[name].has();
      if (row.getAttribute('aria-checked') !== String(on)) row.setAttribute('aria-checked', String(on));
      small[name].toggleAttribute('hidden', !on);
      const words = parts[name].value?.() ?? '';
      if (value && value.textContent !== words) value.textContent = words;
    }
    all.disabled = !Object.keys(parts).some(isOn);
  }
  for (const row of rows) row.addEventListener('click', () => { parts[row.dataset.running].set(!isOn(row.dataset.running)); draw(); });
  all.addEventListener('click', () => {
    for (const name of Object.keys(parts)) if (isOn(name)) parts[name].set(false);
    draw();
  });
  door.hidden = false;
  return { draw };
}
