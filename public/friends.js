// The list of friends from the café, in the settings: taking someone off it, blocking and unblocking.
// People become friends at the café itself (cafe/app.js), where both agree.
export function setupFriends({ byId, api, t }) {
  const list = byId('friends-list'), barred = byId('friends-blocked'), status = byId('friends-status');
  const attempt = async work => {
    status.textContent = '';
    try { await work(); } catch { status.textContent = t('accountError'); }
  };
  const ask = async (path, method = 'GET') => {
    const response = await api('/api/' + path, { method });
    if (!response.ok) throw new Error(response.status);
    return response.status === 204 ? null : response.json();
  };
  const row = (name, ...buttons) => {
    const item = document.createElement('li'), who = document.createElement('span');
    who.textContent = name || t('friend');
    who.translate = false;
    item.append(who, ...buttons);
    return item;
  };
  // question: asked first, because it cannot be taken back alone.
  const button = (label, name, question, path, method) => {
    const el = document.createElement('button');
    el.className = 'subtle';
    el.textContent = label;
    el.ariaLabel = label + ' · ' + (name || t('friend'));
    el.addEventListener('click', () => {
      if (question && !confirm(question)) return;
      attempt(async () => { await ask(path, method); await load(); });
    });
    return el;
  };
  const load = async () => {
    const { friends, blocked } = await ask('friends');
    list.replaceChildren(...friends.map(({ id, name }) => row(name,
      button(t('friendRemove'), name, t('friendRemoveSure'), 'friends/' + id, 'DELETE'),
      button(t('friendBlock'), name, t('friendBlockSure'), 'blocks/' + id, 'PUT'))));
    barred.replaceChildren(...blocked.map(({ id, name }) => row(name, button(t('friendUnblock'), name, '', 'blocks/' + id, 'DELETE'))));
    byId('friends-none').hidden = friends.length > 0;
    byId('friends-barred').hidden = !blocked.length;
  };
  byId('friends-row').addEventListener('click', () => {
    list.replaceChildren();
    barred.replaceChildren();
    byId('friends-none').hidden = byId('friends-barred').hidden = true;
    attempt(load);
  });
}
