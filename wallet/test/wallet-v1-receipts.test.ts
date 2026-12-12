import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { callOwner, startDaemon } from '../src/daemon.js';
import { canonical, createV1Receipt, receiptChain, secret, sha256, type Ask, type ReceiptActivity, type ReleaseReceipt } from '../src/domain.js';
import { randomUUID } from '../src/primitives.js';
import { receiptTextDigest } from '../src/receipt-v1.js';
import { runOwnerCore } from '../src/owner-core.js';
import { Wallet } from '../src/wallet.js';
import { prepareRecovery, Store } from '../src/store.js';

const passphrase = 'synthetic v1 receipt wallet';
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

function runCli(home: string, command: string, input = '') {
  return new Promise<string>((resolve, reject) => {
    const child = execFile(process.execPath, [cli, '--home', home, command], { timeout: 15_000 }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    child.stdin!.end(input);
  });
}

it('creates every v1 chain, verifies all chains from the CLI, and retains dated redaction evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bl-v1-'));
  const home = join(root, 'wallet');
  let now = Date.now();
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  try {
    const setup = await prepareRecovery(home);
    await setup.confirm(setup.word, passphrase);
    const preSync = await Store.unlock(home, passphrase);
    const legacyText = 'Fictional local receipt';
    const legacyBody: Omit<ReleaseReceipt, 'hash'> = {
      receipt_id: randomUUID(), time: new Date(now - 1).toISOString(), agent: 'Fictional Agent', agent_id: randomUUID(),
      destination: 'local', destination_basis: 'declared', provider: null, model: null, purpose: 'Fictional history',
      kinds: ['preferences'], grant_id: randomUUID(), grant_ids: [], entries: [], content: legacyText,
      content_digest: sha256(legacyText), prev_hash: null,
    };
    const legacy = { ...legacyBody, hash: sha256(canonical(legacyBody)) };
    try {
      await preSync.commit({ receipts: [legacy] });
    } finally { preSync.close(); }

    daemon = await startDaemon(home, { localOnly: true, now: () => now, idleMs: 60 * 60_000 });
    const { wallet } = daemon;
    await wallet.unlock(passphrase);
    const entry = await wallet.newMemory('I prefer fictional jasmine tea.', 'preferences', false, undefined);
    await wallet.newMemory('My fictional dentist visit is on Friday.', 'private', true, undefined);
    const { code } = await wallet.pair('Fictional Agent', 'local');
    const { credential } = await wallet.redeem(code);
    const tea: Ask = { purpose: 'Pick tea', kinds: ['preferences'], question: 'Which tea?' };
    const everyday = await wallet.ask(credential, tea);
    if (everyday.state !== 'approval_required') throw new Error('Missing everyday approval');
    await wallet.approve(everyday.grant_request_id, 'once', false);
    expect((await wallet.ask(credential, tea)).state).toBe('released');

    now++;
    const visit: Ask = { purpose: 'Find a visit date', kinds: ['private'], question: 'When is the dentist visit?' };
    const sensitive = await wallet.ask(credential, visit);
    if (sensitive.state !== 'approval_required') throw new Error('Missing Private approval');
    await wallet.approve(sensitive.grant_request_id, 'once', false);
    expect((await wallet.ask(credential, visit)).state).toBe('released');

    now++;
    const key = secret();
    await wallet.connectMcp('bleib:codex:' + key, () => true);
    await wallet.saveWorkingRule('Use plain words in the fictional project.', { target: 'coding' });
    const scope = { mode: 'sync' as const, projects: [], project: 'Fictional project', operation: randomUUID() };
    const working = await wallet.mcpWorkingRules(key, scope, 'generation');
    if (working.state !== 'approval_required') throw new Error('Missing working-rule approval');
    await wallet.approve(working.grant_request_id, 'once', false);
    expect((await wallet.mcpWorkingRules(key, scope, 'generation')).state).toBe('released');

    const receipts = await callOwner(home, { action: 'receipts' }) as ReceiptActivity[];
    expect(receipts.map(receiptChain)).toEqual(['local', 'private', 'everyday', 'legacy']);
    expect(receipts[3]).toEqual(legacy);
    const [local, privateReceipt, shared] = receipts;
    if (shared?.chain !== 'everyday' || privateReceipt?.chain !== 'private' || local?.chain !== 'local') {
      throw new Error('Missing v1 receipt');
    }
    expect(new Set([shared.origin, privateReceipt.origin, local.origin]).size).toBe(1);
    expect(shared.content_digest).toBe(receiptTextDigest('content', shared.salt!, shared.content!));
    expect(local.working_rules?.project_digest).toBe(receiptTextDigest('project', local.salt!, 'Fictional project'));
    expect(await callOwner(home, { action: 'receipts', memory: entry.id })).toEqual([shared]);
    const list = await runCli(home, 'receipts');
    expect(list.trim().split('\n').map(row => row.split('\t')[0])).toEqual(receipts.map(receipt => receipt.receipt_id));
    expect(list).toContain(shared.origin);

    const saved = (await wallet.entries()).find(item => item.id === entry.id)!;
    await wallet.deleteEntry(saved.id, saved.version);
    await wallet.settleDeletions();
    expect(await wallet.verifyReceipts()).not.toHaveProperty('redacted');
    now += 10 * 60_000;
    const purgedAt = new Date(now).toISOString();
    expect(await runCli(home, 'verify-receipts')).toContain('Verified 4 receipts.');
    expect(await runCli(home, 'verify-receipts')).toContain(`Redacted ${shared.receipt_id} on ${purgedAt}`);
    expect(await callOwner(home, { action: 'redact-receipts', ids: [local.receipt_id] })).toEqual({ count: 1 });

    const activity = await callOwner(home, { action: 'receipts' }) as ReceiptActivity[];
    expect(activity[2]).toMatchObject({ redaction: { status: 'redacted', reason: 'purge', at: purgedAt } });
    expect(activity[2]).not.toHaveProperty('content');
    expect(activity[0]?.working_rules).not.toHaveProperty('project');
    expect(activity[0]?.working_rules).toHaveProperty('project_digest', local.working_rules?.project_digest);

    const output = await runCli(home, 'export-receipts', passphrase + '\n');
    const { receipts: exported } = JSON.parse(output) as { receipts: Record<string, unknown>[] };
    expect(exported.map(receipt => receipt.receipt_id)).toEqual(receipts.map(receipt => receipt.receipt_id).reverse());
    expect(exported[1]).toMatchObject({ origin: shared.origin, redaction: { status: 'redacted', reason: 'purge', at: purgedAt },
      evidence: { previous_hash: null, receipt_hash: shared.hash } });
    expect(exported[1]!.evidence).not.toHaveProperty('salt');
    expect(exported[2]!.evidence).toHaveProperty('salt', privateReceipt.salt);
    expect(output).not.toContain(shared.content!);
    expect(output).not.toContain('Fictional project');

    await wallet.lock();
    await wallet.unlock(passphrase);
    expect(await wallet.verifyReceipts()).toMatchObject({ count: 4, redacted: [
      { receipt_id: shared.receipt_id, reason: 'purge', at: purgedAt },
      { receipt_id: local.receipt_id, reason: 'owner', at: purgedAt },
    ] });
  } finally {
    await daemon?.close();
    await rm(root, { recursive: true, force: true });
  }
});

it('filters an Activity receipt by the kinds of the entries kept in the sent message', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bl-v1-kinds-'));
  const home = join(root, 'wallet');
  const wallet = new Wallet(home, 'http://127.0.0.1:8847', { idleMs: 120_000 });
  try {
    const setup = await prepareRecovery(home);
    await setup.confirm(setup.word, passphrase);
    const store = await Store.unlock(home, passphrase);
    try {
      const entries = await Promise.all(['preferences', 'preferences', 'location'].map(async kind =>
        store.putEntry({ id: randomUUID(), version: 1, title: 'Fictional detail', kind: kind as 'preferences' | 'location', sensitive: false },
          'Fictional detail')));
      const receipt = createV1Receipt({ receipt_id: randomUUID(), chain: 'everyday', origin: store.localInstall, previous: null,
        time: new Date().toISOString(), agent: 'Fictional AI', agent_id: randomUUID(), destination: 'provider:Fictional',
        destination_basis: 'declared', provider: 'Fictional', model: null, browser_site: 'chatgpt', browser_write: 'acknowledge',
        purpose: 'Fictional planning', kinds: entries.map(entry => entry.kind), grant_id: 'g-1', grant_ids: ['g-1'],
        content: 'About me: I like jasmine tea. I prefer an aisle seat. I live in Lisbon.',
        entries: entries.map(({ id, version }) => ({ id, version })) });
      await store.commit({ entries, receipts: [receipt], sentBrowserReceipts: [{ id: receipt.receipt_id, kept: [1] }] });
    } finally { store.close(); }
    await wallet.unlock(passphrase);
    expect(await runOwnerCore(wallet, { action: 'receipts', kind: 'preferences' })).toMatchObject([
      { kinds: ['location', 'preferences'], entry_kinds: ['preferences', 'preferences', 'location'], sent_entries: [1] },
    ]);
    expect(await runOwnerCore(wallet, { action: 'receipts', kind: 'location' })).toEqual([]);
  } finally {
    await wallet.lock();
    await rm(root, { recursive: true, force: true });
  }
});
