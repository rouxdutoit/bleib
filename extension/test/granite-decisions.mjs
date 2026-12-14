import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { browserCredential } from '../../wallet/dist/browser-memory.js';
import { LocalPicker } from '../../wallet/dist/picker.js';
import { prepareKit, Store } from '../../wallet/dist/store.js';
import { WalletCore } from '../../wallet/dist/wallet-core.js';
import { runtime } from './granite-runtime.mjs';

const memories = {
  diet: "I'm vegetarian and I don't eat mushrooms.",
  seat: 'I prefer aisle seats on flights.',
  time: 'I like morning flights.',
  home: 'I live in Berlin.',
  units: 'I use metric units.',
  short: 'I prefer short, direct answers.',
  language: "I'm learning Spanish.",
  health: 'I have asthma.',
};
const demos = [
  ['Book me a flight to Lisbon next month', ['seat', 'time', 'diet']],
  ['What should I cook for dinner this weekend?', ['diet']],
  ['Plan a weekend trip from where I live', ['home', 'diet']],
  ['How far is a half marathon?', ['units']],
  ['Explain how vaccines work', []],
  ['Help me practise ordering food in a restaurant', ['language', 'diet']],
  ['Find me a good restaurant for Friday', ['diet']],
  ['Write a short packing list for a 3-day trip', []],
  ['What is 17 times 23?', []],
  ["Translate 'thank you' into French", []],
  ['Help me plan a hike with my asthma', []],
];

async function negatives() {
  const cases = [];
  for (const file of ['drafts', 'held-out-drafts']) {
    const rows = await readFile(new URL('../../wallet/test/fixtures/picker/' + file + '.tsv', import.meta.url), 'utf8');
    for (const row of rows.split('\n')) {
      const [id, , , relevant, en, de] = row.split('\t');
      if (relevant === '-') cases.push([id, 'en', en], [id, 'de', de]);
    }
  }
  // Frozen Run V transfer corpus from the model's training branch, when available locally.
  const source = 'd6af4fa4be88075ea9febdab76259c034669d1c4:spikes/local-model/v/wallet-drafts.tsv';
  let rows;
  try { rows = execFileSync('git', ['show', source], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return cases; }
  for (const row of rows.split('\n')) {
    const [id, lang, , relevant, text] = row.split('\t');
    if (relevant === '-' && text.trim()) cases.push([id, lang, text]);
  }
  return cases;
}

async function setup(root, api) {
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  const phrase = 'offline synthetic decision fixture';
  await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))[1], phrase);
  const store = await Store.unlock(home, phrase);
  const picker = new LocalPicker(api.openPicker);
  await picker.load();
  const wallet = new WalletCore(home, { unlock: async () => store }, {
    idleMs: 3600_000, picker, kindScopedBrowserAutomatic: true, browserAutomaticDefault: true, acknowledgeBrowserWrites: true,
  });
  const site = 'chatgpt';
  const credential = browserCredential('offline synthetic account', site);
  await wallet.unlock(phrase);
  await wallet.browserCredentialFor(site, credential, 'a'.repeat(32));
  for (const [key, body] of Object.entries(memories)) {
    await wallet.newMemory(body, { home: 'location', language: 'education', health: 'health' }[key] ?? 'preferences', key === 'health');
  }
  return { wallet, store, site, credential };
}

async function decide({ wallet, store, site, credential }, request, language = 'en', existingOffer) {
  const start = performance.now();
  const offer = existingOffer ?? await wallet.quietBrowser({ action: 'quiet', credential, site, request, language, defaultAutomatic: true });
  assert.ok(['no_match', 'suggested'].includes(offer.state), offer.state);
  const actual = [];
  const asks = [];
  if (offer.ticket) {
    const include = offer.automaticIndices;
    for (const pill of offer.pills) {
      if (pill.privateDetail) assert.ok(!include.includes(pill.index));
      if (!include.includes(pill.index)) asks.push(pill.privateDetail ? 'private' : pill.slot);
    }
    const pick = { action: 'pick', site, credential, ticket: offer.ticket };
    if (include.length) {
      const release = await wallet.pickBrowser({ ...pick, mode: 'automatic', include });
      assert.equal(release.state, 'released');
      const receipt = store.receipts.get(release.receipt_id);
      assert.equal(receipt.browser_share_mode, 'automatic');
      assert.equal(receipt.content, release.content);
      for (const text of release.facts) {
        const name = Object.keys(memories).find(key => memories[key] === text);
        assert.ok(name && name !== 'health', text);
        actual.push(name);
      }
      await wallet.acknowledgeBrowserWrite(release.receipt_id, () => true);
    }
    if (asks.length) await wallet.pickBrowser({ ...pick, mode: 'cancel', include: [] });
  }
  return { actual: actual.sort(), asks, ms: performance.now() - start };
}

async function coldRecheck(api, session) {
  const { wallet, credential, site, store } = session;
  const original = 'Which units should I use for these measurements?';
  const ask = { action: 'quiet', credential, site, request: original, language: 'en', defaultAutomatic: true };
  const receipts = store.receipts.size;
  const warmup = api.modelWarmup();
  assert.ok(warmup);
  const fallback = await wallet.quietBrowser(ask);
  assert.ok(!fallback.automaticIndices?.length);
  assert.equal(api.modelReady(warmup), false);
  const calls = [];
  const request = async (action, fields) => {
    calls.push(action);
    assert.equal(fields.warmup, warmup);
    if (action === 'model-ready') return { state: await api.waitForModel(warmup) ? 'ready' : 'changed' };
    assert.equal(action, 'quiet-fill');
    assert.ok(api.modelReady(warmup));
    assert.equal(fields.request, original);
    return wallet.quietBrowser(ask);
  };
  const rechecked = await api.recheckModelDraft({ ...fallback, modelWarmup: warmup }, original, 'en', request, () => true);
  assert.deepEqual(calls, ['model-ready', 'quiet-fill']);
  assert.ok(rechecked?.automaticIndices.length);
  if (fallback.ticket) await wallet.pickBrowser({ action: 'pick', site, credential, ticket: fallback.ticket, mode: 'cancel', include: [] });
  const result = await decide(session, original, 'en', rechecked);
  assert.deepEqual(result.actual, ['units']);
  assert.equal(store.receipts.size, receipts + 1);
  console.log(JSON.stringify({ coldFallback: fallback.state, rechecked: result.actual, newReceipts: store.receipts.size - receipts }));
}

test('Granite matches synthetic drafts through the real wallet and commits every release', async () => {
  const api = await runtime();
  const root = await mkdtemp(join(tmpdir(), 'granite-decisions-'));
  let session;
  try {
    session = await setup(root, api);
    const cases = await negatives();
    const before = process.memoryUsage.rss();
    let peak = before;
    const sampling = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 20);
    sampling.unref();
    api.warmModels();
    api.warmModels();
    const cold = await decide(session, demos[0][0]);
    assert.deepEqual(cold.actual, [...demos[0][1]].sort());
    await api.wait(() => api.events.some(item => item.ready));
    assert.equal(api.events.filter(item => item.kind === 'start').length, 1);
    const warmMs = api.events.find(item => item.ready).at - api.events[0].at;
    assert.ok(warmMs < 4000);
    const results = [];
    for (const [request, expected] of demos) {
      const result = await decide(session, request);
      console.log(JSON.stringify({ request, expected, ...result }));
      results.push(result);
    }
    // Both are model-only picks. The same wallet should ask at the lower floor.
    for (const [request, slot, expected] of [
      ['Which units should I use for these measurements?', 'format.units', ['units']],
      ['How long should your answers be?', 'format.length', []],
    ]) {
      const result = await decide(session, request);
      const score = api.events.at(-1).scores.find(point => point.slot === slot).score;
      console.log(JSON.stringify({ request, score, expected, ...result }));
      assert.deepEqual(result.actual, expected);
      if (expected.length) assert.ok(score >= 0.94);
      else {
        assert.ok(score >= 0.82 && score < 0.94);
        assert.deepEqual(result.asks, [slot]);
      }
    }
    const misses = [];
    for (const [id, language, request] of cases) {
      const { actual } = await decide(session, request, language);
      if (actual.length) misses.push({ id, language, request, actual });
    }
    clearInterval(sampling);
    const timed = results.map(row => row.ms).sort((a, b) => a - b);
    console.log(JSON.stringify({ warmMs, coldFirstMs: cold.ms, warmFirstMs: results[0].ms, medianMs: timed[Math.floor(timed.length / 2)],
      baselineMiB: before / 2 ** 20, peakDeltaMiB: (peak - before) / 2 ** 20, warmDeltaMiB: (process.memoryUsage.rss() - before) / 2 ** 20,
      scores: api.events.filter(event => event.scores).length, negatives: cases.length, misses }));
    assert.ok(cases.length >= 72);
    assert.deepEqual(misses, []);
    assert.ok(api.events.some(event => event.scores?.length === 51));
    assert.ok(results.at(-1).asks.includes('private'));
    for (const [i, [request, expected]] of demos.entries()) {
      if (i === 4 && results[i].actual.join() === 'short') continue;
      assert.deepEqual(results[i].actual, [...expected].sort(), request);
    }
    const lastScore = api.events.at(-1);
    api.tabs(['https://claude.ai/new'], true);
    await delay(21_000);
    assert.ok(api.events.some(event => event.kind === 'heartbeat' && event.at > lastScore.at));
    assert.ok(api.open());
    const resumed = await decide(session, 'Which units should I use for these measurements?');
    assert.deepEqual(resumed.actual, ['units']);
    assert.equal(api.events.filter(item => item.kind === 'start').length, 1);
    console.log(JSON.stringify({ pauseMs: api.events.at(-1).at - lastScore.at, resumedMs: resumed.ms,
      residentDeltaMiB: (process.memoryUsage.rss() - before) / 2 ** 20 }));
    api.tabs(['https://claude.ai/settings']);
    await api.wait(() => !api.open());
    assert.equal(api.events.at(-1).kind, 'stop');
    await delay(500);
    console.log(JSON.stringify({ afterCloseDeltaMiB: (process.memoryUsage.rss() - before) / 2 ** 20 }));
    api.tabs(['https://claude.ai/new']);
    api.enable(false);
    api.warmModels();
    assert.deepEqual((await decide(session, 'Which units should I use for these measurements?')).actual, []);
    assert.equal(api.events.filter(item => item.kind === 'start').length, 1);
    for (const mode of ['small', 'missing', 'slow']) {
      const prior = api.attempts();
      const starts = api.events.filter(event => event.kind === 'start').length;
      api.simulate(mode);
      api.enable(true);
      api.warmModels();
      await api.wait(() => api.attempts() > prior && !api.open(), 4500);
      if (mode === 'slow') {
        const [start, stop] = api.events.slice(-2);
        assert.equal(stop.kind, 'stop');
        assert.ok(stop.at - start.at >= 3950 && stop.at - start.at < 4500);
      } else assert.equal(api.events.filter(event => event.kind === 'start').length, starts);
      assert.deepEqual((await decide(session, demos[1][0])).actual, ['diet']);
      assert.equal(api.attempts(), prior + 1);
      api.enable(false);
    }
    api.simulate('disconnected');
    api.enable(true);
    const attempts = api.attempts();
    for (let attempt = 1; attempt <= 2; attempt++) {
      const model = api.modelWarmup();
      assert.equal(await api.waitForModel(model), false);
      await api.wait(() => api.attempts() === attempts + attempt && !api.open());
    }
    api.warmModels();
    await delay(50);
    assert.equal(api.attempts(), attempts + 2);
    api.enable(false);
    api.simulate('normal');
    api.enable(true);
    await coldRecheck(api, session);
    assert.equal(api.events.filter(item => item.ready).length, 2);
    const pending = api.deviceScores('What can I eat?', 'request');
    assert.ok(pending);
    api.closeModels();
    assert.equal(await pending, undefined);
    await api.wait(() => !api.open());
    assert.equal(api.events.at(-1).kind, 'stop');
  } finally {
    api.closeModels();
    await session?.wallet.lock();
    await rm(root, { force: true, recursive: true });
  }
});
