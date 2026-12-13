import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../site/public/', import.meta.url);

// Serve only the checked-in assets at the real RP origin, including its response policy.
export async function serveKey(context, prepare = async () => {}) {
  const rules = await readFile(new URL('_headers', root), 'utf8');
  const headers = Object.fromEntries([...rules.matchAll(/^  ([\w-]+): (.+)$/gmu)].map(([, name, value]) => [name, value]));
  assert.match(headers['Content-Security-Policy'], /connect-src 'none'/u);
  await context.route('https://bleib.dev/key/**', async route => {
    const file = new URL(route.request().url()).pathname.slice(5) || 'index.html';
    const type = { 'index.html': 'text/html', 'key.js': 'text/javascript', 'key.css': 'text/css' }[file];
    if (!type) return route.abort();
    if (file === 'key.js') await prepare(route.request().frame().page());
    await route.fulfill({ contentType: type, headers, body: await readFile(new URL('key/' + file, root)) });
  });
}

// CDP scopes authenticators to a single target. Carry the synthetic signing key
// across popups. CDP cannot export its HMAC secret, so the manager fixture
// provides a repeatable test PRF for cross-target unlocks.
export async function virtualManager(context, { prfAtCreate = true, native = false } = {}) {
  const calls = [];
  const credentials = [];
  await serveKey(context, async page => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'usb', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
      ...prfAtCreate ? { hasPrf: true } : { hasHmacSecret: true },
    } });
    for (const credential of credentials) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
    cdp.on('WebAuthn.credentialAdded', ({ credential }) => credentials.push(credential));
  });
  await context.exposeBinding('recordKeyCall', (_, call) => { calls.push(call); });
  await context.addInitScript(native => {
    if (location.origin !== 'https://bleib.dev' || location.pathname !== '/key/') return;
    for (const operation of ['create', 'get']) {
      const run = navigator.credentials[operation].bind(navigator.credentials);
      navigator.credentials[operation] = async options => {
        const key = options.publicKey;
        const credential = await run(options);
        const prf = credential.getClientExtensionResults().prf;
        const salt = key.extensions.prf.eval.first;
        const box = document.querySelector('body > svg').getBoundingClientRect();
        const centred = Math.abs(box.left + box.right - innerWidth) <= 1 && Math.abs(box.top + box.bottom - innerHeight) <= 1;
        await window.recordKeyCall({ centred, empty: document.body.innerText.trim() === '', operation, hints: key.hints, rp: key.rp, rpId: key.rpId,
          user: key.user?.displayName, attachment: key.authenticatorSelection?.authenticatorAttachment,
          prf: salt.byteLength, output: prf?.results?.first?.byteLength });
        if (!native && (operation === 'get' || prf?.results?.first)) {
          const first = await crypto.subtle.digest('SHA-256', salt);
          new Uint8Array(prf?.results?.first).fill(0);
          Object.defineProperty(credential, 'getClientExtensionResults', { configurable: true, value: () => ({ prf: { results: { first } } }) });
        }
        return credential;
      };
    }
  }, native);
  return { calls, credentials };
}
