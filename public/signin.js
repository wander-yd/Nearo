// The browser's side of signing in: passkeys as the server's JSON, and which
// ways to sign in make sense on this device.
const toBytes = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
const toText = buffer => btoa(Array.from(new Uint8Array(buffer), byte => String.fromCharCode(byte)).join(''))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

const withBytes = list => list?.map(item => ({ ...item, id: toBytes(item.id) }));

export async function createPasskey(options) {
  const made = await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: toBytes(options.challenge),
      user: { ...options.user, id: toBytes(options.user.id) },
      excludeCredentials: withBytes(options.excludeCredentials),
    },
  });
  return answer(made, {
    attestationObject: toText(made.response.attestationObject),
    transports: made.response.getTransports?.() ?? [],
  });
}

export async function usePasskey(options) {
  const used = await navigator.credentials.get({
    publicKey: { ...options, challenge: toBytes(options.challenge), allowCredentials: withBytes(options.allowCredentials) },
  });
  const { authenticatorData, signature, userHandle } = used.response;
  return answer(used, {
    authenticatorData: toText(authenticatorData),
    signature: toText(signature),
    userHandle: userHandle ? toText(userHandle) : undefined,
  });
}

const answer = (made, response) => ({
  id: made.id, rawId: made.id, type: made.type, clientExtensionResults: {},
  response: { clientDataJSON: toText(made.response.clientDataJSON), ...response },
});

// Nearo's Android app shows the site in a web view: Google's page does not sign in
// there at all, and passkeys only work from the app's version 3.
const agent = navigator.userAgent;
const app = /NearoApp(?:\/(\d+))?/.exec(agent);
// From version 6 the app can scan a QR code and show the phone's Google accounts (android/…/SignIn.java).
export const askApp = window.nearoSignIn && (message => new Promise(resolve => {
  nearoSignIn.onmessage = event => resolve(event.data.split(' '));
  nearoSignIn.postMessage(message);
}));
export const googleFits = !app || Boolean(askApp);
export const passkeyFits = 'PublicKeyCredential' in window && (!app || Number(app[1]) >= 3);
// What the person knows it as on this device; ends the names of a few texts.
export const passkeyKind = /iPhone|iPad/.test(agent) ? 'Face' : /Android/.test(agent) ? 'Finger' : 'Any';

// Options are fetched before the button is pressed: iPhones only open the
// passkey sheet right after a tap. They last five minutes and work once.
export function ahead(load) {
  let next = null, at = 0;
  const prepare = () => {
    at = Date.now();
    next = load();
    next.catch(() => { next = null; });
  };
  return {
    prepare,
    take() {
      if (!next || Date.now() - at > 4 * 60_000) prepare();
      const options = next;
      next = null;
      return options;
    },
  };
}
