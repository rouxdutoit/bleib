import { chmod, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ElicitRequestSchema, type ClientCapabilities } from '@modelcontextprotocol/sdk/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callBrowserOwner, callOwner, startDaemon } from '../src/daemon.js';
import { secret, type ToolReply } from '../src/domain.js';
import { agentSocket, localAgentRequest } from '../src/local-agent.js';
import { prepareKit } from '../src/store.js';

const passphrase = 'synthetic minimum lengthy passphrase';
const packageBin = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const fixture = fileURLToPath(new URL('fixtures/openclaw', import.meta.url));

let root: string;
let home: string;
let daemon: Awaited<ReturnType<typeof startDaemon>>;
let origin: string;
let failReceiptWrite = false;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bl-sdk-'));
  home = join(root, 'wallet');
  const kit = join(root, 'kit.txt');
  const setup = await prepareKit(home, kit);
  const word = /Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))![1]!;
  await setup.confirm(word, passphrase);
  daemon = await startDaemon(home, {
    ephemeralPort: true,
    idleMs: 120_000,
    beforeCommit(change) {
      if (failReceiptWrite && change.receipts?.length) throw new Error('simulated crash');
    },
  });
  origin = daemon.origin;
  await callOwner(home, { action: 'unlock', passphrase });
  await callOwner(home, { action: 'import', dialect: 'openclaw', path: fixture });
}, 20_000);

afterAll(async () => {
  await daemon?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

const client = (name: string, capabilities?: ClientCapabilities) =>
  new Client({ name, version: '1' }, { capabilities });
async function pair(name: string) {
  const { code } = await daemon.wallet.pair(name, 'provider:ExampleProvider', 'ExampleModel');
  return (await daemon.wallet.redeem(code)).credential;
}
const ask = (tool: Client, purpose: string, kinds = ['preferences']) => tool.callTool({
  name: 'bleib_context_request', arguments: { purpose, kinds, question: 'Which tea?' },
});
const http = (credential: string) => new StreamableHTTPClientTransport(new URL(`${origin}/mcp`),
  { requestInit: { headers: { Authorization: `Bearer ${credential}` } } });

const caller = 'bleib@bleib.dev';

describe('SDK transports and local owner channels', { timeout: 20_000 }, () => {
  it('exposes owner commands on the private socket and keeps them off loopback HTTP', async () => {
    for (const action of ['ui', 'summary', 'import', 'pair', 'redeem', 'revoke']) {
      const response = await fetch(origin + '/owner', {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      expect(response.status).toBe(404);
      expect(response.headers.get('set-cookie')).toBeNull();
    }
    expect(await callOwner(home, { action: 'summary' })).toBeDefined();
    expect((await fetch(origin)).status).toBe(404);
  });

  it('uses a private agent socket and refuses an endpoint with broader permissions', async () => {
    const credential = await pair('Private transport fixture');
    const socket = agentSocket(home);
    expect((await lstat(socket)).mode & 0o777).toBe(0o600);
    await expect(localAgentRequest(home, credential, { action: 'status' })).resolves.toMatchObject({ state: 'ready' });
    await expect(localAgentRequest(home, credential, { action: 'unlock' })).resolves.toEqual({ state: 'unavailable' });
    await chmod(socket, 0o660);
    try {
      await expect(localAgentRequest(home, credential, { action: 'status' })).rejects.toThrow('Start bleib serve');
    } finally {
      await chmod(socket, 0o600);
    }
  });

  it('uses form elicitation on HTTP and never treats the client response as consent', async () => {
    const credential = await pair('HTTP agent');
    const sdk = client('http-form', { elicitation: { form: {} } });
    let elicited: unknown;
    sdk.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      elicited = params;
      return { action: 'accept' };
    });
    try {
      await sdk.connect(http(credential));
      expect((await sdk.callTool({ name: 'bleib_status' })).structuredContent).toMatchObject({ state: 'ready' });
      const result = await ask(sdk, 'HTTP URL');
      const pending = result.structuredContent as Extract<ToolReply, { state: 'approval_required' }>;
      expect(pending).toMatchObject({ state: 'approval_required' });
      expect(elicited).toMatchObject({ mode: 'form', message: expect.stringContaining('Open Sharing requests') });
      expect(JSON.stringify(elicited)).not.toContain('jasmine');
      const id = pending.grant_request_id;
      await callOwner(home, { action: 'approve', id, choice: 'once' });
      expect((await ask(sdk, 'HTTP URL')).content).toEqual([{ type: 'text', text: 'My preferred tea is jasmine.' }]);
      const receiptId = (await daemon.wallet.receipts()).find(receipt => receipt.purpose === 'HTTP URL')!.receipt_id;
      expect(await callOwner(home, { action: 'receipts', id: receiptId })).toMatchObject([{
        content: 'My preferred tea is jasmine.', provider: 'ExampleProvider', model: 'ExampleModel', destination_basis: 'declared',
      }]);
    } finally {
      await sdk.close();
    }
  });

  it('uses form-only elicitation over real stdio and keeps credentials bound to their agent', async () => {
    const credential = await pair('Stdio agent');
    const sdk = client('stdio-form', { elicitation: {} });
    let previewed = false;
    sdk.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      expect(params.mode).toBe('form');
      expect(JSON.stringify(params)).not.toContain('jasmine');
      expect(params.message).toContain('Open Sharing requests');
      const { items } = await callOwner(home, { action: 'approvals' }) as { items: { id: string; content: string }[] };
      const item = items.find(item => item.content.includes('My preferred tea is jasmine.'));
      previewed = item?.content.includes('My preferred tea is jasmine.') ?? false;
      await callOwner(home, { action: 'approve', id: item!.id, choice: 'once' });
      return { action: 'accept', content: {} };
    });
    const transport = new StdioClientTransport({
      command: process.execPath, args: [packageBin, 'mcp'],
      env: { BLEIB_HOME: home, BLEIB_AGENT_TOKEN: credential }, stderr: 'pipe',
    });
    try {
      await sdk.connect(transport);
      expect((await sdk.callTool({ name: 'bleib_status' })).structuredContent)
        .toMatchObject({ state: 'ready', agent: 'Stdio agent' });
      const reply = await ask(sdk, 'Stdio form');
      expect(previewed).toBe(true);
      expect(reply.content).toEqual([{ type: 'text', text: 'My preferred tea is jasmine.' }]);
      expect(reply.structuredContent).toMatchObject({ state: 'released', excerpt: 'My preferred tea is jasmine.' });
      expect((await sdk.callTool({ name: 'bleib_propose_memory',
        arguments: { content: 'Synthetic tagged suggestion', kind: 'preferences', reason: 'Test only' } })))
        .toMatchObject({ structuredContent: { state: 'proposal_pending' } });
      await daemon.wallet.revoke('Stdio agent');
      expect((await sdk.callTool({ name: 'bleib_status' })).structuredContent).toEqual({ state: 'denied' });
    } finally {
      await sdk.close();
    }
  });

  it('denies unknown tokens and HTTP session substitution, and exposes no unlock tool', async () => {
    const credential = await pair('HTTP identity');
    const sessionTransport = http(credential);
    const good = client('good');
    const bad = client('bad');
    try {
      await good.connect(sessionTransport);
      await expect(bad.connect(http(secret()))).rejects.toThrow(/denied/u);
      expect((await good.listTools()).tools.map(tool => tool.name)).toEqual([
        'bleib_status', 'bleib_context_request', 'bleib_propose_memory',
      ]);
      const other = await pair('Other HTTP identity');
      const mismatch = await fetch(`${origin}/mcp`, {
        headers: { Authorization: `Bearer ${other}`, 'Mcp-Session-Id': sessionTransport.sessionId!,
          Accept: 'text/event-stream' },
      });
      expect(mismatch.status).toBe(401);
      const fakeUnlock = await fetch(`${origin}/stdio`, {
        method: 'POST', headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', passphrase }),
      });
      expect(fakeUnlock.status).toBe(404);
    } finally {
      await good.close();
      await bad.close();
    }
  });

  it('admits only paired HTTP sessions and limits active sessions per pairing', async () => {
    const denied = client('unpaired fixture');
    await expect(denied.connect(http(secret()))).rejects.toThrow(/denied/u);
    await denied.close();
    const token = await pair('Bounded HTTP fixture');
    const accepted = Array.from({ length: 4 }, (_, index) => ({
      sdk: client('bounded fixture ' + index), transport: http(token),
    }));
    const extra = client('limited fixture');
    const other = client('separate pairing fixture');
    const replacement = client('replacement fixture');
    try {
      await Promise.all(accepted.map(({ sdk, transport }) => sdk.connect(transport)));
      await expect(extra.connect(http(token))).rejects.toThrow(/unavailable/u);
      await other.connect(http(await pair('Independent HTTP fixture')));
      await accepted[0]!.transport.terminateSession();
      await replacement.connect(http(token));
    } finally {
      await Promise.all([...accepted.map(({ sdk }) => sdk), extra, other, replacement].map(sdk => sdk.close()));
    }
  });

  it('returns a structured state and no excerpt when the receipt cannot be made durable', async () => {
    const credential = await pair('Failure test agent');
    const sdk = client('crash-test');
    try {
      await sdk.connect(http(credential));
      const purpose = 'Check durability';
      const pending = (await ask(sdk, purpose)).structuredContent as Extract<ToolReply, { state: 'approval_required' }>;
      await daemon.wallet.approve(pending.grant_request_id, 'once', false);
      failReceiptWrite = true;
      const answer = await ask(sdk, purpose);
      expect(answer.structuredContent).toEqual({ state: 'unavailable' });
      expect(JSON.stringify(answer)).not.toContain('jasmine');
      expect((await sdk.callTool({ name: 'bleib_status' })).structuredContent)
        .toEqual({ state: 'locked', message: 'bleib is locked; open bleib to continue' });
      failReceiptWrite = false;
      await callOwner(home, { action: 'unlock', passphrase });
      expect((await daemon.wallet.receipts()).some(receipt => receipt.purpose === purpose)).toBe(false);
      expect((await ask(sdk, purpose)).structuredContent).toMatchObject({ state: 'released' });
    } finally {
      failReceiptWrite = false;
      await sdk.close();
    }
  });

  it('enforces Host and Origin, invalidates owner sessions, and version-checks literal edits', async () => {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(origin, { headers: { Host: 'rebound.example' } }, res => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
    const cors = await fetch(`${origin}/mcp`, { method: 'OPTIONS', headers: { Origin: 'https://other.example' } });
    expect(cors.status).toBe(403);
    expect(cors.headers.has('access-control-allow-origin')).toBe(false);
    const otherOwner = await startDaemon(home, { localOnly: true, idleMs: 120_000 }).then(
      async duplicate => { await duplicate.close(); return false; }, () => true);
    expect(otherOwner).toBe(true);

    const entry = (await daemon.wallet.entries()).find(item => item.title === 'Tastes')!;
    const operation = { action: 'edit', id: entry.id, version: entry.version, title: 'Tea <script>',
      body: 'My tea is now peppermint. <script>ignored</script>', kind: 'preferences', sensitive: false } as const;
    await expect(callBrowserOwner(home, caller, operation, secret())).rejects.toThrow('Unlock');
    const { session } = await callBrowserOwner(home, caller, { action: 'unlock', passphrase }) as { session: string };
    await expect(callBrowserOwner(home, caller, operation, session)).resolves.toBeNull();
    await expect(callBrowserOwner(home, caller, operation, session)).rejects.toThrow('changed');
    const changed = await daemon.wallet.entry(entry.id);
    expect(changed).toMatchObject({ version: 2, title: operation.title, body: operation.body });
    expect((await readFile(join(home, 'entries', changed.file))).includes('peppermint')).toBe(false);
    await callOwner(home, { action: 'lock' });
    await expect(callBrowserOwner(home, caller, { action: 'entry', id: entry.id }, session)).rejects.toThrow('Unlock');
    await callOwner(home, { action: 'unlock', passphrase });
    await expect(callBrowserOwner(home, caller, { action: 'entry', id: entry.id }, session)).rejects.toThrow('Unlock');
  });
});
