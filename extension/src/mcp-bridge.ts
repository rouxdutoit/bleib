import {
  connectionCode, mcpEnvelope, mcpHost, mcpPacket, openMcp, packetLifetime, sealMcp,
  type McpEnvelope, type McpReply, type McpRequest,
} from '../../wallet/src/mcp-protocol';
import type { ToolReply } from '../../wallet/src/domain';
import type { WalletCore } from '../../wallet/src/wallet-core';
import { appConnectionsKey } from './mcp-command';
import { reply } from './messages';
import { memoryStorage, type BrowserVault } from './vault-session';

const mcpPermission: chrome.permissions.Permissions = { permissions: ['nativeMessaging'] };
const mcpPendingChanged = 'mcpPendingChanged';
const enabledKey = 'mcpEnabled';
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
  }
}

export class McpBridge {
  private port?: chrome.runtime.Port;
  private starting = false;
  private queued = 0;

  constructor(private vault: BrowserVault, private enqueue: (task: () => Promise<void>) => Promise<void>,
    private epoch: () => number) {}

  async pair(code: unknown) {
    const parsed = connectionCode.safeParse(code);
    if (!parsed.success) return reply('mcp_invalid_code');
    const wallet = await this.vault.ready();
    if (!wallet || !(await this.vault.recovery())?.ready) return reply('owner_locked');
    if (!await chrome.permissions.contains(mcpPermission)) return reply('mcp_permission');
    // Chrome can grant the permission while a live worker still lacks the API binding.
    const restart = typeof chrome.runtime.connectNative !== 'function';
    await wallet.connectMcp(parsed.data.join(':'), () => this.vault.activeNow());
    await chrome.storage.local.set({ [enabledKey]: true });
    if (restart && !FIREFOX) await this.retry();
    else if (!restart) await this.start();
    return { state: 'owner_ok', value: { restart } };
  }

  async start() {
    if (this.port || this.starting) return;
    this.starting = true;
    try {
      if (!(await chrome.storage.local.get(enabledKey))[enabledKey] || !await chrome.permissions.contains(mcpPermission)) return;
      if (typeof chrome.runtime.connectNative !== 'function') return;
      const port = chrome.runtime.connectNative(mcpHost);
      this.port = port;
      port.onDisconnect.addListener(() => {
        // Reading lastError suppresses a browser warning when the host is not installed yet.
        void chrome.runtime.lastError;
        if (this.port !== port) return;
        this.port = undefined;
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
    port?.disconnect();
    if (!FIREFOX) void chrome.alarms.clear(reconnect).catch(() => {});
  }

  async alarm(name: string) {
    if (name === reconnect) await this.start();
    if (name === consentExpiry) await this.refresh();
  }

  private receive(port: chrome.runtime.Port, value: unknown) {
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
    if (!wallet || !generation || !(await this.vault.recovery())?.ready) return { state: 'locked' };
    const app = await wallet.mcpKey(envelope.recipient);
    if (!app) return { state: 'denied' };
    const { key } = app;
    const packet = mcpPacket.safeParse(await openMcp(envelope, key, envelope.recipient).catch(() => undefined));
    if (!packet.success || !await takeNonce(envelope, packet.data.expires) || epoch !== this.epoch()) return { state: 'denied' };
    const result: ToolReply = await run(wallet, key, generation, packet.data.request);
    if (result.state !== 'denied' && result.state !== 'locked' && this.vault.activeNow() && epoch === this.epoch()) {
      await this.rememberConnection(app.name, app.id);
    }
    if (result.state === 'approval_required' && result.fresh) await this.refresh().catch(() => {});
    const sealed = await sealMcp(result, key, envelope.recipient, envelope.nonce);
    return this.vault.activeNow() && this.vault.backupGeneration() === generation ? sealed : { state: 'locked' };
  }

  async pending() {
    if (!(await chrome.storage.local.get(enabledKey))[enabledKey] || !await chrome.permissions.contains(mcpPermission)) return [];
    const wallet = await this.vault.ready();
    return (await wallet?.approvals())?.filter(item => item.mcp).map(({ id, agentName, expires }) => ({ id, agentName, expires })) ?? [];
  }

  async refresh() {
    const pending = await this.pending();
    await chrome.action.setBadgeText({ text: pending.length ? '•' : '' });
    await memoryStorage.set({ [mcpPendingChanged]: crypto.randomUUID() });
    if (!FIREFOX && pending.length) await chrome.alarms.create(consentExpiry, { when: Math.min(...pending.map(item => item.expires)) });
  }
}
