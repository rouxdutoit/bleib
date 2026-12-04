const signupPath = '/api/early-access';
const confirmPath = signupPath + '/confirm';
const addressPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
const tokenPattern = /^[A-Za-z0-9_-]{40,1400}$/u;
const confirmationLifetime = 24 * 60 * 60 * 1000;
const maxBody = 2048;
export const signupPolicy = 'early-access-v2';
type Language = 'en' | 'de';
type Pending = { email: string; lang: Language; createdAt: string };
export type Confirmed = Pending & { confirmedAt: string; policyVersion: typeof signupPolicy };
type Ports = {
  key: string;
  now: () => number;
  allowed: (request: Request) => Promise<boolean>;
  send: (signup: Pending, link: string) => Promise<void>;
  read: (id: string) => Promise<Confirmed | undefined>;
  save: (id: string, signup: Confirmed) => Promise<void>;
};

const bytes = (value: string) => new TextEncoder().encode(value);
export const hex = (digest: ArrayBuffer) => [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
export const hash = (value: string) => crypto.subtle.digest('SHA-256', bytes(value));
const encode = (buffer: Uint8Array) => btoa(String.fromCharCode(...buffer)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
const addressId = async (email: string) => hex(await hash(email));

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' };
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && addressPattern.test(value);
}

async function body(request: Request) {
  const format = request.headers.get('Content-Type')?.split(';')[0];
  if (format !== 'application/json' && format !== 'application/x-www-form-urlencoded') throw new Error();
  const reader = request.body?.getReader();
  if (!reader) throw new Error();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) throw new Error();
      text += decoder.decode(value, { stream: true });
    }
  } finally { void reader.cancel().catch(() => {}); }
  text += decoder.decode();
  if (format === 'application/x-www-form-urlencoded') return Object.fromEntries(new URLSearchParams(text));
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
  return parsed as Record<string, unknown>;
}

async function signingKey(secret: string) {
  if (secret.length < 32) throw new Error('The confirmation key is missing.');
  return crypto.subtle.importKey('raw', await hash(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(pending: Pending, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = bytes(JSON.stringify({ ...pending, policyVersion: signupPolicy }));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await signingKey(secret), clear));
  const token = new Uint8Array(iv.length + ciphertext.length);
  token.set(iv);
  token.set(ciphertext, iv.length);
  return encode(token);
}

async function open(token: unknown, secret: string, now: number): Promise<Pending | undefined> {
  if (typeof token !== 'string' || !tokenPattern.test(token)) return;
  try {
    const data = decode(token);
    const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, await signingKey(secret), data.slice(12));
    const { email, lang, createdAt, policyVersion } = JSON.parse(new TextDecoder().decode(clear));
    const age = now - Date.parse(createdAt);
    if (policyVersion === signupPolicy && validEmail(email) && (lang === 'en' || lang === 'de') &&
        age >= 0 && age < confirmationLifetime) return { email, lang, createdAt };
  } catch { /* Invalid and expired links share an error. */ }
}

function page(copy: string, lang: Language, status: number, token?: string) {
  const consent = lang === 'de' ? {
    purpose: 'Ruan du Toit darf mir von bleib eine E-Mail zum Start senden. Die Einwilligung ist freiwillig.',
    withdrawal: 'Du kannst deine Einwilligung jederzeit widerrufen.',
    privacy: 'Datenschutzhinweise zur Startmail', path: '/de/datenschutz/#early-access', action: 'Startmail abonnieren',
  } : {
    purpose: 'I agree that Ruan du Toit may send me one email from bleib about the launch. This choice is optional.',
    withdrawal: 'You can withdraw your consent at any time.',
    privacy: 'Launch email privacy notice', path: '/privacy/#early-access', action: 'Subscribe to the Launch Email',
  };
  const form = token ? `<p>${consent.purpose} ${consent.withdrawal} <a href="${consent.path}">${consent.privacy}</a></p><form method="post" action="${confirmPath}"><input type="hidden" name="token" value="${token}"><button type="submit">${consent.action}</button></form>` : '';
  return new Response(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${copy} · bleib</title><main><h1>${copy}</h1>${form}</main></html>`, {
    status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" },
  });
}

async function confirm(request: Request, token: unknown, ports: Ports) {
  const now = ports.now();
  const pending = await open(token, ports.key, now);
  if (!pending) return page('Confirmation link invalid or expired · Bestätigungslink ungültig oder abgelaufen', 'en', 400);
  const de = pending.lang === 'de';
  if (request.method === 'GET') return page(de ? 'Anmeldung für die Startmail bestätigen' : 'Confirm your launch email signup',
    pending.lang, 200, token as string);
  const id = await addressId(pending.email);
  if (!await ports.read(id)) await ports.save(id, { ...pending, confirmedAt: new Date(now).toISOString(), policyVersion: signupPolicy });
  return page(de ? 'Deine Anmeldung ist bestätigt.' : 'Your signup is confirmed.', pending.lang, 200);
}

export async function handleSignup(request: Request, ports: Ports) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/u, '');
  if (path !== signupPath && path !== confirmPath) return;
  try {
    if (!await ports.allowed(request)) return json({ ok: false, error: 'rate_limited' }, 429);
    if (path === confirmPath && request.method === 'GET') return await confirm(request, url.searchParams.get('token'), ports);
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: path === confirmPath ? 'GET, POST' : 'POST' } });
    const data = await body(request).catch(() => null);
    if (!data) return json({ ok: false, error: 'bad_request' }, 400);
    if (path === confirmPath) return await confirm(request, data.token, ports);
    if (data.company) return json({ ok: true });
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : undefined;
    if (!validEmail(email)) return json({ ok: false, error: 'invalid_email' }, 400);
    const pending: Pending = { email, lang: data.lang === 'de' ? 'de' : 'en', createdAt: new Date(ports.now()).toISOString() };
    if (!await ports.read(await addressId(email))) {
      const token = await seal(pending, ports.key);
      await ports.send(pending, `https://bleib.dev${confirmPath}?token=${token}`);
    }
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'unavailable' }, 503);
  }
}
