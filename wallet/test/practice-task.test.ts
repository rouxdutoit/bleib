import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// The import's practice task comes from the person's own memories (LOOPFIX 6, finding 11): of the candidate tasks the
// bleib window offers, the wallet picks the first that bleib's own quiet path would answer with something to add.
const passphrase = 'synthetic practice task wallet';
const dinner = { text: 'What should I cook tonight?', language: 'en' as const };
const flight = { text: 'Plan a flight.', language: 'en' as const };
const kochen = { text: 'Was soll ich heute Abend kochen?', language: 'de' as const };
let root: string;
let wallet: Wallet;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-practice-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!, passphrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 });
  await wallet.unlock(passphrase);
});
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

async function importLines(lines: string[]) {
  const preview = await wallet.guidedImportPreview(lines);
  await wallet.saveGuidedImport('ChatGPT', lines, lines.map((_, index) => ({ index })), preview.revision);
}

it('passes over a task nothing fits and picks the first one bleib would add to', async () => {
  await importLines(['I prefer window seats.']);
  expect(await wallet.practiceTask([dinner, flight])).toEqual({ index: 1 });
});

it('keeps the first task when the person’s memories fit it, in German too', async () => {
  await importLines(['Ich esse vegetarisch.']);
  expect(await wallet.practiceTask([dinner, flight])).toEqual({ index: 0 });
  expect(await wallet.practiceTask([kochen])).toEqual({ index: 0 });
});

it('never picks a task that would only offer something Private, and says when none fits', async () => {
  await importLines(['I have asthma.']);
  expect(await wallet.practiceTask([dinner, flight])).toEqual({ index: -1 });
});
