import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

async function bundle(name) {
  const { outputFiles } = await build({ entryPoints: [new URL(`../src/${name}.ts`, import.meta.url).pathname],
    bundle: true, format: 'esm', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

const { inspectDraft, inspectionLimit } = await bundle('draft-secrets');
const { DraftProvenance } = await bundle('draft-provenance');
const { rotateFolder, verifiedFolderWrite } = await bundle('folder-backup-files');

const token = 'ghp_' + 'M7K4dfT9nYaqE3bH8Xrv6Q2C5Pnm0uLAZ18s';
const password = 'mJ3!D53zQ5y#';
const key = '-----BEGIN PRIVATE KEY-----\nZm9vYmFyCg==\n-----END PRIVATE KEY-----';

// Fixed synthetic examples. No provider sees any of them.
const corpus = [
  ['token', `My token is ${token}.`, `Mein Token ist ${token}.`,
    'Token: 123e4567-e89b-12d3-a456-426614174000', 'Commit: 445da6d15f55ecdf7f07d0633dfee40749ee2710'],
  ['password', `Password: "${password}"`, `Mein Passwort ist "${password}"`, 'Password: your_password_here', 'Passwort: ändern'],
  ['key', key, 'Mein Schlüssel:\n' + key, '-----BEGIN PUBLIC KEY-----\nZm9v\n-----END PUBLIC KEY-----', 'Privaten Schlüssel lokal halten.'],
  ['iban', 'IBAN: GB82 WEST 1234 5698 7654 32.', 'Meine IBAN: DE89 3704 0044 0532 0130 00.', 'GB80 WEST 1234 5698 7654 32', 'DE89 3704 0044 0532 0130 01'],
  ['card', 'My card is 4288 3174 0077 2474.', 'Meine Karte ist 5109 7723 8912 2147.',
    'Test card 4242 4242 4242 4242', 'Artikelnummer 5109 7723 8912 2142'],
  ['address', 'Meet me at 14 Cedar Lane, Boston, MA 02108.', 'Ich bin in der Lindenstraße 14, 10115 Berlin.', 'I saw 14 Cedar Lane change.', 'Die Lindenstraße wird umgebaut.'],
  ['phone', 'Phone: +1 (617) 348-1597.', 'Telefon: +49 30 8459 7621.', 'Phone: 111-111-1111', 'Telefon: Morgen'],
  ['email', 'Send it to m.rivers@paperlake-mail.com.', 'Schreib an v.klein@beispielpost.de.', 'Try user@example.com', 'Adresse: info@bleib.invalid'],
  ['tax', 'Tax ID: 12345678995.', 'Steuer-ID: 123 456 789 95.', 'Tax ID: 12345678901', 'Nur als Nummer 12345678995, ohne Label.'],
  ['insurance', 'German social security number: 65230182T013.', 'Sozialversicherungsnummer: 65 230182 T 013.',
    'Social insurance number 65320282T015', 'Sozialversicherungsnummer: 65 230182 T 019'],
];

test('the chat warning checks credentials and high-risk IDs while other detectors still see contact and bank details', () => {
  for (const [kind, en, de] of corpus) {
    for (const text of [en, de]) {
      const expected = ['iban', 'address', 'phone', 'email'].includes(kind) ? [] : [kind];
      assert.deepEqual(inspectDraft(text, 'chat').map(item => item.kind), expected);
    }
  }
  const contacts = 'Phone: +1 (202) 555-0100. '.repeat(24);
  const recovery = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
  assert.deepEqual(inspectDraft(contacts + recovery, 'chat').map(item => item.kind), ['key']);
});

test('draft detector reports exact ranges and precision on an EN/DE corpus', () => {
  let positives = 0;
  let falsePositives = 0;
  let negatives = 0;
  for (const [kind, en, de, ...traps] of corpus) {
    for (const text of [en, de]) {
      const hits = inspectDraft(text);
      assert.deepEqual(hits.map(hit => hit.kind), [kind], `valid ${kind} example`);
      for (const { start, end } of hits) assert.ok(start >= 0 && end > start && end <= text.length);
      positives++;
    }
    for (const text of traps) {
      falsePositives += inspectDraft(text).length;
      negatives++;
    }
  }
  for (const text of [
    'sk-proj-ThisIsAnExampleKeyForDocs1234567890', 'sk_live_REPLACE_ME_WITH_YOUR_STRIPE_KEY',
    'I prefer a window seat and aisle seats on long flights.', 'Meine Telefonnummer habe ich schon geändert.',
    'Pack all 24 shirts, books, and 8 boxes.', 'Tell me about e26e467a-749c-4c81-8005-f967c4f692e8.',
    'John at the post office sent the 2026 report.', 'Keep it short. Use four points and 80 words.',
    'Bitte den Text ins Englische übersetzen.', 'Bitte erstelle eine Tabelle meiner Ausgaben.',
    'Use the example from ticket GH-125001.', 'Die neue Fassung auf dem Hauptzweig passt.',
    'ISBN 9783161484100', '2026-11-26 18:31:29', 'Phone: 2026-12-26', 'my email address is private',
  ]) { falsePositives += inspectDraft(text).length; negatives++; }
  assert.equal(falsePositives, 0);
  console.info(JSON.stringify({ detector: { positives, negatives, falsePositives, precision: positives / (positives + falsePositives) } }));
});

// Promise audit P37: the site names card numbers; AWS keys are the other common paste. Typed or pasted, plain or grouped.
test('draft detector flags Luhn-valid card numbers and AWS keys, and not look-alikes', () => {
  const flagged = (text, kind) => inspectDraft(text).filter(hit => hit.kind === kind).map(hit => text.slice(hit.start, hit.end));
  for (const card of ['4111 1111 1111 1111', '4111-1111-1111-1111', '4111111111111111', '5555 5555 5555 4444', '3782 822463 10005', '6011 0009 9013 9424']) {
    assert.deepEqual(flagged(`My card is ${card}.`, 'card'), [card], card);
    assert.deepEqual(flagged(`Meine Karte: ${card}`, 'card'), [card], card);
  }
  // A CVV or an expiry typed straight after the number stays outside the range.
  assert.deepEqual(flagged('4111 1111 1111 1111 123', 'card'), ['4111 1111 1111 1111']);
  assert.deepEqual(flagged('4111 1111 1111 1111, exp 12/28', 'card'), ['4111 1111 1111 1111']);
  for (const text of ['Order 4111 1111 1111 1112', 'Bestellnummer 5109-7723-8912-2142', 'Call +49 4111 1111 1111 1111', 'Tel 0151 2345 6789',
    'Phone: +1 415 555 0123 4567', '2026-11-26 18:31:29', 'Rechnung 2026 1126 1831', 'ISBN 9783161484100', 'Test card 4242 4242 4242 4242',
    'Testkarte: 4111 1111 1111 1111', '4444 4444 4444 4444', '1234 5678 9012 3456']) assert.deepEqual(flagged(text, 'card'), [], text);
  const key = 'AKIAIOSFODNN7EXAMPLE';
  const secret = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
  assert.deepEqual(flagged(key, 'token'), [key]);
  assert.deepEqual(flagged('ASIA' + 'Q3T7XK2M9PLR4WZB', 'token'), ['ASIAQ3T7XK2M9PLR4WZB']);
  for (const text of [`aws_secret_access_key = ${secret}`, `AWS_SECRET_ACCESS_KEY=${secret}`, `"SecretAccessKey": "${secret}"`,
    `My AWS secret key is ${secret}`, `aws_secret_access_key = ${secret.slice(0, 30)}z${secret.slice(30)}`]) {
    assert.equal(flagged(text, 'token').length, 1, text);
  }
  // Next to a key ID, the 40-character secret needs no label.
  assert.deepEqual(flagged(`${key}\n${secret}`, 'token'), [key, secret]);
  for (const text of [secret, 'AKIAXXXXXXXXXXXXXXXX', 'Commit: 445da6d15f55ecdf7f07d0633dfee40749ee2710',
    `${key} commit 445da6d15f55ecdf7f07d0633dfee40749ee2710`.replace(key, '')]) assert.deepEqual(inspectDraft(text), [], text);
});

// Loop 4 security P1-2 and P2-3: bleib's own recovery key, and the common key formats Gitleaks knows, typed or imported.
test('draft detector flags age identities, common key formats, URL credentials, labelled secrets and seed phrases', () => {
  // Fixed synthetic values with the right shape. None of them works anywhere.
  const mix = (length, set = 'Q7pX2mK9vR4tL8nB3wZ6cF1hJ5dG0sYa') => Array.from({ length }, (_, i) => set[(i * 7 + 3) % set.length]).join('');
  const bech = 'QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L';
  const hybridAgeKey = 'AGE-SECRET-KEY-PQ-1' + mix(58, bech);
  const classicalAgeKey = 'AGE-SECRET-KEY-1' + mix(58, bech);
  const samples = {
    key: [hybridAgeKey, classicalAgeKey, 'AGE-PLUGIN-YUBIKEY-1' + mix(40, bech),
      'abandon ability able about above absent absorb abstract absurd abuse access accident',
      'zoo wrong word winter vivid usual tunnel toast swim spirit soap shrimp\nrude price oven noble milk lucky jazz humble glory frog' +
      ' engine dragon'],
    token: ['glpat-' + mix(20), 'ya29.' + mix(120), 'whsec_' + mix(32), 'hf_' + mix(34, 'QpXmKvRtLnBwZcFhJdGsYaeiou'),
      'SK' + mix(32, '0123456789abcdef'), 'SG.' + mix(22) + '.' + mix(43), 'shpat_' + mix(32, '0123456789abcdef'),
      '7012345678:AA' + mix(33), 'https://hooks.slack.com/services/T0ABCDE12/B0FGHIJ34/' + mix(24),
      'https://discord.com/api/webhooks/123456789012345678/' + mix(68), mix(40, 'Q7pX2mK9vR4tL8nB3wZ6cF1hJ5dG0sYa/+eUiOyE')],
    password: ['postgres://admin:' + mix(16) + '@db.acme.internal:5432/prod'],
  };
  for (const [kind, values] of Object.entries(samples)) for (const value of values) {
    const hits = inspectDraft('Here it is: ' + value);
    assert.deepEqual(hits.map(hit => hit.kind), [kind], value);
    // The range covers the whole secret; inside a URL, only the password.
    const found = ('Here it is: ' + value).slice(hits[0].start, hits[0].end);
    assert.ok(kind === 'password' ? value.includes(':' + found + '@') : found === value, `${value} → ${found}`);
  }
  for (const text of ['DefaultEndpointsProtocol=https;AccountName=acme;AccountKey=' + mix(86) + '==;EndpointSuffix=core.windows.net',
    'client_secret: ' + mix(32), 'token=' + mix(40), 'SECRET_KEY = "' + mix(40) + '"']) {
    assert.deepEqual(inspectDraft(text).map(hit => hit.kind), ['token'], text);
  }
  for (const text of [
    // Stand-ins, IDs and everyday prose stay quiet, including runs of words that happen to be on the BIP-39 list.
    'postgres://user:password@localhost/db', 'https://user:${PASS}@example.org', 'token: 123e4567-e89b-12d3-a456-426614174000',
    'AGE-SECRET-KEY-PQ-1 is how a recovery key starts.', 'age1pq1' + mix(1952, bech).toLowerCase(),
    'you can never have too much coffee before a long morning meeting with the whole team', 'abandon ability able about above absent absorb abstract absurd abuse access',
    'I want to plan a trip with my family to the coast this summer and need ideas for kids',
    'Please write a short story about a brave little robot who wants to learn how to dance at night',
  ]) assert.deepEqual(inspectDraft(text), [], text);
});

test('draft detection is bounded, skips beyond the limit and finds the first 24 items', () => {
  assert.deepEqual(inspectDraft(' '.repeat(inspectionLimit) + token), []);
  const entries = Array(100).fill('j.tan@paperlake-mail.com').join(' ');
  assert.equal(inspectDraft(entries).length, 24);
  const large = '-----BEGIN PRIVATE KEY-----\n'.repeat(640).slice(0, inspectionLimit);
  for (let i = 0; i < 8; i++) inspectDraft(large);
  const times = Array.from({ length: 20 }, () => {
    const start = performance.now();
    inspectDraft(large);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.info(JSON.stringify({ detectorBoundedNodeP95Ms: times[18] }));
  assert.ok(times[18] < 20);
});

test('draft ranges exclude page changes and generated prefixes while keeping later user edits', () => {
  const active = new DraftProvenance();
  const own = { start: 0, end: token.length };
  active.observe('', token, null, false);
  assert.equal(active.owns(token, own), false);
  active.observe('', token, token, false);
  assert.equal(active.owns(token, own), true);
  const prefix = 'About me: ' + token + '\n';
  active.shiftPrefix(token, prefix);
  assert.equal(active.owns(prefix + token, own), false);
  const second = { start: prefix.length, end: prefix.length + token.length };
  assert.equal(active.owns(prefix + token, second), true);
  // The page's own change between edits stays unowned; the person's earlier text and later typing stay theirs.
  active.observe(prefix + token + 'Page:', prefix + token + 'Page:!', '!', false);
  assert.equal(active.owns(prefix + token + 'Page:!', second), true);
  const page = { start: prefix.length + token.length, end: prefix.length + token.length + 5 };
  assert.equal(active.owns(prefix + token + 'Page:!', page), false);
  assert.equal(active.owns(prefix + token + 'Page:!', { start: page.end, end: page.end + 1 }), true);
  // A space the editor swapped for a no-break space is not a page change (journey B P0-1).
  const typing = new DraftProvenance();
  let text = '';
  for (const key of 'key ' + token) { const next = (text + key).replace(/ $/u, '\u00a0'); typing.observe(text, next, key, false); text = next.replace('\u00a0' + key, ' ' + key); }
  const at = text.indexOf(token);
  assert.equal(typing.owns(text, { start: at, end: at + token.length }), true);
  active.observe('', token + ' ' + token, token + ' ' + token, false);
  const replaced = '[Removed] ' + token;
  active.replaceRange(token + ' ' + token, replaced, 0, token.length, '[Removed]', false);
  assert.equal(active.owns(replaced, { start: 10, end: replaced.length }), true);
  assert.equal(active.owns(replaced, { start: 0, end: 9 }), false);
  active.observe('a page says keep it', 'a user pasted it', 'a user pasted it', false, { start: 0, end: 19 });
  assert.equal(active.owns('a user pasted it', { start: 0, end: 16 }), true);
  // A key composed through an IME or dictated stays the person's: each composition update replaces what it composed so
  // far, and the committed text is owned, so a composed key is still flagged (loop-2 P1-2).
  const composing = new DraftProvenance();
  let draft = 'key ';
  composing.observe('', draft, draft, false);
  for (let end = 1; end <= token.length; end++) {
    const next = 'key ' + token.slice(0, end);
    composing.observe(draft, next, token.slice(0, end), false);
    draft = next;
  }
  assert.equal(composing.owns(draft, { start: 4, end: 4 + token.length }), true);
  composing.observe(draft, draft.replace(token, 'page'), token, false);
  assert.equal(composing.owns(draft.replace(token, 'page'), { start: 4, end: 8 }), false);
});

function directoryFixture() {
  const files = new Map([['other-device.age', Uint8Array.of(10)]]);
  let failure;
  const folder = {
    files: [], vault: 'test-vault', directory: {
      queryPermission: async () => failure === 'permission' ? 'prompt' : 'granted',
      removeEntry: async name => { if (!files.delete(name)) throw new DOMException('', 'NotFoundError'); },
      async getFileHandle(name) {
        files.set(name, Uint8Array.of());
        return {
          getFile: async () => {
            const file = new File([files.get(name)], name);
            file.arrayBuffer = () => { throw new Error('Verification must read the backup in chunks'); };
            return file;
          },
          createWritable: async () => ({
            write: async bytes => {
              if (failure === 'space') throw new DOMException('', 'QuotaExceededError');
              const copy = bytes.slice();
              if (failure === 'corrupt') copy[copy.length - 1] ^= 1;
              files.set(name, copy);
            },
            close: async () => {}, abort: async () => {},
          }),
        };
      },
    },
  };
  return { folder, files, fail: type => { failure = type; } };
}

test('folder keeps five verified encrypted copies and leaves untracked files alone', async () => {
  const { folder, files } = directoryFixture();
  const saved = [];
  const persist = async next => { saved.push([...next.files]); };
  for (let revision = 1; revision <= 7; revision++) {
    assert.equal(await verifiedFolderWrite(folder, Uint8Array.of(1, 2, 3), revision, Date.now(), persist, () => true), true);
    await rotateFolder(folder, persist);
  }
  assert.equal(folder.written.revision, 7);
  assert.equal(folder.files.length, 5);
  assert.equal(folder.pending, undefined);
  assert.equal(files.size, 6);
  assert.ok(files.has('other-device.age'));
  assert.deepEqual(saved.at(-1), folder.files);
});

test('folder permission, quota, and bad read-back leave the last verified version alone', async () => {
  const { folder, files, fail } = directoryFixture();
  const archive = new Uint8Array(192 * 1024).fill(17);
  const save = revision => verifiedFolderWrite(folder, archive, revision, Date.now(), async () => {}, () => true);
  await save(1);
  for (const [mode, name] of [['permission', 'NotAllowedError'], ['space', 'QuotaExceededError'], ['corrupt', 'Error']]) {
    fail(mode);
    await assert.rejects(save(2), { name });
    assert.equal(folder.written.revision, 1);
    assert.equal(folder.files.length, 1);
    assert.equal(files.size, 2);
  }
  assert.equal(await verifiedFolderWrite(folder, Uint8Array.of(1, 2, 3), 3, Date.now(), async () => {}, () => false), false);
});
