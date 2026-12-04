import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { InitializeResultSchema, isInitializeRequest, type JSONRPCMessage, type CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { localAgentRequest } from './local-agent.js';
import { codingClient, mcpClientSchema, mcpRequest, type McpRequest } from './mcp-protocol.js';
import { extensionRequest } from './mcp-extension-client.js';
import { workingProject } from './working-rule-project.js';
import { rulesDeliveryLimit } from './working-rules.js';
import { askSchema, proposeSchema } from './request-schema.js';
import { credentialPattern, equal, sha256 } from './domain.js';
import type { Ask, Proposed, ToolReply } from './domain.js';
import { json, jsonBody } from './http.js';
import type { Wallet } from './wallet.js';

export interface AgentOperations {
  status(): Promise<ToolReply>;
  ask(input: Ask): Promise<ToolReply>;
  propose(input: Proposed): Promise<ToolReply>;
}

function operations(wallet: Wallet, credential: string): AgentOperations {
  return {
    status: () => wallet.status(credential),
    ask: input => wallet.ask(credential, input),
    propose: input => wallet.propose(credential, input),
  };
}

function format(result: ToolReply): CallToolResult {
  // Keep the text payload intact for text-only clients and the proxy's exact reference match.
  if (result.state === 'proxy_ready') {
    return { content: [{ type: 'text', text: result.reference }], structuredContent: result };
  }
  if (result.state === 'released') {
    const { content, ...status } = result;
    return { content: [{ type: 'text', text: content }], structuredContent: { ...status, excerpt: content } };
  }
  if (result.state === 'locked') {
    const message = 'bleib is locked; open bleib to continue';
    return { content: [{ type: 'text', text: message }], structuredContent: { state: 'locked', message } };
  }
  const status = { ...result };
  if ('fresh' in status) delete status.fresh;
  return { content: [{ type: 'text', text: JSON.stringify(status) }], structuredContent: status };
}

async function safe(action: () => Promise<ToolReply>): Promise<ToolReply> {
  try {
    return await action();
  } catch {
    return { state: 'unavailable' };
  }
}

function createMcp(ops: AgentOperations, extension = false, working?: () => Promise<ToolReply>) {
  const server = new McpServer({ name: 'bleib', version: '0.2.0' }, {
    instructions: extension ? 'Call bleib_status first. Ask for up to two kinds for a specific task. If approval is needed, ask the person to open the bleib browser toolbar, then retry the same request.' : 'Call bleib_status first. If asked for approval, ask the person to open Sharing requests in bleib and retry after they decide.',
  });
  server.registerTool('bleib_status', {
    description: 'Call first to check wallet availability and your connection.',
  }, async () => format(await safe(ops.status)));
  server.registerTool('bleib_context_request', {
    description: extension ? 'Ask for one or two kinds of matching details for a specific task.'
      : 'Ask for brief matching excerpts. State the specific purpose. If a proxy reference is returned, preserve it as tool-result text.',
    inputSchema: askSchema,
  }, async (input, extra) => {
    const result = await safe(() => ops.ask(input));
    if (extension || result.state !== 'approval_required' || !result.fresh) return format(result);
    const capability = server.server.getClientCapabilities()?.elicitation;
    if (!capability || (!capability.form && capability.url) || extra.signal.aborted) return format(result);
    const options = { relatedRequestId: extra.requestId, signal: extra.signal, timeout: 45_000 };
    try {
      const reply = await server.server.elicitInput({
          mode: 'form', requestedSchema: { type: 'object', properties: {} },
          message: 'Open Sharing requests in bleib, decide, then return here.',
        }, options);
      // The client's answer cannot approve the request.
      if (reply.action === 'accept' && !extra.signal.aborted) return format(await safe(() => ops.ask(input)));
    } catch {
      // The request can still be decided in either owner app.
    }
    return format(result);
  });
  server.registerTool('bleib_propose_memory', {
    description: 'Suggest a note for the owner to review. This gives no permission to read anything.',
    inputSchema: proposeSchema,
  }, async input => format(await safe(() => ops.propose(input))));
  if (working) {
    server.registerTool('bleib_working_rules', { description: 'Read your approved working rules for this tool and project. Ask the person to review the request in the bleib toolbar if prompted.' },
      async () => format(await safe(working)));
    server.registerResource('working-rules', 'bleib://working-rules', { mimeType: 'text/plain', title: 'Working rules' }, async uri => ({
      contents: [{ uri: uri.href, mimeType: 'text/plain', text: format(await safe(working)).content.map(item => item.type === 'text' ? item.text : '').join('\n') }],
    }));
  }
  return server;
}

class WorkingRulesStdio extends StdioServerTransport {
  constructor(private readRules: () => Promise<ToolReply>) { super(); }

  override async send(message: JSONRPCMessage) {
    if ('result' in message && InitializeResultSchema.safeParse(message.result).success) {
      const rules = await safe(this.readRules);
      const base = typeof message.result.instructions === 'string' ? message.result.instructions : '';
      const instructions = rules.state === 'released' && Buffer.byteLength(rules.content) <= rulesDeliveryLimit
        ? base + '\n\nWorking rules from the person using this tool:\n' + rules.content
        : rules.state === 'approval_required' ? base + '\nWorking rules are waiting for approval. Use bleib_working_rules after the person decides.' : base;
      return super.send({ ...message, result: { ...message.result, instructions } });
    }
    return super.send(message);
  }
}

function bearer(req: IncomingMessage) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  return credentialPattern.test(token) ? token : '';
}

const sessionLifetime = 30 * 60 * 1000;
const sessionLimit = 128;
const sessionsPerPairing = 4;
interface Session {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  tokenHash: string;
  touched: number;
}

export class McpHttp {
  private sessions = new Map<string, Session>();
  private opening = new Map<string, number>();
  private openingCount = 0;

  constructor(private wallet: Wallet) {}

  async handle(req: IncomingMessage, res: ServerResponse) {
    const token = bearer(req);
    if (!token) return json(res, 401, { state: 'denied' });
    const tokenHash = sha256(token);
    const now = Date.now();
    for (const [id, session] of this.sessions) {
      if (session.touched + sessionLifetime <= now) {
        this.sessions.delete(id);
        await session.server.close();
      }
    }

    const id = req.headers['mcp-session-id'];
    if (typeof id === 'string') {
      const session = this.sessions.get(id);
      if (!session) return json(res, 404, { state: 'unavailable' });
      if (!equal(session.tokenHash, tokenHash)) return json(res, 401, { state: 'denied' });
      session.touched = now;
      const message = req.method === 'POST' ? await jsonBody(req) : undefined;
      return session.transport.handleRequest(req, res, message);
    }

    if (req.method !== 'POST') return json(res, 400, { state: 'denied' });
    const message = await jsonBody(req);
    if (!isInitializeRequest(message)) return json(res, 400, { state: 'denied' });
    if ((await this.wallet.status(token)).state !== 'ready') return json(res, 401, { state: 'denied' });
    const opening = this.opening.get(tokenHash) ?? 0;
    const active = [...this.sessions.values()].filter(session => equal(session.tokenHash, tokenHash)).length;
    if (active + opening >= sessionsPerPairing || this.sessions.size + this.openingCount >= sessionLimit) {
      return json(res, 503, { state: 'unavailable' });
    }
    this.opening.set(tokenHash, opening + 1);
    this.openingCount++;

    const server = createMcp(operations(this.wallet, token));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: id => { this.sessions.set(id, { server, transport, tokenHash, touched: now }); },
    });
    transport.onclose = () => { if (transport.sessionId) this.sessions.delete(transport.sessionId); };
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, message);
    } finally {
      this.openingCount--;
      const remaining = (this.opening.get(tokenHash) ?? 1) - 1;
      if (remaining) this.opening.set(tokenHash, remaining);
      else this.opening.delete(tokenHash);
      if (!transport.sessionId) await server.close();
    }
  }

  async close() {
    await Promise.all([...this.sessions.values()].map(session => session.server.close()));
    this.sessions.clear();
  }
}

const bridgeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }).strict(),
  z.object({ action: z.literal('ask'), input: askSchema }).strict(),
  z.object({ action: z.literal('propose'), input: proposeSchema }).strict(),
]);
type BridgeRequest = z.infer<typeof bridgeSchema>;

export async function handleBridge(wallet: Wallet, req: IncomingMessage, res: ServerResponse) {
  const credential = bearer(req);
  if (!credential) return json(res, 401, { state: 'denied' });
  const parsed = bridgeSchema.safeParse(await jsonBody(req));
  if (!parsed.success) return json(res, 400, { state: 'denied' });
  const ops = operations(wallet, credential);
  const request = parsed.data;
  const result = await safe(() => {
    switch (request.action) {
      case 'status': return ops.status();
      case 'ask': return ops.ask(request.input);
      case 'propose': return ops.propose(request.input);
    }
  });
  return json(res, 200, result);
}

export async function serveStdio(home: string, credential: string) {
  function send(request: BridgeRequest): Promise<ToolReply> {
    if (!credentialPattern.test(credential)) return Promise.resolve({ state: 'denied' });
    return safe(() => localAgentRequest(home, credential, request));
  }

  const server = createMcp({
    status: () => send({ action: 'status' }),
    ask: input => send({ action: 'ask', input }),
    propose: input => send({ action: 'propose', input }),
  });
  await server.connect(new StdioServerTransport());
}

export async function serveExtensionStdio(root: string, client: string) {
  async function send(request: McpRequest): Promise<ToolReply> {
    const parsed = mcpRequest.safeParse(request);
    if (!parsed.success) return { state: 'denied' };
    return safe(() => extensionRequest(root, client, parsed.data));
  }
  const project = codingClient.safeParse(client).success && (async () => {
    const cwd = await realpath(process.cwd());
    return cwd === await realpath(homedir()) ? { projects: [] } : workingProject(cwd);
  })().catch(() => ({ projects: [] }));
  const working = mcpClientSchema.safeParse(client).success ? async () => {
    const { projects, project: name } = { projects: [], project: undefined, ...await project };
    return send({ action: 'working-rules', mode: 'session', projects, project: name });
  } : undefined;
  const server = createMcp({
    status: () => send({ action: 'status' }),
    ask: input => send({ action: 'ask', input }),
    propose: input => send({ action: 'propose', input }),
  }, true, working);
  await server.connect(working ? new WorkingRulesStdio(working) : new StdioServerTransport());
}
