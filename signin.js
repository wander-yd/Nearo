// Signing in with a passkey (fingerprint, face or a phone) or with Google.
// This file checks who someone is; db.js knows which account that means.
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';

// Things handed to a browser that it must bring back soon, each usable once.
// They live in memory: after a restart the person just presses the button again.
const waiting = new Map();
const maxWaiting = 5000;
function remember(key, value, life) {
  const now = Date.now();
  for (const [old, entry] of waiting) if (entry.until < now) waiting.delete(old);
  while (waiting.size >= maxWaiting) waiting.delete(waiting.keys().next().value);
  waiting.set(key, { ...value, until: now + life });
}
function take(key, kind) {
  const entry = waiting.get(key);
  if (!entry || entry.kind !== kind) return null;
  waiting.delete(key);
  return entry.until > Date.now() ? entry : null;
}
const secret = () => randomBytes(32).toString('base64url');

// The address the browser used. Passkeys belong to its host name.
export function siteOf(request) {
  const proto = String(request.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() || 'http';
  const { host, hostname } = new URL(proto + '://' + request.headers.host);
  return { origin: proto + '://' + host, host: hostname };
}

// ---- Passkeys
const passkeyLife = 5 * 60_000;
// Nearo's Android app shows this site in a web view. There a passkey names the
// app by the certificate that signs it, instead of the site's address.
const appCertificate = 'D2A8CC57ED5B4436A660CB2F1C28014B9B2F154F01AE44868D63A2FADEBA6CC3';
const appOrigin = 'android:apk-key-hash:' + Buffer.from(appCertificate, 'hex').toString('base64url');

export async function passkeyToAdd(site, account, name, known) {
  const options = await generateRegistrationOptions({
    rpName: 'Nearo',
    rpID: site.host,
    userName: name || 'Nearo',
    userDisplayName: name || 'Nearo',
    userID: new TextEncoder().encode(account),
    attestationType: 'none',
    excludeCredentials: known,
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    timeout: passkeyLife,
  });
  remember(options.challenge, { kind: 'add passkey', account }, passkeyLife);
  return options;
}

// The new passkey to store, or null when the answer is not right.
export async function addedPasskey(site, account, response) {
  try {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge => take(challenge, 'add passkey')?.account === account,
      expectedOrigin: [site.origin, appOrigin],
      expectedRPID: site.host,
    });
    return verified ? registrationInfo.credential : null;
  } catch {
    return null;
  }
}

export async function passkeyToUse(site) {
  // No list of passkeys: the device offers the ones it has for this site.
  const options = await generateAuthenticationOptions({ rpID: site.host, userVerification: 'required', timeout: passkeyLife });
  remember(options.challenge, { kind: 'use passkey' }, passkeyLife);
  return options;
}

// How often the passkey says it was used, or null when the answer is not right.
export async function usedPasskey(site, response, passkey) {
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge => Boolean(take(challenge, 'use passkey')),
      expectedOrigin: [site.origin, appOrigin],
      expectedRPID: site.host,
      credential: passkey,
    });
    return verified ? authenticationInfo.newCounter : null;
  } catch {
    return null;
  }
}

// ---- Google. The page goes to Google and comes back to /google with a code,
// which this server trades for the person's identity.
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
const googlePage = process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const googleTokens = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
export const googleEnabled = Boolean(clientId && clientSecret);
const googleLife = 10 * 60_000;

// account is set when the person wants to add Google to the account they are in.
export function startGoogle(site, account) {
  const state = secret(), nonce = secret(), verifier = secret();
  const back = site.origin + '/google';
  remember(state, { kind: 'google', account, nonce, verifier, back }, googleLife);
  const url = new URL(googlePage);
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: back, response_type: 'code', scope: 'openid email', state, nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: url.href, state };
}

// { person: { sub, email }, account } or null.
export async function finishGoogle(code, state) {
  const started = take(state, 'google');
  if (!started) return null;
  const response = await fetch(googleTokens, {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: clientId, client_secret: clientSecret, redirect_uri: started.back,
      grant_type: 'authorization_code', code_verifier: started.verifier,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error('Google sign-in was refused:', response.status);
    return null;
  }
  // The token comes straight from Google over HTTPS, so its signature needs no check.
  let token;
  try { token = (await response.json()).id_token; } catch { return null; }
  const person = personIn(token, started.nonce);
  return person && { person, account: started.account };
}

// Who a token from Google is about, or null when it is not for this sign-in.
function personIn(token, nonce) {
  let claims;
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); } catch { return null; }
  const right = ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)
    && claims.aud === clientId && claims.exp * 1000 > Date.now() && claims.nonce === nonce
    && typeof claims.sub === 'string' && claims.sub;
  return right ? { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : '' } : null;
}

// ---- Google in the Android app: the phone's own list of accounts gives the app a token
// (android/…/SignIn.java). It comes through the app, so here the signature does need a check.
const googleKeys = process.env.GOOGLE_KEYS_URL || 'https://www.googleapis.com/oauth2/v3/certs';
let keys = [], keysAt = 0;
async function googleKey(id) {
  const find = () => keys.find(key => key.kid === id);
  // Google changes its keys now and then; a made-up id asks at most once a minute.
  if ((!find() || Date.now() - keysAt > 6 * 60 * 60_000) && Date.now() - keysAt > 60_000) {
    const response = await fetch(googleKeys, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Google keys: ' + response.status);
    keys = (await response.json()).keys;
    keysAt = Date.now();
  }
  return find();
}

export function startGoogleInApp(account) {
  const state = secret(), nonce = secret();
  remember(state, { kind: 'google app', account, nonce }, googleLife);
  return { client: clientId, nonce, state };
}

// { person: { sub, email }, account } or null.
export async function finishGoogleInApp(token, state) {
  const started = take(state, 'google app');
  if (!started) return null;
  const [head, body, signature] = token.split('.');
  let kind;
  try { kind = JSON.parse(Buffer.from(head, 'base64url')); } catch { return null; }
  if (kind?.alg !== 'RS256' || !signature) return null;
  const key = await googleKey(kind.kid);
  if (!key || !verify('RSA-SHA256', Buffer.from(head + '.' + body), createPublicKey({ key, format: 'jwk' }), Buffer.from(signature, 'base64url'))) return null;
  const person = personIn(token, started.nonce);
  return person && { person, account: started.account };
}

// A Google account nobody uses yet: the page asks what to do and brings the ticket back.
const ticketLife = 15 * 60_000;
export function holdGoogle(person) {
  const ticket = secret();
  remember(ticket, { kind: 'ticket', person }, ticketLife);
  return ticket;
}
export const heldGoogle = ticket => take(ticket, 'ticket')?.person ?? null;
