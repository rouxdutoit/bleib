import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleSignup, signupPolicy } from './signup.ts';

test('an address becomes eligible for launch mail only after confirmation', async () => {
  const rows = new Map(), mail = [];
  let now = Date.parse('2026-12-03T10:00:00Z');
  let writes = 0;
  const ports = {
    key: 'synthetic-mail-signing-secret-not-a-real-key',
    allowed: async () => true,
    now: () => now,
    send: async (signup, link) => mail.push({ signup, link }),
    read: async id => rows.get(id),
    save: async (id, signup) => { writes++; rows.set(id, signup); },
  };
  const submit = (email, lang = 'de') => handleSignup(new Request('https://bleib.dev/api/early-access', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, lang }),
  }), ports);
  const confirm = url => handleSignup(new Request(url.origin + url.pathname, {
    method: 'POST', body: new URLSearchParams({ token: url.searchParams.get('token') }),
  }), ports);

  assert.equal((await submit('Person@fixture.test')).status, 200);
  assert.equal(rows.size, 0);
  assert.equal(mail[0].signup.email, 'person@fixture.test');
  assert.equal(mail[0].link.includes('fixture.test'), false);
  const url = new URL(mail[0].link);
  const german = await (await handleSignup(new Request(url), ports)).text();
  assert.match(german, /<html lang="de">/u);
  assert.match(german, /Ruan du Toit.+eine E-Mail zum Start.+widerrufen/u);
  assert.match(german, /\/de\/datenschutz\/#early-access/u);
  assert.equal(rows.size, 0);
  assert.equal((await confirm(url)).status, 200);
  assert.equal((await confirm(url)).status, 200);
  assert.equal(writes, 1);
  assert.equal(rows.size, 1);
  assert.equal([...rows.values()][0].policyVersion, signupPolicy);
  assert.equal([...rows.values()][0].confirmedAt, new Date(now).toISOString());

  assert.equal((await submit('other@fixture.test', 'en')).status, 200);
  const english = await (await handleSignup(new Request(mail.at(-1).link), ports)).text();
  assert.match(english, /Ruan du Toit.+one email.+withdraw your consent/u);
  assert.match(english, /\/privacy\/#early-access/u);
  now += 86_400_000;
  assert.equal((await confirm(new URL(mail.at(-1).link))).status, 400);
  assert.equal(rows.size, 1);
});
