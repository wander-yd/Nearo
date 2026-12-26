// The key with which a reading app sends books to this account. It is shown once, when it is made.
export function setupReadingKey({ byId, api, t, ensureAccount, dayName }) {
  const list = byId('reading-keys'), fresh = byId('reading-new'), input = byId('reading-key'), make = byId('reading-make'), status = byId('reading-status');
  const say = text => { status.textContent = text; };
  const show = key => {
    input.value = key;
    fresh.hidden = !key;
  };
  const ask = async (path, options) => {
    const response = await api('/api/me/reading-keys' + path, options);
    if (!response.ok) throw new Error(response.status);
    return response.status === 204 ? null : response.json();
  };
  const load = async () => {
    const { keys } = await ask('');
    make.hidden = keys.length > 0;
    list.replaceChildren(...keys.map(({ id, added }) => {
      const item = document.createElement('li'), name = document.createElement('span'), cancel = document.createElement('button');
      name.textContent = t('readingOn', dayName(added));
      cancel.className = 'subtle';
      cancel.textContent = t('readingCancel');
      cancel.addEventListener('click', () => {
        if (confirm(t('readingCancelAsk'))) attempt(async () => {
          await ask('/' + id, { method: 'DELETE' });
          show('');
          await load();
        });
      });
      item.append(name, cancel);
      return item;
    }));
  };
  const attempt = async work => {
    say('');
    make.disabled = true;
    try { await work(); } catch (error) { say(t(error.key ?? 'accountError')); }
    make.disabled = false;
  };
  byId('reading-row').addEventListener('click', () => {
    show('');
    list.replaceChildren();
    make.hidden = true;
    attempt(async () => {
      await ensureAccount();
      await load();
    });
  });
  make.addEventListener('click', () => attempt(async () => {
    show((await ask('', { method: 'POST' })).key);
    await load();
  }));
  byId('reading-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      say(t('copyDone'));
    } catch { input.select(); } // to copy by hand
  });
}
