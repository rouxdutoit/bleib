import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dgram from 'node:dgram';
import dns from 'node:dns';
import { expect, it, vi } from 'vitest';
import { LocalPicker, memorySlot, pickerAbstains, rankedNeeds } from '../src/picker.js';
import { provenNeed, learnChoices, type PickerLearning } from '../src/picker-learning.js';
import { isSlot, type Slot } from '../src/slots.js';

function tsv(name: string) {
  const [head, ...rows] = readFileSync(new URL(`./fixtures/picker/${name}.tsv`, import.meta.url), 'utf8')
    .trimEnd().split('\n').map(line => line.split('\t'));
  return rows.map(cols => Object.fromEntries(head!.map((key, index) => [key, cols[index]!])));
}

it('matches the spike on its held-out corpus while every JavaScript network API is blocked', async () => {
  let attempts = 0;
  const reject = () => { attempts++; throw new Error('Picker attempted to use the network.'); };
  const spies = [
    vi.spyOn(globalThis, 'fetch').mockImplementation(reject),
    vi.spyOn(http, 'request').mockImplementation(reject), vi.spyOn(http, 'get').mockImplementation(reject),
    vi.spyOn(https, 'request').mockImplementation(reject), vi.spyOn(https, 'get').mockImplementation(reject),
    vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(reject),
    vi.spyOn(tls, 'connect').mockImplementation(reject), vi.spyOn(dgram, 'createSocket').mockImplementation(reject),
    vi.spyOn(dns, 'lookup').mockImplementation(reject), vi.spyOn(dns.promises, 'lookup').mockImplementation(reject),
  ];
  let picker;
  try {
    const { openMiniLM } = await import('../src/minilm.js');
    picker = await openMiniLM();
    const gold = new Map(tsv('entry-labels').map(row => [row.id, row.slot]));
    const extras = tsv('held-out-entries');
    const vaults = { original: tsv('memories'), transfer: extras.filter(row => row.vault === 'transfer'),
      hero: extras.filter(row => row.vault === 'hero') };
    const rows = { original: tsv('drafts').filter(row => row.split === 'test'),
      transfer: tsv('held-out-drafts').filter(row => row.vault === 'transfer'),
      hero: tsv('held-out-drafts').filter(row => row.vault === 'hero') };
    let correctSlots = 0;
    for (const vault of ['original', 'transfer', 'hero'] as const) {
      const available = new Map<Slot, string | undefined>();
      for (const row of vaults[vault]) {
        const slot = await memorySlot(row.text!, picker);
        const expected = gold.get(row.id) ?? row.slot;
        if (slot === expected) correctSlots++;
        if (expected === '-') expect(slot).toBe('unclassified');
        if (isSlot(slot)) available.set(slot, available.has(slot) ? undefined : row.id);
      }
      const eligible = new Set([...available].filter(([, id]) => id).map(([slot]) => slot));
      const counts = { en: { correct: 0, wrong: 0, expected: 0 }, de: { correct: 0, wrong: 0, expected: 0 } };
      for (const row of rows[vault]) {
        const expected = row.relevant === '-' ? [] : row.relevant!.split(',');
        for (const lang of ['en', 'de'] as const) {
          const picks = pickerAbstains(row[lang]!) ? [] : rankedNeeds(await picker.needs(row[lang]!, lang), eligible);
          counts[lang].expected += expected.length;
          for (const pick of picks) counts[lang][expected.includes(available.get(pick.slot)!) ? 'correct' : 'wrong']++;
        }
      }
      const both = { correct: counts.en.correct + counts.de.correct, wrong: counts.en.wrong + counts.de.wrong,
        expected: counts.en.expected + counts.de.expected };
      if (vault === 'original') {
        expect(both).toEqual({ correct: 72, wrong: 17, expected: 120 });
        expect(counts).toEqual({ en: { correct: 37, wrong: 10, expected: 60 }, de: { correct: 35, wrong: 7, expected: 60 } });
      }
      if (vault === 'transfer') expect(both).toEqual({ correct: 16, wrong: 2, expected: 24 });
    }
    expect(correctSlots).toBeGreaterThanOrEqual(53);
    expect(attempts).toBe(0);
  } finally {
    await picker?.close();
    for (const spy of spies) spy.mockRestore();
  }
}, 30_000);

it('falls back while loading and after loading or scoring fails', async () => {
  const model = { needs: async () => [] };
  const ready = new LocalPicker(async () => model);
  expect(ready.ready()).toBeUndefined();
  await ready.load();
  expect(ready.ready()).toBe(model);
  ready.failed();
  expect(ready.ready()).toBeUndefined();
  const failed = new LocalPicker(async () => { throw new Error('Model failed to load'); });
  expect(failed.ready()).toBeUndefined();
  await failed.load();
  expect(failed.ready()).toBeUndefined();
});

it('requires evidence for each need and raises the minimum score after removals or dismissals', () => {
  const high = { slot: 'travel.seat', score: 0.96 } as const;
  const low = { ...high, score: 0.65 };
  const added = (observation: typeof high | typeof low) => [{ ...observation, choice: 'added' as const }];
  let learning: PickerLearning = {};
  for (let count = 0; count < 16; count++) learning = learnChoices(learning, added(high));
  expect(provenNeed(learning, high)).toBe(false);
  learning = learnChoices(learning, added(high));
  expect(provenNeed(learning, high)).toBe(true);
  expect(provenNeed(learning, low)).toBe(false);
  learning = learnChoices(learning, added(low));
  expect(provenNeed(learning, low)).toBe(true);
  learning = learnChoices(learning, [{ ...low, choice: 'removed' }]);
  expect(provenNeed(learning, low)).toBe(false);
  expect(provenNeed(learning, { ...high, slot: 'food.diet' })).toBe(false);
  learning = learnChoices(learning, [{ ...high, choice: 'dismissed' }]);
  expect(provenNeed(learning, high)).toBe(false);
});

it('keeps choices from rules out of model precision', () => {
  const detail = { slot: 'travel.seat', score: 0, choice: 'added' } as const;
  const learning = learnChoices({}, Array(20).fill(detail));
  expect(learning['travel.seat']?.[0]?.added).toBe(20);
  expect(provenNeed(learning, { ...detail, score: 0.99 })).toBe(false);
});
