// Bunny pull-zone middleware. Run before cache so form submissions always reach the script.
import * as BunnySDK from 'npm:@bunny.net/edgescript-sdk@0.13.0';
import process from 'node:process';
import { handleSignup, hash, hex, signupPolicy, type Confirmed } from './signup.ts';

const storage = 'https://storage.bunnycdn.com/bleib-signups/';
const counters = new Map<string, { count: number; expires: number }>();

function prune(now = Date.now()) {
  for (const [key, entry] of counters) if (entry.expires <= now) counters.delete(key);
}
try { setInterval(prune, 30_000); } catch { /* Requests also prune expired counters. */ }

async function allowed(request: Request) {
  // The pull zone must supply this header from the actual connection and strip any incoming copy.
  const ip = request.headers.get('X-Real-IP');
  if (!ip || ip.length > 45 || !process.env.SIGNUPS_CONFIRMATION_KEY) return false;
  const key = hex(await hash(`${process.env.SIGNUPS_CONFIRMATION_KEY}\0rate\0${ip}`)).slice(0, 16);
  const now = Date.now();
  prune(now);
  const entry = counters.get(key);
  if (entry) return ++entry.count <= 5;
  counters.set(key, { count: 1, expires: (Math.floor(now / 60_000) + 1) * 60_000 });
  return true;
}

async function stored(id: string, signup?: Confirmed) {
  const key = process.env.SIGNUPS_STORAGE_KEY;
  if (!key) throw new Error('Signup storage is unavailable.');
  const response = await fetch(storage + id + '.json', signup ? {
    method: 'PUT', headers: { AccessKey: key, 'Content-Type': 'application/octet-stream' }, body: JSON.stringify(signup),
  } : { headers: { AccessKey: key } });
  if (!signup && response.status === 404) return undefined;
  if (!response.ok) throw new Error('Signup storage is unavailable.');
  if (signup) return undefined;
  const row = await response.json() as Partial<Confirmed>;
  return row.policyVersion === signupPolicy && typeof row.confirmedAt === 'string' ? row as Confirmed : undefined;
}

BunnySDK.net.http.servePullZone().onClientRequest(async ctx =>
  await handleSignup(ctx.request, {
    key: process.env.SIGNUPS_CONFIRMATION_KEY ?? '',
    now: Date.now,
    allowed,
    read: id => stored(id),
    async save(id, signup) { await stored(id, signup); },
    async send(signup, link) {
      // The configured transactional mail relay accepts authenticated JSON. Deployment supplies its reviewed processor.
      const endpoint = process.env.SIGNUPS_MAIL_URL;
      const token = process.env.SIGNUPS_MAIL_TOKEN;
      if (!endpoint || !token || new URL(endpoint).protocol !== 'https:') throw new Error('Confirmation mail is unavailable.');
      const response = await fetch(endpoint, { method: 'POST', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: signup.email, language: signup.lang, confirmationUrl: link }) });
      if (!response.ok) throw new Error('Confirmation mail is unavailable.');
    },
  }) ?? ctx.request);
