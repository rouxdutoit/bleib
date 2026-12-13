import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { automaticSafe } from '../src/browser-automatic.js';
import { browserCredential } from '../src/browser-memory.js';
import type { Entry } from '../src/domain.js';
import { formatMemory } from '../src/memory.js';
import { LocalPicker, templateSlot } from '../src/picker.js';
import type { Slot } from '../src/slots.js';
import { prepareKit, Store } from '../src/store.js';
import { WalletCore } from '../src/wallet-core.js';

const passphrase = 'synthetic review wallet';
const site = 'claude';
const account = 'a'.repeat(32);
const timestamp = new Date().toISOString();
const picker = new LocalPicker(async () => ({ needs: async () => [] }));
const sentences = process.env.BLEIB_REVIEW_SENTENCES ?? new URL('./fixtures/browser-automatic-review.txt', import.meta.url);
const controls = new Map<string, { slot: Slot; request: string; language?: 'de' }>([
  ['I prefer a friendly tone.', { slot: 'format.tone', request: 'Draft a work email for my client in my usual tone.' }],
  ['Ich bevorzuge Stichpunkte in Antworten.', { slot: 'format.layout', request: 'Schreib eine Mail an meine Kundin in meinem üblichen Antwortformat.', language: 'de' }],
  ['I prefer aisle seats.', { slot: 'travel.seat', request: 'Plan a flight to Lisbon' }],
  ['Ich bevorzuge Fensterplätze.', { slot: 'travel.seat', request: 'Plane einen Flug nach Porto', language: 'de' }],
  ['I like oat milk in coffee.', { slot: 'food.drink', request: 'Plan breakfast' }],
  ['Ich mag Hafermilch im Kaffee.', { slot: 'food.drink', request: 'Plane ein Frühstück', language: 'de' }],
  ['I like my coffee strong.', { slot: 'food.drink', request: 'Plan breakfast' }],
  ['I prefer short answers.', { slot: 'format.length', request: 'Draft a work email using my usual reply length.' }],
  ['I run on Sundays.', { slot: 'activities.sport', request: 'Make a training plan' }],
  ['I use British English.', { slot: 'format.language', request: 'Help me learn German' }],
  ['I am vegetarian.', { slot: 'food.diet', request: 'Plan dinner' }],
  ['I live in Porto.', { slot: 'location.home', request: 'Plan my weekend' }],
  ['My home is in Porto.', { slot: 'location.home', request: 'Plan my weekend' }],
  ['Mein Zuhause ist in Hamburg.', { slot: 'location.home', request: 'Plane mein Wochenende', language: 'de' }],
  ['I work remotely from Porto.', { slot: 'location.office', request: 'Find things to do near my office in Porto' }],
  ['I have a brother.', { slot: 'people.sibling', request: 'Suggest a gift for my brother' }],
  ['Ich habe zwei Kinder (5 und 8).', { slot: 'people.child', request: 'Such ein Geschenk für mein Kind', language: 'de' }],
  ['I work with Node.js.', { slot: 'work.stack', request: 'Write a cover letter for a developer job' }],
  ["I'm free after 6:30pm on weekdays.", { slot: 'schedule.availability', request: 'When am I free for a call?' }],
  ['I prefer quiet hotel rooms.', { slot: 'travel.room', request: 'Find a hotel room in Lisbon' }],
  ['I prefer small pull requests.', { slot: 'work.review', request: 'Review my pull request' }],
  ['I have 25 minutes to cook.', { slot: 'food.cook_time', request: 'Suggest a quick dinner recipe' }],
]);
const places = [
  'I live in Porto.', 'My home is in Porto.', 'Mein Zuhause ist in Hamburg.', 'My home is Porto.', 'Home is Porto.', 'Mein Zuhause ist Hamburg.',
  'I commute from Potsdam to Berlin.', 'I work remotely from Porto.',
];
const addenda = [
  ...places, 'I prefer a friendly tone.', 'Ich bevorzuge Stichpunkte in Antworten.', 'I am vegetarian.', 'Ich esse nur glutenfrei.', 'I keep kosher.', 'I only eat halal.',
  'I like green tea because of my early shifts.', 'Ich mag Kaffee, weil ich morgens Zeit habe.',
  'I am a software engineer at Example Company.', 'I like spicy food for personal reasons.', 'I have a brother.', 'Ich habe zwei Kinder (5 und 8).',
  'I work with Node.js.', "I'm free after 6:30pm on weekdays.",
  'I prefer quiet hotel rooms.', 'I prefer small pull requests.', 'I have 25 minutes to cook.',
];
const missingSlot = 'unclassified';
const actual = (automatic: readonly number[], pill: { index: number; privateDetail?: true }) =>
  automatic.includes(pill.index) ? 'automatic' : pill.privateDetail ? 'Private' : 'pill';

it('offers every reviewed sentence as automatic, Add or Private on a real wallet path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-browser-review-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const store = await Store.unlock(home, passphrase);
  const unused = async () => { throw new Error('Unexpected platform operation'); };
  const wallet = new WalletCore(home, { unlock: async () => store, verify: unused, recoveryKit: unused }, {
    idleMs: 60 * 60_000, picker, kindScopedBrowserAutomatic: true, browserAutomaticDefault: true, acknowledgeBrowserWrites: true,
  });
  const credential = browserCredential('synthetic review account', site);
  const results: string[] = [];
  try {
    await picker.load();
    await wallet.unlock(passphrase);
    await wallet.browserCredentialFor(site, credential, account);
    const reviewed = (await readFile(sentences, 'utf8')).trimEnd().split('\n').map(line => line.split(' | ', 2) as [string, string]);
    const cases = [...reviewed, ...addenda.map(body => ['added', body] as const)];
    for (const [index, [review, body]] of cases.entries()) {
      const positive = controls.get(body);
      // Exercise the real slot and unclassified legacy values without forcing unrelated facts into travel.seat.
      const id = '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0');
      const slot = templateSlot(body) ?? missingSlot;
      const manual = places.includes(body) && !positive || Boolean(positive && slot.startsWith('people.'));
      const automatic = Boolean(positive) && !manual;
      if (positive) expect(slot, body).toBe(positive.slot);
      const entry = { id, kind: 'preferences', title: body, sensitive: false, slot, version: 1 } satisfies Partial<Entry>;
      expect.soft(automaticSafe(entry, body), body).toBe(automatic);
      expect.soft(automaticSafe({ kind: entry.kind, slot: missingSlot }, body), body).toBe(automatic);
      const saved = await store.putEntry(entry, formatMemory(body, {}, { ...entry, updated: timestamp, created: timestamp }));
      await store.commit({ entries: [saved] });
      const test = {
        action: 'quiet', credential, site, defaultAutomatic: true, language: positive?.language ?? 'en',
        request: positive?.request ?? (slot === 'location.home' ? 'Plan my weekend' : slot === 'food.diet' ? 'Plan dinner' : 'Plan a flight to Lisbon'),
      } as const;
      const offer = await wallet.quietBrowser(test);
      if (positive || manual) expect.soft(offer.state, body).toBe('suggested');
      if (offer.state !== 'suggested') {
        results.push([review, offer.state, body].join(' | '));
        store.entries.delete(id);
        continue;
      }
      expect(offer.pills, body).toHaveLength(1);
      const [pill] = offer.pills;
      const result = actual(offer.automaticIndices, pill!);
      if (automatic) expect.soft(result, body).toBe('automatic');
      else expect.soft(result, body).not.toBe('automatic');
      if (manual) expect.soft(result, body).toBe('pill');
      if (review === 'PRIV' && !body.includes('condition for booking')) expect.soft(result, body).toBe('Private');
      const pick = { action: 'pick', credential, site, ticket: offer.ticket } as const;
      if (manual) {
        expect(await wallet.pickBrowser({ ...pick, include: [0], mode: 'automatic' })).toMatchObject({ state: 'stale' });
        expect(await wallet.pickBrowser({ ...pick, include: [0], mode: 'once' })).toMatchObject({ state: 'released', content: expect.stringContaining(body) });
      } else {
        await wallet.pickBrowser({ ...pick, include: [], mode: 'cancel' });
      }
      results.push([review, result, body].join(' | '));
      store.entries.delete(id);
    }
    const id = '00000000-0000-4000-8000-000000000999';
    const title = 'I like spicy food.';
    const entry = { id, title, kind: 'preferences', sensitive: false, slot: 'food.cuisine', version: 1 } as const;
    const saved = await store.putEntry(entry, formatMemory(title, {}, { ...entry, updated: timestamp, created: timestamp }));
    await store.commit({ entries: [saved] });
    const offer = await wallet.quietBrowser({ action: 'quiet', credential, site, request: 'Plan dinner', defaultAutomatic: true });
    expect(offer).toMatchObject({ state: 'suggested', automaticIndices: [0] });
    if (offer.state !== 'suggested') throw new Error(offer.state);
    // Classification metadata can change while a ticket is open without changing the saved text's version.
    await store.commit({ entries: [{ ...saved, slot: 'location.office' }] });
    await expect(wallet.pickBrowser({ action: 'pick', credential, site, ticket: offer.ticket, include: [0], mode: 'automatic' }))
      .resolves.toEqual({ state: 'stale' });
    const output = process.env.BLEIB_REVIEW_RESULTS;
    if (output) await writeFile(output, results.join('\n') + '\n');
  } finally {
    await wallet.lock();
    await rm(root, { force: true, recursive: true });
  }
}, 60_000);

it('checks closed facts against the stored slot and uses kind for unclassified memories', () => {
  const kind = 'preferences';
  expect(automaticSafe({ kind }, 'I like spicy food.')).toBe(true);
  expect(automaticSafe({ kind, slot: missingSlot }, 'I prefer short answers.')).toBe(true);
  expect(automaticSafe({ kind, slot: 'food.drink' }, 'I like spicy food.')).toBe(false);
  expect(automaticSafe({ kind: 'finances' }, 'I like spicy food.')).toBe(false);
  expect(automaticSafe({ kind, slot: templateSlot('I am vegetarian.') }, 'I am vegetarian.')).toBe(true);
});
