import {
  connectionCode, mcpEnvelope, mcpHost, mcpPacket, nativeRuleStatus, nativeSkillReady, openMcp, packetLifetime, sealMcp,
  type McpEnvelope, type McpReply, type McpRequest,
} from '../../wallet/src/mcp-protocol';
import type { ToolReply } from '../../wallet/src/domain';
import type { WalletCore } from '../../wallet/src/wallet-core';
import { appConnectionsKey } from './mcp-command';
import { reply } from './messages';
import { memoryStorage, type BrowserVault } from './vault-session';
import { readPolicy, writePolicy } from './lock-store';
import { ruleOfferKey, ruleUpdatesKey } from './working-rule-ask';

const mcpPermission: chrome.permissions.Permissions = { permissions: ['nativeMessaging'] };
const mcpPendingChanged = 'mcpPendingChanged';
const enabledKey = 'mcpEnabled';
// Whether the app connection may start lives in the extension's own database (loop 4 security P2-4). The first check
// after the update adopts a pairing recorded in storage.local before 0.9.9; after that, storage.local is never read.
async function mcpEnabled() {
  const owned = await readPolicy<boolean>(enabledKey);
  if (owned !== undefined) return owned;
  const legacy = (await chrome.storage.local.get(enabledKey))[enabledKey] === true;
  await writePolicy(enabledKey, legacy);
  await chrome.storage.local.remove(enabledKey);
  return legacy;
}
const reconnect = 'mcp-reconnect';
const consentExpiry = 'mcp-consent-expiry';
const maxQueued = 16;
const replayLimit = 32;

async function takeNonce({ recipient, nonce }: McpEnvelope, expires: number) {
  const key = 'mcpReplay:' + recipient;
  const seen = (await memoryStorage.get(key))[key] as Record<string, number> | undefined;
  const now = Date.now();
  const active = Object.entries(seen ?? {}).filter(([, end]) => end > now);
  if (expires <= now || expires > now + packetLifetime || active.length >= replayLimit ||
      active.some(([used]) => used === nonce)) return false;
  await memoryStorage.set({ [key]: Object.fromEntries([...active, [nonce, expires]]) });
  return true;
}

function run(wallet: WalletCore, key: string, generation: string, request: McpRequest) {
  switch (request.action) {
    case 'status': return wallet.status(key);
    case 'ask': return wallet.ask(key, request.input, generation);
    case 'propose': return wallet.propose(key, request.input);
    case 'working-rules': return wallet.mcpWorkingRules(key, request, generation);
    case 'working-rules-import': return wallet.requestWorkingImport(key, request.name, request.text, request.project);
    case 'working-rule-hook-status': return wallet.mcpRuleHookStatus(key);
    case 'working-rule-observation': return wallet.observeMcpRule(key, request.draft, request.session);
  }
}

export class McpBridge {
  private port?: chrome.runtime.Port;
  private starting = false;
  private queued = 0;
  private fileWriter = false;
  // A host that announces skills also keeps ~/.agents/skills/bleib-rules current for Codex and Gemini CLI.
  private skillWriter = false;
  private synced: Record<string, string> = {};
  private writing = new Map<string, { agent: string; digest: string; name: string }>();
  private written = new Set<string>();
  private fileDirty = false;

  constructor(private vault: BrowserVault, private enqueue: (task: () => Promise<void>) => Promise<void>,
    private epoch: () => number) {}

  async pair(code: unknown, learn: boolean, sync: boolean) {
    const parsed = connectionCode.safeParse(code);
    if (!parsed.success) return reply('mcp_invalid_code');
    const wallet = await this.vault.ready();
    if (!wallet) return reply('owner_locked');
    if (!await chrome.permissions.contains(mcpPermission)) return reply('mcp_permission');
    // Chrome can grant the permission while a live worker still lacks the API binding.
    const restart = typeof chrome.runtime.connectNative !== 'function';
    await wallet.connectMcp(parsed.data.join(':'), () => this.vault.activeNow(), { learn, sync });
    await writePolicy(enabledKey, true);
    if (restart && !FIREFOX) await this.retry();
    else if (!restart) await this.start();
    await this.syncRules();
    return { state: 'owner_ok', value: { restart } };
  }

  async settings(id: unknown, learn: boolean, sync: boolean) {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/u.test(id)) return reply('invalid');
    const wallet = await this.vault.ready();
    if (!wallet || !await chrome.permissions.contains(mcpPermission)) return reply('owner_locked');
    await wallet.configureMcpRules(id, { learn, sync }, () => this.vault.activeNow());
    await this.syncRules().catch(() => {});
    return reply('owner_ok');
  }

  async updateBadge() {
    const waiting = (await this.pending()).length || Boolean(await (await this.vault.ready())?.pendingRuleOffer());
    await chrome.action.setBadgeText({ text: waiting ? '•' : '' });
  }

  async start() {
    if (this.port || this.starting) return;
    this.starting = true;
    try {
      if (!await mcpEnabled() || !await chrome.permissions.contains(mcpPermission)) return;
      if (typeof chrome.runtime.connectNative !== 'function') return;
      const port = chrome.runtime.connectNative(mcpHost);
      this.port = port;
      port.onDisconnect.addListener(() => {
        // Reading lastError suppresses a browser warning when the host is not installed yet.
        void chrome.runtime.lastError;
        if (this.port !== port) return;
        this.port = undefined;
        this.resetWriter();
        if (!FIREFOX) void this.retry().catch(() => {});
      });
      port.onMessage.addListener(value => this.receive(port, value));
      if (!FIREFOX) await chrome.alarms.clear(reconnect);
    } finally {
      this.starting = false;
    }
  }

  private async retry() {
    if (await chrome.permissions.contains(mcpPermission)) await chrome.alarms.create(reconnect, { delayInMinutes: 1 });
  }

  stop() {
    const port = this.port;
    this.port = undefined;
    this.resetWriter();
    port?.disconnect();
    if (!FIREFOX) void chrome.alarms.clear(reconnect).catch(() => {});
  }

  async alarm(name: string) {
    if (name === reconnect) await this.start();
    if (name === consentExpiry) await this.refresh();
  }

  private resetWriter() {
    this.fileWriter = false;
    this.skillWriter = false;
    this.synced = {};
    this.writing.clear();
    this.written.clear();
    this.fileDirty = false;
  }

  async syncRules(recheck = false) {
    if (recheck) this.synced = {};
    const port = this.port;
    const epoch = this.epoch();
    if (!port || !this.fileWriter || !await chrome.permissions.contains(mcpPermission)) return;
    if (this.writing.size) { this.fileDirty = true; return; }
    const wallet = await this.vault.ready();
    if (!wallet) return;
    const files = await wallet.workingRuleFiles(this.synced);
    if (!this.vault.activeNow() || this.port !== port || epoch !== this.epoch()) return;
    for (const file of files) {
      const id = crypto.randomUUID();
      this.writing.set(id, { agent: file.id, name: file.name, digest: file.digest });
      const frame = this.skillWriter
        ? { type: 'working-rule-files', id, client: file.client, content: file.content, skill: file.skill }
        : { type: 'working-rule-file', id, client: file.client, content: file.content };
      try { port.postMessage(frame); }
      catch { this.writing.delete(id); }
    }
  }

  private async fileStatus(port: chrome.runtime.Port, status: ReturnType<typeof nativeRuleStatus.parse>) {
    if (port !== this.port) return;
    if (status.type === 'working-rule-file-ready') {
      this.fileWriter = true;
      await this.syncRules();
      return;
    }
    const item = this.writing.get(status.id);
    if (!item) return;
    this.writing.delete(status.id);
    if (status.outcome !== 'failed') this.synced[item.agent] = item.digest;
    if (status.outcome === 'written') this.written.add(item.name);
    if (this.writing.size) return;
    if (this.written.size) {
      await memoryStorage.set({ [ruleUpdatesKey]: { names: [...this.written], at: Date.now() } });
      this.written.clear();
    }
    if (this.fileDirty) { this.fileDirty = false; await this.syncRules(); }
  }

  private receive(port: chrome.runtime.Port, value: unknown) {
    if (nativeSkillReady.safeParse(value).success) {
      void this.enqueue(async () => {
        if (port !== this.port) return;
        this.skillWriter = true;
        this.synced = {};
      }).catch(() => {});
      return;
    }
    const status = nativeRuleStatus.safeParse(value);
    if (status.success) {
      void this.enqueue(() => this.fileStatus(port, status.data)).catch(() => {});
      return;
    }
    if (this.queued >= maxQueued) return;
    const parsed = mcpEnvelope.safeParse(value);
    if (!parsed.success) return;
    const envelope = parsed.data;
    this.queued++;
    const epoch = this.epoch();
    void this.enqueue(async () => {
      if (this.port !== port) return;
      const response = await this.handle(envelope, epoch).catch((): McpReply => ({ state: 'unavailable' }));
      if (this.port !== port) return;
      const current = epoch === this.epoch() && await chrome.permissions.contains(mcpPermission) && epoch === this.epoch();
      const result = !current ? { state: 'denied' } : 'nonce' in response && !this.vault.activeNow() ? { state: 'locked' } : response;
      port.postMessage({ request: envelope.nonce, reply: result });
    }).catch(() => {}).finally(() => { this.queued--; });
  }

  async connections() {
    if (!this.vault.activeNow() || !await chrome.permissions.contains(mcpPermission)) return {};
    return ((await memoryStorage.get(appConnectionsKey))[appConnectionsKey] ?? {}) as Record<string, string>;
  }

  private async rememberConnection(name: string, id: string) {
    const seen = await this.connections();
    if (seen[name] !== id) await memoryStorage.set({ [appConnectionsKey]: { ...seen, [name]: id } });
  }

  private async handle(envelope: McpEnvelope, epoch: number): Promise<McpReply> {
    const wallet = await this.vault.ready();
    const generation = this.vault.backupGeneration();
    if (!wallet || !generation) return { state: 'locked' };
    const app = await wallet.mcpKey(envelope.recipient);
    if (!app) return { state: 'denied' };
    const { key } = app;
    const packet = mcpPacket.safeParse(await openMcp(envelope, key, envelope.recipient).catch(() => undefined));
    if (!packet.success || !await takeNonce(envelope, packet.data.expires) || epoch !== this.epoch()) return { state: 'denied' };
    const result: ToolReply = await run(wallet, key, generation, packet.data.request);
    if (packet.data.request.action === 'working-rule-observation' && result.state === 'no_match' && result.ruleOffer) {
      await memoryStorage.set({ [ruleOfferKey]: crypto.randomUUID() });
      await this.updateBadge();
    }
    if (result.state !== 'denied' && result.state !== 'locked' && this.vault.activeNow() && epoch === this.epoch()) {
      await this.rememberConnection(app.name, app.id);
    }
    if (result.state === 'approval_required' && result.fresh) await this.refresh().catch(() => {});
    const sealed = await sealMcp(result, key, envelope.recipient, envelope.nonce);
    return this.vault.activeNow() && this.vault.backupGeneration() === generation ? sealed : { state: 'locked' };
  }

  async pending() {
    if (!await mcpEnabled() || !await chrome.permissions.contains(mcpPermission)) return [];
    const wallet = await this.vault.ready();
    return (await wallet?.approvals())?.filter(item => item.mcp).map(({ id, agentName, expires }) => ({ id, agentName, expires })) ?? [];
  }

  async refresh() {
    const pending = await this.pending();
    await this.updateBadge();
    await memoryStorage.set({ [mcpPendingChanged]: crypto.randomUUID() });
    if (!FIREFOX && pending.length) await chrome.alarms.create(consentExpiry, { when: Math.min(...pending.map(item => item.expires)) });
  }
}
