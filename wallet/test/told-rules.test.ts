import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserCredential } from '../src/browser-memory.js';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';
import { toldRule } from '../src/rule-learning.js';
import { ruleFitsTask } from '../src/working-rules.js';

const typescript = 'When I ask for code, always use TypeScript.';
let root: string;
let wallet: Wallet;
let browser: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-told-rules-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const passphrase = 'synthetic told rules wallet';
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
  browser = await wallet.connectBrowser(() => true);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

it('recognises instructions told to bleib as rules and leaves facts about the person as memories', () => {
  for (const sentence of [typescript, 'Always answer in British English.', 'Never use emojis.', 'Please keep answers short.',
    'Don’t use bullet points.', 'Use metric units.', 'Antworte immer auf Deutsch.', 'Wenn ich nach Code frage, nutze TypeScript.',
    'If I ask for an email, sign it with Roux.']) {
    expect(toldRule(sentence), sentence).toBe(sentence);
  }
  for (const sentence of ['I prefer short answers.', 'I have hay fever.', 'My sister is called Mia.', 'Ich trinke Kaffee mit Hafermilch.',
    'When I travel, I prefer aisle seats.', 'Use my password hunter2 for the test account.', 'Always use https://example.com.',
    'Can you use TypeScript?', 'Use TypeScript. I like it.', 'Use my notes.', 'Always use sk-proj-4f9Qa8sJd7Lk2mN5pQ8rT1vW3xY6zB9cD2eF.']) {
    expect(toldRule(sentence), sentence).toBeUndefined();
  }
});

it('offers a rule only where the task fits: code rules on code tasks, never on a cover letter', () => {
  expect(ruleFitsTask(typescript, 'Write a function that parses ISO dates')).toBe(true);
  expect(ruleFitsTask(typescript, 'Fix this bug in my React component')).toBe(true);
  expect(ruleFitsTask(typescript, 'Write me a cover letter for a product design job')).toBe(false);
  expect(ruleFitsTask('Always use TypeScript.', 'Draft an email to my landlord')).toBe(false);
  expect(ruleFitsTask('Wenn ich nach Code frage, nutze TypeScript.', 'Schreib mir eine Funktion, die Daten sortiert')).toBe(true);
  expect(ruleFitsTask('Wenn ich nach Code frage, nutze TypeScript.', 'Schreib ein Anschreiben für diese Stelle')).toBe(false);
  expect(ruleFitsTask('If I ask for an email, sign it with Roux.', 'Write an email to my landlord')).toBe(true);
  expect(ruleFitsTask('If I ask for an email, sign it with Roux.', 'Write me a cover letter')).toBe(false);
  expect(ruleFitsTask('Always answer in British English.', 'Write me a cover letter')).toBe(true);
});

it('saves a told rule as a working rule for every tool, with skills export, and offers it only on a fitting task', async () => {
  const saved = await wallet.captureOwner(typescript);
  expect(saved).toMatchObject({ state: 'saved', kind: 'working-rules', rule: true });
  expect(await wallet.captureOwner(typescript)).toMatchObject({ state: 'duplicate' });
  expect(await wallet.exportableWorkingRules()).toEqual([typescript]);
  const credential = browserCredential(browser, 'claude');
  const offer = (request: string) => wallet.quietBrowser({ action: 'quiet', credential, site: 'claude', request, language: 'en' });
  const rule = typescript.replace(/\.$/u, '');
  const details = (shown: Awaited<ReturnType<typeof offer>>) => shown.state === 'suggested' ? shown.pills.map(pill => pill.detail) : [];
  expect(details(await offer('Write me a cover letter for a product design job'))).not.toContain(rule);
  expect(details(await offer('Write a function that parses ISO dates'))).toContain(rule);
});
