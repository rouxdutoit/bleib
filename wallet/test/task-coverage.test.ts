import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { LocalPicker } from '../src/picker.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// The tasks the site dropped until they work (apply-extra "Task coverage gaps", 29 Nov): with the matching memory told,
// each must offer it, in English and German, from the authored task rules alone (no model scores).
const passphrase = 'synthetic task coverage wallet';
let root: string;
let wallet: Wallet;
let browser: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-task-coverage-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  const picker = new LocalPicker(async () => ({ needs: async () => [], memory: async () => [] }));
  await picker.load();
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000, picker });
  await wallet.unlock(passphrase);
  browser = await wallet.connectBrowser(() => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

async function tell(...notes: string[]) {
  for (const note of notes) {
    const first = await wallet.captureOwner(note);
    if (first.state === 'confirm_save') await wallet.captureOwner(note, first.ticket);
  }
}
async function offered(request: string, language: 'en' | 'de') {
  const reply = await wallet.quietBrowser({ action: 'quiet', credential: browserCredential(browser, 'claude'), site: 'claude', request, language });
  return reply.state === 'suggested' ? reply.pills.map(pill => 'detail' in pill ? pill.detail : 'Private') : [];
}

const memories = {
  en: { job: 'I work as a product designer.', run: 'I am training for a 10k run.', health: 'I have asthma.', home: 'I live in Munich.',
    sport: 'I play tennis.', luggage: 'I travel with carry-on only.', sister: 'My sister is called Mia.' },
  de: { job: 'Ich arbeite als Produktdesignerin.', run: 'Ich trainiere für einen 10-km-Lauf.', health: 'Ich habe Asthma.', home: 'Ich wohne in München.',
    sport: 'Ich spiele Tennis.', luggage: 'Ich reise nur mit Handgepäck.', sister: 'Meine Schwester heißt Mia.' },
};
const detail = (text: string) => text.replace(/[.!]$/u, '');

it.each(['en', 'de'] as const)('offers the told memory for each task the site dropped (%s)', async language => {
  const m = memories[language];
  const t = (en: string, de: string) => language === 'de' ? de : en;
  await tell(m.job, m.run, m.health, m.home, m.sport, m.luggage, m.sister);
  expect(await offered(t('Write a message to my team about the launch delay', 'Schreib eine Nachricht an mein Team über die Verschiebung des Launches'), language))
    .toEqual([detail(m.job)]);
  const shoes = await offered(t('Help me choose running shoes', 'Welche Laufschuhe soll ich kaufen?'), language);
  expect(shoes).toEqual(expect.arrayContaining([detail(m.run), detail(m.sport)]));
  expect(shoes).toHaveLength(2);
  expect(await offered(t('Make me a 10k training plan', 'Erstelle mir einen Trainingsplan für meinen 10-km-Lauf.'), language))
    .toEqual(expect.arrayContaining([detail(m.run), detail(m.sport), 'Private']));
  expect(await offered(t('Help me plan a day hike near me', 'Hilf mir, eine Tageswanderung in meiner Nähe zu planen.'), language))
    .toEqual(expect.arrayContaining(['Private', detail(m.run), detail(m.home)]));
  expect(await offered(t('What should I pack for a week in Lisbon?', 'Was soll ich für eine Woche in Lissabon einpacken?'), language))
    .toEqual([detail(m.luggage)]);
  expect(await offered(t('What should I do this weekend?', 'Was kann ich am Wochenende machen?'), language))
    .toEqual(expect.arrayContaining([detail(m.home), detail(m.run), detail(m.sport)]));
  expect(await offered(t('What should I get my sister for her birthday?', 'Was soll ich meiner Schwester zum Geburtstag schenken?'), language))
    .toEqual(['Private']);
});

it.each(['en', 'de'] as const)('keeps a coding rule and a running memory out of a cover letter (%s)', async language => {
  const m = memories[language];
  await tell(m.job, m.run);
  await wallet.saveWorkingRule(language === 'de' ? 'Nutze TypeScript im strikten Modus für jeden Code.' : 'Use TypeScript strict mode for all code.', { target: 'all' });
  const letter = language === 'de' ? 'Hilf mir beim Anschreiben für diese Stelle' : 'Help me write a cover letter for this job';
  expect(await offered(letter, language)).toEqual([detail(m.job)]);
  // The same rule still joins a draft about code.
  const code = language === 'de' ? 'Schreib eine Funktion, die die Tests repariert' : 'Write a function that fixes the failing tests';
  expect((await offered(code, language)).some(item => /TypeScript/u.test(item ?? ''))).toBe(true);
});

// Loop 5 journey P2-6, P2-7: a gift uses what the person told bleib about the person it is for; German breakfast and
// coffee tasks, and German tasks with the verb at the end, ask as English ones do.
it.each(['en', 'de'] as const)('gifts use what you told bleib about the person, and everyday food tasks ask (%s)', async language => {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  await tell(t('My partner loves board games.', 'Mein Partner liebt Brettspiele.'), t('My sister loves climbing.', 'Meine Schwester mag Klettern.'),
    t('I drink oat flat whites.', 'Ich trinke Kaffee mit Hafermilch.'), t('I am vegetarian.', 'Ich esse vegetarisch.'));
  for (const gift of language === 'de'
    ? ['Was soll ich meinem Partner zum Geburtstag schenken?', 'Geschenkideen für meinen Partner', 'Such mir ein Geschenk für meinen Partner']
    : ['What should I get my partner for her birthday?', 'Gift ideas for my partner', 'Suggest a present for my partner', 'Help me find a gift for my partner']) {
    expect(await offered(gift, language), gift).toEqual(['Private']);
  }
  expect(await offered(t('Gift ideas for my sister', 'Geschenkideen für meine Schwester'), language)).toEqual(['Private']);
  const coffee = detail(t('I drink oat flat whites.', 'Ich trinke Kaffee mit Hafermilch.'));
  const diet = detail(t('I am vegetarian.', 'Ich esse vegetarisch.'));
  expect(await offered(t('Suggest a breakfast for tomorrow.', 'Schlag mir ein Frühstück für morgen vor.'), language)).toEqual(expect.arrayContaining([coffee, diet]));
  expect(await offered(t('Where can I get a good coffee in Lisbon?', 'Wo bekomme ich in Lissabon einen guten Kaffee?'), language)).toEqual([coffee]);
  expect(await offered(t('Can you recommend cafés in Hamburg?', 'Kannst du mir Cafés in Hamburg empfehlen?'), language)).toEqual(expect.arrayContaining([coffee, diet]));
});
