// For the workflow: a signing key that only the trial versions trust.
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
writeFileSync(new URL('out/try-key.pem', import.meta.url), privateKey.export({ type: 'pkcs8', format: 'pem' }));
writeFileSync(new URL('try-key.h', import.meta.url), `#define UPDATE_KEY "${publicKey.export({ type: 'spki', format: 'der' }).subarray(-64).toString('hex')}"\n`);
