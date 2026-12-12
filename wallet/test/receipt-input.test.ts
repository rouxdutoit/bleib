import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { UserError, type Ask } from '../src/domain.js';
import * as domain from '../src/domain.js';
import { SyncError } from '../src/receipt-v1.js';
import { prepareRecovery } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

it('refuses malformed receipt text and receipt validation errors without locking or releasing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bl-receipt-input-'));
  const home = join(root, 'wallet');
  const route = { protocol: 'openai', origin: 'http://127.0.0.1:8848', hosted: false, provider: 'Fictional' } as const;
  const wallet = new Wallet(home, 'http://127.0.0.1:8847', { idleMs: 120_000, routes: { openai: route } });
  try {
    const setup = await prepareRecovery(home);
    const passphrase = 'synthetic receipt input fixture';
    await setup.confirm(setup.word, passphrase);
    await wallet.unlock(passphrase);
    const fixture = fileURLToPath(new URL('fixtures/openclaw', import.meta.url));
    await wallet.importWorkspace(fixture, 'openclaw');
    const { code } = await wallet.pair('Fictional Agent', 'provider:Example', 'Example 1');
    const { credential } = await wallet.redeem(code);
    const ask: Ask = { purpose: 'Choose tea', kinds: ['preferences'], question: 'Which tea?' };
    const pending = await wallet.ask(credential, ask);
    if (pending.state !== 'approval_required') throw new Error('Missing approval');
    await wallet.approve(pending.grant_request_id, 'always', false);
    await expect(wallet.ask(credential, ask)).resolves.toMatchObject({ state: 'released' });

    const create = vi.spyOn(domain, 'createV1Receipt');
    await expect(wallet.ask(credential, { ...ask, purpose: 'Choose tea \ud83d' })).rejects.toBeInstanceOf(UserError);
    expect(create).not.toHaveBeenCalled();
    create.mockImplementationOnce(() => { throw new SyncError('CANONICAL'); });
    await expect(wallet.ask(credential, ask)).rejects.toBeInstanceOf(UserError);
    expect((await wallet.ownerStatus()).unlocked).toBe(true);
    expect(await wallet.receipts()).toHaveLength(1);
    await expect(wallet.ask(credential, ask)).resolves.toMatchObject({ state: 'released' });

    const paired = await wallet.pair('Fictional Proxy', 'local', undefined, 'openai');
    const proxy = (await wallet.redeem(paired.code)).credential;
    const approval = await wallet.ask(proxy, ask);
    if (approval.state !== 'approval_required') throw new Error('Missing proxy approval');
    await wallet.approve(approval.grant_request_id, 'always', false);
    const ready = await wallet.ask(proxy, ask);
    if (ready.state !== 'proxy_ready') throw new Error('Missing proxy reference');
    const dispatch = vi.fn();
    const encode = () => new Uint8Array();
    create.mockClear();
    for (const observed of [
      { ...route, provider: 'Fictional \ud800', model: 'Model' },
      { ...route, model: '\udfff Model' },
    ]) {
      await expect(wallet.forward(proxy, observed, [ready.reference], encode, dispatch)).rejects.toBeInstanceOf(UserError);
    }
    expect(create).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect((await wallet.ownerStatus()).unlocked).toBe(true);
    await expect(wallet.forward(proxy, { ...route, model: 'Model' }, [ready.reference], encode, dispatch))
      .resolves.toMatchObject({ state: 'forwarded' });
    expect(dispatch).toHaveBeenCalledOnce();
  } finally {
    vi.restoreAllMocks();
    await wallet.lock();
    await rm(root, { recursive: true, force: true });
  }
});

it('records a Private preference with well-formed text after an encrypted round trip', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bl-private-input-'));
  const home = join(root, 'wallet');
  const wallet = new Wallet(home, 'http://127.0.0.1:8847', { idleMs: 120_000 });
  try {
    const setup = await prepareRecovery(home);
    const passphrase = 'synthetic private preference fixture';
    await setup.confirm(setup.word, passphrase);
    await wallet.unlock(passphrase);
    await wallet.newMemory('I prefer jasmine tea \ud83d', 'preferences', true, undefined);
    const { code } = await wallet.pair('Fictional Agent', 'local');
    const { credential } = await wallet.redeem(code);
    const ask: Ask = { purpose: 'Choose tea', kinds: ['preferences'], question: 'Which tea?' };
    const pending = await wallet.ask(credential, ask);
    if (pending.state !== 'approval_required') throw new Error('Missing Private approval');
    await wallet.approve(pending.grant_request_id, 'once', false);
    await expect(wallet.ask(credential, ask)).resolves.toMatchObject({ state: 'released' });
    const [receipt] = await wallet.receipts();
    expect(receipt).toMatchObject({ chain: 'private', kinds: ['preferences'] });
    expect(receipt?.content).toContain('jasmine tea');
    expect(receipt?.content).not.toMatch(/[\uD800-\uDFFF]/u);
    expect(await wallet.ownerStatus()).toEqual({ unlocked: true });
  } finally {
    await wallet.lock();
    await rm(root, { recursive: true, force: true });
  }
});
