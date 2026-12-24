// The music app on the phone, YouTube Music for example. Only Nearo's Android app, from version 4 on, gives
// the page nearoMusic: it presses the buttons that headphones have and tells whether anything plays, never what.
export function createPhoneMusic(link = globalThis.nearoMusic) {
  if (!link) return null;
  let planned = '', told = () => {};
  const send = what => link.postMessage(what);
  link.onmessage = ({ data }) => told(data === 'playing');
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send('ask'); });
  return {
    // heard: called with whether something plays, Nearo's own sounds included.
    listen(heard) { told = heard; send('ask'); },
    ask: () => send('ask'),
    press: send, // 'play', 'pause', 'next' or 'previous'
    // When the music stops by itself, [[from, to], ...]: the phone keeps to it while the page sleeps.
    plan(rests) {
      const plan = 'rests ' + JSON.stringify(rests);
      if (plan !== planned) send(planned = plan);
    },
  };
}
