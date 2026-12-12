import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, it } from 'vitest';
import { callOwner, startDaemon } from '../src/daemon.js';
import { sha256 } from '../src/domain.js';
import { receiptTextDigest } from '../src/receipt-v1.js';
import { prepareKit } from '../src/store.js';

const passphrase = 'synthetic correct horse battery staple';
const fixture = fileURLToPath(new URL('fixtures/openclaw', import.meta.url));

it('runs init → import → pair → SDK ask → owner approval → durable receipt', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bleib-tracer-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit.txt');
  let daemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  const client = new Client({ name: 'tracer-sdk', version: '1' });
  try {
    const setup = await prepareKit(home, kit);
    await expect(stat(home)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(setup.confirm('wrong', passphrase)).rejects.toThrow('confirmation word');
    await expect(stat(home)).rejects.toMatchObject({ code: 'ENOENT' });
    const word = /Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))?.[1] ?? '';
    await setup.confirm(word, passphrase);
    daemon = await startDaemon(home, { ephemeralPort: true, idleMs: 120_000 });
    const { origin } = daemon;
    await callOwner(home, { action: 'unlock', passphrase });
    await expect(callOwner(home, { action: 'import', dialect: 'openclaw', path: fixture }))
      .resolves.toEqual({ imported: 3, skipped: 0 });
    const { code } = await callOwner(home, {
      action: 'pair', name: 'tracer agent', destination: 'provider:ExampleProvider', model: 'ExampleModel', passphrase,
    }) as { code: string };
    const pairing = await fetch(`${origin}/pair`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
    });
    expect(pairing.status).toBe(200);
    const { credential } = await pairing.json() as { credential: string };
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${credential}` } },
    }));
    const excerpt = 'My preferred tea is jasmine.';
    const ask = () => client.callTool({
      name: 'bleib_context_request',
      arguments: { purpose: 'Choose tea', question: 'What tea is preferred?', kinds: ['preferences'] },
    });
    await callOwner(home, { action: 'lock' });
    const lockedMessage = 'bleib is locked; open bleib to continue';
    expect(await ask()).toEqual({
      content: [{ type: 'text', text: lockedMessage }],
      structuredContent: { state: 'locked', message: lockedMessage },
    });
    await callOwner(home, { action: 'unlock', passphrase });
    expect((await client.callTool({ name: 'bleib_status' })).structuredContent)
      .toMatchObject({ state: 'ready', agent: 'tracer agent', destination: 'provider:ExampleProvider' });
    const waiting = await ask();
    const pending = waiting.structuredContent as { state: string; grant_request_id: string };
    expect(pending).toEqual({ state: 'approval_required', grant_request_id: expect.any(String) });
    expect(waiting.content).toEqual([{ type: 'text', text: JSON.stringify(pending) }]);
    expect(JSON.stringify(waiting)).not.toContain(excerpt);
    const preview = await callOwner(home, { action: 'approvals', id: pending.grant_request_id });
    expect(JSON.stringify(preview)).toContain(excerpt);
    expect(JSON.stringify(preview)).not.toContain('I plan trips');
    await callOwner(home, { action: 'approve', id: pending.grant_request_id, choice: 'once' });

    const answer = await ask();
    expect(answer.content).toEqual([{ type: 'text', text: excerpt }]);
    expect(answer.structuredContent).toEqual({ state: 'released', receipt_id: expect.any(String), excerpt });
    const id = (answer.structuredContent as { receipt_id: string }).receipt_id;
    const [receipt] = await callOwner(home, { action: 'receipts', id }) as unknown[];
    expect(receipt).toMatchObject({
      receipt_id: id, agent: 'tracer agent', destination: 'provider:ExampleProvider',
      destination_basis: 'declared', provider: 'ExampleProvider', model: 'ExampleModel',
      content: excerpt, chain: 'everyday', index: 1,
      purpose: 'Choose tea', kinds: ['preferences'], prev_hash: null,
    });
    // A v1 receipt commits to its text by a salted digest only.
    const { salt, content_digest } = receipt as { salt: string; content_digest: string };
    expect(content_digest).toBe(receiptTextDigest('content', salt, excerpt));
    expect(content_digest).not.toBe(sha256(excerpt));
    const retry = (await ask()).structuredContent as { state: string; grant_request_id: string };
    expect(retry.state).toBe('approval_required');
    await callOwner(home, { action: 'approve', id: retry.grant_request_id, choice: 'no' });
    expect(await ask()).toEqual({
      content: [{ type: 'text', text: '{"state":"denied"}' }],
      structuredContent: { state: 'denied' },
    });
    await callOwner(home, { action: 'lock' });
    await callOwner(home, { action: 'unlock', passphrase });
    await expect(callOwner(home, { action: 'receipts', id })).resolves.toEqual([receipt]);
  } finally {
    await client.close();
    await daemon?.close();
    await rm(root, { recursive: true, force: true });
  }
}, 20_000);
