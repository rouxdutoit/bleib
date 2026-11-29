import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker, type Picker, type SlotScore } from '../src/picker.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// What the shipped static classifier guessed for these lines in the loop 4 journey: a dog as a health condition, the
// news as a medicine and 10k training as a course. The wallet must not keep those guesses (journey loop 4 P1-3).
const guesses: Record<string, SlotScore[]> = {
  'I have a dog called Juno.': [{ slot: 'health.condition', score: 0.58 }, { slot: 'schedule.availability', score: 0.03 }],
  'I read the news every morning.': [{ slot: 'health.medication', score: 0.98 }, { slot: 'work.rituals', score: 0.02 }],
  'I am training for a 10k run.': [{ slot: 'education.course', score: 0.93 }, { slot: 'activities.home_equipment', score: 0.61 }],
  'Ich trainiere für einen Halbmarathon.': [{ slot: 'education.course', score: 0.9 }],
  'I have a bad knee.': [{ slot: 'health.injury', score: 0.9 }],
};
const model: Picker = { needs: async () => [], memory: async text => guesses[text.trim()] ?? [] };
const passphrase = 'synthetic import slot wallet';
let root: string;
let wallet: Wallet;
let browser: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-import-slots-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => model);
  await picker.load();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker });
  await wallet.unlock(passphrase);
  browser = await wallet.connectBrowser(() => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

async function importLines(lines: string[]) {
  const preview = await wallet.guidedImportPreview(lines);
  await wallet.saveGuidedImport('ChatGPT', lines, lines.map((_, index) => ({ index })), preview.revision);
  return wallet.entries();
}
const slotOf = async (text: string) => (await wallet.entries()).find(entry => entry.title === text)?.slot;

it('slots imported lines by the same rules as Tell bleib and never guesses a health slot for an everyday line', async () => {
  await importLines(['I have a dog called Juno.', 'I read the news every morning.', 'I am training for a 10k run.',
    'Ich trainiere für einen Halbmarathon.', 'I have a bad knee.']);
  expect(await slotOf('I have a dog called Juno.')).toBe('unclassified');
  expect(await slotOf('I read the news every morning.')).toBe('unclassified');
  expect(await slotOf('I am training for a 10k run.')).toBe('activities.sport');
  expect(await slotOf('Ich trainiere für einen Halbmarathon.')).toBe('activities.sport');
  // A line bleib can't name stays Private, so the model's health guess may stand.
  expect(await slotOf('I have a bad knee.')).toBe('health.injury');
});

it('gives a memory told to bleib the same slot as the same line imported', async () => {
  for (const note of ['I have a dog called Juno.', 'I am training for a 10k run.']) {
    const first = await wallet.captureOwner(note);
    if (first.state === 'confirm_save') await wallet.captureOwner(note, first.ticket);
  }
  expect(await slotOf('I have a dog called Juno.')).toBe('unclassified');
  expect(await slotOf('I am training for a 10k run.')).toBe('activities.sport');
});

it('practises Spanish with the Spanish memory when 10k training is also kept, in English and German', async () => {
  await importLines(['I am training for a 10k run.', 'I am learning Spanish.']);
  const credential = browserCredential(browser, 'claude');
  const quiet = (request: string, language: 'en' | 'de') =>
    wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request, language });
  for (const [request, language] of [['Help me practise my Spanish', 'en'], ['Hilf mir, mein Spanisch zu üben.', 'de']] as const) {
    expect(await quiet(request, language)).toMatchObject({ state: 'suggested', pills: [{ detail: 'I am learning Spanish' }] });
  }
  expect(await quiet('Make me a 10k training plan', 'en')).toMatchObject({ state: 'suggested', pills: [{ detail: 'I am training for a 10k run' }] });
});
