import { asksEveryTime, automaticSafe } from './browser-automatic.js';
import { importMetadata, type ImportMetadata } from './import-metadata.js';
import { canHandOffContext } from './draft-secrets.js';
import { byteLength, randomUUID } from './primitives.js';
import { connectionCode, mcpClients, recipientId } from './mcp-protocol.js';
import { parsePersonalRule, ruleScopeKey, workingRulesKind, type RuleFields, type RuleRow, type RuleScope } from './working-rules.js';
import { ruleFlag } from './rule-flag.js';
import { importRuleFile } from './skill-file.js';
import { packKey, projectWorkingRules, putWorkingRule, workingConflict, workingRulesFor } from './working-rule-store.js';
import { learnInstruction, ruleCandidate, sameInstruction, toldRule } from './rule-learning.js';
import { askSchema, kindSchema, proposeSchema } from './request-schema.js';
import { canonical, credentialPattern, destination, equal, kinds, normalize, secret, sensitiveKind, sha256, UserError } from './domain.js';
import type { ActivityReceipt, Agent, Approval, Ask, Destination, Entry, Grant, Kind, ObservedDestination, Preview, ProxyProtocol, Proposal, Receipt, Scope, ToolReply } from './domain.js';
import { availableToProvider, formatMemory, maxMemoryBytes, project, splitMarkdown, type ImportDialect } from './memory.js';
import type { JournalStore as Store } from './journal.js';
import { validKept, validRemoved, type BackupContents } from './backup-records.js';
import { mergeBackup, planBackupMerge } from './backup-merge.js';
import { splitPastedMemory, type MemoryApp } from './paste.js';
import { blocked, constraints, parseRule } from './policy.js';
import { exportReceipts } from './receipt-export.js';
import { summarize } from './summary.js';
import { effectiveChoice, learnedChoice, memoryCategory, memoryDefaults, observeChoice, privateMemory, memoryKind, modelSlotFits, sensitiveMemory, tidySuggestions, type MemoryCategory, type SharingChoice } from './memory-assistance.js';
import { assessFact, cleanFact, homeStatement } from './local-memory.js';
import { assessBrowserCapture } from './browser-capture.js';
import { aboutDetail, aboutFacts } from './about-line.js';
import { browserCredential, browserFacts, browserFactSensitive, browserReceiptPurpose, browserSites, projectBrowser, subsetBrowserProjection, type BrowserCommand, type BrowserSite } from './browser-memory.js';

import { alwaysAddCandidate, alwaysAddLimit, browserPicks, chosenBrowser, suggestBrowser, revalidateSuggestion, type PinScope } from './browser-suggestions.js';
import { type LocalPicker, memorySlot, pickerAbstains, templateRulesVersion, templateSlot } from './picker.js';
import { isSlot, slotLabels } from './slots.js';
import { highConfidence, learnChoices, type Observation } from './picker-learning.js';

import { applyGuidedImport, importDetails, planGuidedImport, settleImport, undoImport, type GuidedSelection, type GuidedSource, type ImportUndo, type ProviderDetail } from './provider-import.js';

import { taskAbstains, type TaskPick } from './task-rules.js';
import { searchBrowser } from './browser-search.js';

const tenMinutes = 10 * 60 * 1000;
const automaticReleaseLimit = 5;
const automaticSiteReleaseLimit = 10;
const grantLifetime = 90 * 24 * 60 * 60 * 1000;
const maxPendingPerAgent = 20;
const maxPendingProposals = 256;
const browserPurpose = 'Insert context into a chat draft';
// Starts with "Unlock" so the browser shows its own locked message (native-host ownerError).
const unlockFirst = 'Unlock your bleib with bleib unlock, then try again.';
type BrowserOffer = { agentId: string; ask: Ask; projection: Preview; observations: Observation[]; tasks: Map<string, TaskPick>; expires: number;
  approval?: { include: string; id: string; pinned: Set<string> }; removed: Set<number>; automatic: number[]; defaultAutomatic?: boolean; first: boolean; confirmedOnly?: true; pinned: Set<string>; privateEntries: Set<string> };
type BrowserPreview = { agentId: string; ask: Ask; request: string; fingerprint: string; expires: number };

type Consent = { grants: Map<Kind, Grant>; needed: Kind[] };


// A browser AI the person disconnected, once per AI and account. The newest agent for that account decides, so an
// account that has since connected again (a new consent scope gives it a new agent) never also reads as disconnected.
function disconnectedBrowserAgents(store: Store, site?: BrowserSite) {
  const newest = new Map<string, Agent>();
  for (const agent of store.agents.values()) if (agent.browserSite) newest.set(`${agent.browserSite} ${agent.destination.value}`, agent);
  return [...newest.values()].filter(agent => agent.revoked && !agent.browserConsentWithdrawn && !agent.mcpKey &&
    agent.browserCredentialVersion === 2 && (!site || agent.browserSite === site));
}

const scopeFor = (agent: Agent, kind: Kind, purpose: string): Scope => ({
  agentId: agent.id, kind, destination: agent.destination.value, purpose: normalize(purpose),
});
const sameScope = (grant: Grant, scope: Scope) =>
  grant.agentId === scope.agentId && grant.kind === scope.kind &&
  grant.destination === scope.destination && (scope.kind !== workingRulesKind || grant.purpose === scope.purpose);
const requestKey = (ask: Ask) => sha256(canonical({
  purpose: normalize(ask.purpose), kinds: ask.kinds, question: normalize(ask.question ?? ''),
}));
// Only the original explicit capture templates participate in replacement and Undo.
function replacementSlot(entry: Entry) {
  return entry.captureSlot ?? (entry.slot === 'seat' || entry.slot === 'tea' || entry.slot === 'residence' ? entry.slot : undefined);
}

const previewKey = (preview: Preview) => sha256(canonical({
  content: preview.content, entries: preview.entries, sensitiveKinds: preview.sensitiveKinds,
  releasedKinds: preview.releasedKinds, skipped: preview.skipped,
}));

function currentGrant(store: Store, scope: Scope, now: number, sensitive: boolean, request: string, fingerprint: string) {
  let allowed: Grant | undefined;
  for (const grant of store.grants.values()) {
    if (!sameScope(grant, scope) || grant.revoked) continue;
    if (grant.duration === 'denied') {
      if (!grant.purpose || grant.purpose === scope.purpose) return grant;
      continue;
    }
    if ((grant.duration === 'always' || grant.duration === 'automatic') && now - grant.lastUsed >= grantLifetime) continue;
    if (sensitive && grant.duration !== 'once') continue;
    if (sensitive && !grant.sensitive) continue;
    const preview = grant.consumePreview;
    if (grant.duration === 'once' && (!preview || preview.expires <= now ||
        preview.request !== request || preview.fingerprint !== fingerprint)) continue;
    if (!allowed || grant.duration === 'once') allowed = grant;
  }
  return allowed;
}

interface Reference {
  agentId: string; ask: Ask; fingerprint: string; grants: string[]; expires: number;
}
export const referencePrefix = 'bleib-projection:';
export const referencePattern = /^bleib-projection:([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;
const unavailableProjection = '[This bleib excerpt has expired or already been shared. Ask the wallet if you need it again.]';

export function proposalTitle(item: Proposal) {
  return item.content.split(/\r?\n/).find(line => line.trim())?.trim().replace(/[\p{Cc}\p{Cf}]/gu, '')
    .slice(0, 80) || 'Suggested note';
}

type OwnerGuard = () => boolean | Promise<boolean>;

export interface WalletPlatform {
  unlock(passphrase: string): Promise<Store>;
  verify(passphrase: string): Promise<void>;
  recoveryKit(passphrase: string, language?: 'en' | 'de'): Promise<string>;
  recover?(identity: string, passphrase: string): Promise<void>;
  migrate?(identity: string, passphrase: string, replacement: string): Promise<void>;
  finishMigration?(): Promise<void>;
  workspace?: typeof import('./workspace-import.js').readWorkspace;
  clientName?: (name: string) => string;
  clients?: typeof import('./client-connect.js').installedClients;
  writeClient?: (name: string, digest: string, credential: string, cli: string) =>
    Promise<{ status: 'added' | 'updated' | 'unchanged'; replaced?: string } | void>;
}

type AppSource = { id: string; name: string };

export type WalletOptions = {
  idleMs: number;
  now?: () => number;
  onLock?: () => void;
  picker: LocalPicker;
  absoluteMs?: number;
  acknowledgeBrowserWrites?: boolean;
  kindScopedBrowserAutomatic?: boolean;
  browserAutomaticDefault?: boolean;
  routes?: Partial<Record<ProxyProtocol, Omit<ObservedDestination, 'model'>>>;
};

// Timers overflow past 2^31 - 1 ms and fire at once. A longer deadline (the browser's "Never") wakes early and finds
// nothing to lock, since every action checks the deadline itself.
const longestTimer = 2 ** 31 - 1;

function schedule(callback: () => void, delay: number) {
  const timer = setTimeout(callback, Math.min(delay, longestTimer));
  if (typeof timer !== 'number') timer.unref();
  return timer;
}

// A like or habit with nothing sensitive in its words: Preferences by its words, in no kind the person keeps Private.
function everydayLike(store: Store, note: string, assessment: ReturnType<typeof assessBrowserCapture>) {
  const defaults = memoryDefaults(note);
  return defaults.kind === 'preferences' && !browserFactSensitive(store, defaults, note) &&
    (assessment.kind === 'private' || !sensitiveKind(assessment.kind) || automaticSafe({ kind: defaults.kind }, note));
}

// Whether bleib already keeps an everyday memory it heard in a chat, so the person has seen it do so.
const keptFromChat = (store: Store) => [...store.entries.values()].some(entry =>
  entry.automaticCapture && entry.captureAgentId !== undefined && entry.captureAgentId !== 'owner' && !entry.supersededBy);

export class WalletCore {
  #state?: Store;
  #references = new Map<string, Reference>();
  #slotMigration?: Store;
  #addUndo = new Map<string, { agentId: string; observations: Observation[]; expires: number }>();
  #browserOffers = new Map<string, BrowserOffer>();
  // "Add {category} details in {AI} by yourself from now on?", offered after the third Add of a category in an account.
  #alwaysOffers = new Map<string, { agentId: string; category: MemoryCategory; expires: number }>();
  #browserPreviews = new Map<string, BrowserPreview>();
  #scopedApprovals = new Set<string>();
  #captureOffers = new Map<string, { agentId: string; digest: string; expires: number; replaces?: { id: string; version: number } }>();
  #confirmedCaptureUndo = new Map<string, { agentId: string; id: string; expires: number }>();
  #importUndo = new Map<string, ImportUndo>();
  #workingImports = new Map<string, { name: string; rows: RuleRow[]; expires: number; agent?: AppSource }>();
  #ruleOffers = new Map<string, { text: string; scope: string; expires: number; explicit: boolean; agent?: AppSource }>();
  #ruleUndo = new Map<string, { id: string; scope: string; expires: number }>();
  #tidyUndo = new Map<string, { rows: Entry[]; deleted: Set<string>; reviewedAt: number; expires: number }>();
  #deletionUndo = new Map<string, { entries: Entry[]; expires: number }>();
  #queue = Promise.resolve();
  #deadline = 0;
  #absoluteDeadline = Infinity;
  #timer?: ReturnType<typeof setTimeout>;
  #deletionTimer?: ReturnType<typeof setTimeout>;
  #verificationPending = false;
  #verificationFailures = 0;
  #verifyAfter = 0;

  constructor(readonly home: string, private readonly platform: WalletPlatform, private readonly options: WalletOptions) {}

  private now() {
    return (this.options.now ?? Date.now)();
  }

  private serial<T>(action: () => Promise<T> | T): Promise<T> {
    const work = this.#queue.then(async () => {
      try {
        if (this.#state && this.#deadline <= this.now()) await this.lockState();
        else await this.expireDeletions();
        return await action();
      } catch (error) {
        if (!(error instanceof UserError)) this.close();
        throw error;
      }
    });
    this.#queue = work.then(() => {}, () => {});
    return work;
  }

  private touch() {
    clearTimeout(this.#timer);
    const delay = Math.min(this.options.idleMs, this.#absoluteDeadline - this.now());
    this.#deadline = this.now() + delay;
    this.#timer = schedule(() => {
      void this.serial(() => {}).catch(() => {});
    }, delay);
  }

  private async lockState() {
    try {
      await this.#state?.purgeDeletions(Infinity);
    } finally {
      this.close();
    }
  }

  // A new unlock method rewrites the vault's root, so deletions still waiting for Undo are written first, with the
  // root they were made under; written afterwards they would clash with the new one and lock the wallet.
  settleDeletions() {
    return this.serial(async () => {
      await this.#state?.purgeDeletions(Infinity);
      this.#deletionUndo.clear();
      this.#tidyUndo.clear();
      this.scheduleDeletion();
    });
  }

  private scheduleDeletion() {
    clearTimeout(this.#deletionTimer);
    if (!this.#deletionUndo.size && !this.#tidyUndo.size) return;
    let expiry = Infinity;
    for (const records of [this.#deletionUndo, this.#tidyUndo]) {
      for (const item of records.values()) expiry = Math.min(expiry, item.expires);
    }
    this.#deletionTimer = schedule(() => {
      void this.serial(() => {}).catch(() => {});
    }, Math.max(1, expiry - this.now()));
  }

  private async expireDeletions() {
    const now = this.now();
    const expired = [...this.#deletionUndo].filter(([, item]) => item.expires <= now);
    const expiredTidy = [...this.#tidyUndo].filter(([, item]) => item.expires <= now);
    if (!expired.length && !expiredTidy.length) return;
    await this.#state?.purgeDeletions(now);
    for (const [token] of expired) this.#deletionUndo.delete(token);
    for (const [token] of expiredTidy) this.#tidyUndo.delete(token);
    this.scheduleDeletion();
  }

  private close() {
    clearTimeout(this.#timer);
    clearTimeout(this.#deletionTimer);
    this.#state?.close();
    this.#state = undefined;
    this.#absoluteDeadline = Infinity;
    this.#slotMigration = undefined;
    this.#references.clear();
    this.#browserPreviews.clear();
    this.#scopedApprovals.clear();
    this.#browserOffers.clear();
    this.#addUndo.clear();
    this.#captureOffers.clear();
    this.#confirmedCaptureUndo.clear();
    this.#deletionUndo.clear();
    this.#tidyUndo.clear();
    this.#importUndo.clear();
    this.#workingImports.clear();
    this.#ruleOffers.clear();
    this.#ruleUndo.clear();
    this.options.onLock?.();
  }

  private async verify<T>(work: () => Promise<T>) {
    if (this.#verifyAfter > this.now()) throw new UserError('Wait a moment before trying again.');
    try {
      const result = await work();
      this.#verificationFailures = 0;
      this.#verifyAfter = 0;
      return result;
    } catch (error) {
      this.#verificationFailures++;
      this.#verifyAfter = this.now() + Math.min(60_000, 1000 * 2 ** Math.min(this.#verificationFailures - 1, 6));
      throw error;
    }
  }

  resume(store: Store, deadline: number) {
    return this.serial(() => {
      if (this.#state || deadline <= this.now()) { store.close(); return; }
      this.#state = store;
      this.#absoluteDeadline = deadline;
      this.touch();
      this.startTemplateMigration(store);
    });
  }

  // The browser keeps the idle deadline; each real use moves it, and the wallet never outlives it.
  extend(deadline: number) {
    return this.serial(() => {
      if (!this.#state || deadline <= this.now()) return;
      this.#absoluteDeadline = deadline;
      this.touch();
    });
  }

  private live() {
    return !!this.#state && this.#deadline > this.now();
  }

  async unlock<T = undefined>(passphrase: string, activated?: () => T) {
    if (this.#verificationPending) throw new UserError('Wait for your current unlock attempt to finish.');
    this.#verificationPending = true;
    try {
      return await this.serial(async () => {
        if (this.#state) {
          await this.verify(() => this.platform.verify(passphrase));
          await this.verified(this.#state);
        } else {
          this.#state = await this.verify(() => this.platform.unlock(passphrase));
          this.#absoluteDeadline = this.now() + (this.options.absoluteMs ?? Infinity);
          this.startTemplateMigration(this.#state);
        }
        this.touch();
        return activated?.();
      });
    } finally {
      this.#verificationPending = false;
    }
  }

  fresh(passphrase: string | undefined, authorize?: OwnerGuard): OwnerGuard {
    return async () => {
      if (!passphrase) throw new UserError('Confirm this action with your passphrase.');
      if (authorize && !await authorize()) return false;
      await this.verify(() => this.platform.verify(passphrase));
      return Boolean(this.#state && this.#deadline > this.now() && (!authorize || await authorize()));
    };
  }

  exportRecovery(passphrase: string, authorize?: OwnerGuard, language?: 'en' | 'de') {
    return this.owner(() => this.platform.recoveryKit(passphrase, language), authorize);
  }

  lock(authorize?: OwnerGuard) {
    return this.serial(async () => {
      if (authorize && !await authorize()) throw new UserError(unlockFirst);
      await this.lockState();
    });
  }

  recover(identity: string, passphrase: string) {
    return this.serial(async () => {
      if (!this.platform.recover) throw new UserError('This recovery action is unavailable.');
      await this.platform.recover(identity, passphrase);
      await this.lockState();
    });
  }

  migrate(oldPassphrase: string, identity: string, newPassphrase: string) {
    return this.serial(async () => {
      if (!this.platform.migrate) throw new UserError('This recovery action is unavailable.');
      await this.platform.migrate(identity, oldPassphrase, newPassphrase);
      this.close();
    });
  }

  finishMigration() {
    return this.owner(() => this.platform.finishMigration?.());
  }

  private owner<T>(action: (state: Store, now: number) => Promise<T> | T, authorize?: OwnerGuard) {
    return this.serial(async () => {
      if (!this.#state || (authorize && !await authorize())) throw new UserError(unlockFirst);
      this.touch();
      return action(this.#state, this.now());
    });
  }

  ownerStatus() {
    return this.serial(() => ({ unlocked: Boolean(this.#state) }));
  }

  importWorkspace(path: string, dialect: ImportDialect) {
    return this.owner(async (state, now) => {
      if (!this.platform.workspace) throw new UserError('This import is unavailable.');
      const files = await this.platform.workspace(path, dialect);
      const entries = [];
      const updated = new Date(now).toISOString();
      for (const { body, metadata, name, sourceDigest, ...entry } of files) {
        const existing = Array.from(state.entries.values()).find(current => current.sourceId === entry.sourceId);
        // Import is additive. The local editor owns existing notes, including recategorization.
        if (existing) continue;
        const id = randomUUID();
        const markdown = formatMemory(body, metadata, {
          id, title: entry.title, kind: entry.kind, sensitive: entry.sensitive,
          updated, created: updated, importedFrom: { format: dialect, file: name, digest: sourceDigest },
        });
        entries.push(await state.putEntry({ ...entry, id, version: 1, slot: await this.classifySlot(body) }, markdown));
      }
      if (entries.length) await state.commit({ entries });
      return { imported: entries.length, skipped: files.length - entries.length };
    });
  }

  installedClients(authorize?: OwnerGuard) {
    return this.owner(() => this.platform.clients?.() ?? [], authorize);
  }

  connectClient(name: string, digest: string, place: string, cli: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const client = this.platform.clientName?.(name);
      const detected = (await this.platform.clients?.())?.find(item => item.client === client && item.digest === digest);
      if (!detected || !this.platform.writeClient) throw new UserError('Refresh the installed tools before connecting.');
      const credential = secret();
      const agent: Agent = { id: randomUUID(), name: detected.name, destination: destination(place),
        credentialHash: sha256(credential), revoked: false };
      await store.commit({ agents: [agent] });
      let written;
      try {
        written = await this.platform.writeClient(detected.client, digest, credential, cli);
      } catch (error) {
        await store.commit({ agents: [{ ...agent, revoked: true }] });
        throw error;
      }
      // An update after a Node.js update took the old credential out of the app, so its agent is revoked with it.
      const hash = written?.replaced;
      const replaced = hash ? [...store.agents.values()].find(item => !item.revoked && equal(item.credentialHash, hash)) : undefined;
      if (replaced) {
        await store.commit({ agents: [{ ...replaced, mcpKey: undefined, revoked: true }],
          approvals: [...store.approvals.values()].filter(item => item.agentId === replaced.id && !item.decided)
            .map(item => ({ ...item, decided: true })) });
      }
      return { name: agent.name, connectedAt: new Date(now).toISOString(), status: written?.status ?? 'added',
        ...(replaced && { replaced: replaced.name }) };
    }, authorize);
  }

  pair(name: string, place: string, model?: string, protocol?: ProxyProtocol, authorize?: OwnerGuard) {
    return this.owner(async (state, now) => {
      const cleanName = name.trim();
      if (!cleanName || cleanName.length > 100 || /[\p{Cc}\p{Cf}]/u.test(cleanName)) {
        throw new UserError('Enter an agent name of 1 to 100 characters.');
      }
      const target = destination(place, model);
      if (protocol) {
        const route = this.options.routes?.[protocol];
        if (!route || !this.matchesRoute(target, route)) throw new UserError('The configured proxy does not match this destination.');
        target.proxy = { protocol, origin: route.origin };
      }
      const code = secret(18);
      await state.commit({ pairings: [{
        id: randomUUID(), name: cleanName, destination: target, codeHash: sha256(code),
        expires: now + tenMinutes, used: false,
      }] });
      return { code, name: cleanName, expiresInMinutes: 10 };
    }, authorize);
  }

  connectBrowser(authorize: OwnerGuard) {
    return this.owner(async store => {
      const credential = secret();
      await store.commit({ agents: this.browserAgents(credential) });
      return credential;
    }, authorize);
  }

  private browserAgents(credential: string): Agent[] {
    return (Object.keys(browserSites) as BrowserSite[]).map(site => ({
      id: randomUUID(), name: browserSites[site].name, browserSite: site, browserCredentialVersion: 2,
      destination: destination(`provider:${browserSites[site].name}`),
      credentialHash: sha256(browserCredential(credential, site)), revoked: false,
    }));
  }

  browserCredentialFor(site: BrowserSite, credential: string, account?: string) {
    return this.serial(async () => {
      const state = this.#state;
      if (!state) return { state: 'locked' } as const;
      const hash = sha256(credential);
      const existing = [...state.agents.values()].find(agent => agent.browserSite === site &&
        equal(agent.credentialHash, hash) && !agent.browserConsentWithdrawn);
      if (existing) return { state: existing.revoked ? 'denied' : 'ready' } as const;
      if (state.agents.size >= 100) return { state: 'unavailable' } as const;
      const name = browserSites[site].name;
      const target = destination(`provider:${name}`);
      if (account) target.value += `/${account}`;
      await state.commit({ agents: [{ id: randomUUID(), name, browserSite: site, browserCredentialVersion: 2,
        destination: target, credentialHash: hash, revoked: false, ...(!account ? { browserRecipientUnknown: true } : {}) }] });
      return { state: 'ready' } as const;
    });
  }

  browserOverview() {
    return this.serial(() => this.#state ? this.reviewOverview(this.#state) : { state: 'locked' } as const);
  }

  private reviewOverview(store: Store) {
    const count = [...store.proposals.values()].filter(item => !item.status && !item.importId).length;
    const summary = this.sharingSummary(store, this.now());
    return { state: 'ready' as const, count: this.now() - store.reviewShownAt >= 7 * 24 * 60 * 60_000 ? count : 0,
      summary: summary.summary + ' ' + summary.reassurance, week: { agents: summary.agents, facts: summary.facts, privacy: summary.privacy } };
  }

  private activePairing(code: string) {
    if (!this.#state) throw new UserError(unlockFirst);
    const digest = sha256(code.trim());
    const store = this.#state;
    const pairing = [...store.pairings.values()].find(item =>
      !item.browser && item.expires > this.now() && !item.used && equal(item.codeHash, digest));
    if (!pairing) throw new UserError('That pairing code doesn’t work, so run bleib pair for a new one.');
    return { store, pairing };
  }

  redeem(code: string) {
    return this.serial(async () => {
      const { store, pairing } = this.activePairing(code);
      const credential = secret();
      const agent: Agent = {
        id: pairing.id, name: pairing.name, destination: pairing.destination,
        credentialHash: sha256(credential), revoked: false,
      };
      await store.commit({ pairings: [{ ...pairing, used: true }], agents: [agent] });
      return { credential, agent: agent.name, destination: agent.destination.value, proxy: agent.destination.proxy?.protocol };
    });
  }

  connectMcp(code: string, authorize: OwnerGuard, options?: { learn?: boolean; sync?: boolean }) {
    const [, client, key] = connectionCode.parse(code);
    const name = mcpClients[client];
    return this.owner(async store => {
      const hash = sha256(key);
      if ([...store.agents.values()].some(agent => agent.credentialHash === hash)) throw new UserError('mcp_code_used');
      const replaced = [...store.agents.values()].filter(agent => agent.mcpKey && !agent.revoked && agent.name === name);
      const ids = new Set(replaced.map(agent => agent.id));
      await store.commit({
        agents: [...replaced.map(agent => ({ ...agent, mcpKey: undefined, revoked: true })),
          { id: randomUUID(), name, destination: destination(`third-party:${name}`), credentialHash: hash, revoked: false, mcpKey: key,
            ...(client !== 'claude-desktop' && options?.learn && { mcpRuleHook: true as const }),
            ...(client !== 'claude-desktop' && options?.sync && { mcpFileSync: new Date(this.now()).toISOString() }) }],
        approvals: [...store.approvals.values()].filter(item => ids.has(item.agentId) && !item.decided)
          .map(item => ({ ...item, decided: true })),
      });
    }, authorize);
  }

  mcpKey(recipient: string) {
    return this.serial(() => {
      for (const agent of this.#state?.agents.values() ?? []) {
        if (agent.mcpKey && !agent.revoked && equal(recipientId(agent.mcpKey), recipient)) {
          return { key: agent.mcpKey, id: agent.id, name: agent.name };
        }
      }
    });
  }

  configureMcpRules(id: string, options: { learn: boolean; sync: boolean }, authorize: OwnerGuard) {
    return this.owner(async (store, now) => {
      const agent = store.agents.get(id);
      if (!agent?.mcpKey || agent.revoked || agent.name === mcpClients['claude-desktop']) throw new UserError('Connect a coding tool first.');
      await store.commit({ agents: [{ ...agent, mcpRuleHook: options.learn ? true : undefined,
        mcpFileSync: options.sync ? agent.mcpFileSync ?? new Date(now).toISOString() : undefined }] });
    }, authorize);
  }

  private withAgent<T>(credential: string, action: (state: Store, agent: Agent) => Promise<T> | T, site?: BrowserSite) {
    return this.serial<T | { state: 'denied' | 'locked' }>(() => {
      if (!credentialPattern.test(credential)) return { state: 'denied' };
      const state = this.#state;
      if (!state) return { state: 'locked' };
      const digest = sha256(credential);
      const agent = Array.from(state.agents.values()).find(item => equal(item.credentialHash, digest));
      if (!agent || agent.revoked || agent.browserSite !== site || site && agent.browserCredentialVersion !== 2) return { state: 'denied' };
      return action(state, agent);
    });
  }

  status(credential: string) {
    return this.withAgent<ToolReply>(credential, (_state, agent) => ({
      state: 'ready', agent: agent.name, destination: agent.destination.value, kinds,
    }));
  }

  private async noticeRule(store: Store, draft: string, session: string, scope: string, agent?: AppSource) {
    if (store.privateKinds.has(workingRulesKind)) return;
    const candidate = ruleCandidate(draft);
    if (!candidate) return;
    const now = this.now();
    const learning = learnInstruction(store.ruleLearning, candidate, store.projectionProof('working rule session', session), now, randomUUID, Boolean(agent));
    if (!learning) return;
    await store.commit({ ruleLearning: learning.rows });
    if (!learning.offered) return;
    for (const entry of store.entries.values()) {
      if (!entry.workingRule || entry.workingRule.disabled || entry.workingRule.project || entry.supersededBy) continue;
      const saved = ruleCandidate(splitMarkdown(await store.readEntry(entry)).body.trim());
      if (saved && sameInstruction(saved, candidate)) return;
    }
    this.pruneRuleOffers(now);
    const ticket = randomUUID();
    if (this.#ruleOffers.size >= 8) this.#ruleOffers.delete(this.#ruleOffers.keys().next().value!);
    const explicit = candidate.explicit && !agent;
    this.#ruleOffers.set(ticket, { text: candidate.text, scope, expires: now + tenMinutes, explicit, agent });
    return { ticket, text: candidate.text, explicit };
  }

  private pruneRuleOffers(now: number) {
    for (const [id, offer] of this.#ruleOffers) if (offer.expires <= now) this.#ruleOffers.delete(id);
    for (const [id, undo] of this.#ruleUndo) if (undo.expires <= now) this.#ruleUndo.delete(id);
  }

  observeBrowserRule(draft: string, session: string, scope: string) {
    return this.serial(() => this.#state && this.noticeRule(this.#state, draft, session, scope));
  }

  observeMcpRule(credential: string, draft: string, session: string) {
    return this.withAgent<ToolReply>(credential, async (store, agent) => {
      if (!agent.mcpRuleHook) return { state: 'denied' };
      const offered = await this.noticeRule(store, draft, agent.id + ':' + session, 'popup', { id: agent.id, name: agent.name });
      return { state: 'no_match', ...(offered && { ruleOffer: true }) };
    });
  }

  mcpRuleHookStatus(credential: string) {
    return this.withAgent<ToolReply>(credential, (store, agent) =>
      agent.mcpKey && agent.mcpRuleHook && !store.privateKinds.has(workingRulesKind) ? { state: 'no_match' } : { state: 'denied' });
  }

  pendingRuleOffer() {
    return this.serial(() => {
      this.pruneRuleOffers(this.now());
      const offer = [...this.#ruleOffers].find(([, item]) => item.scope === 'popup');
      return this.#state && offer ? { ticket: offer[0], text: offer[1].text, explicit: offer[1].explicit, from: offer[1].agent?.name } : undefined;
    });
  }

  decideRuleOffer(ticket: string, scope: string, edited?: string, undo = false) {
    return this.serial(async () => {
      const store = this.#state;
      const now = this.now();
      this.pruneRuleOffers(now);
      if (!store) return { state: 'locked' };
      if (undo) {
        const saved = this.#ruleUndo.get(ticket);
        if (!saved || saved.scope !== scope || store.entries.get(saved.id)?.version !== 1) return { state: 'stale' };
        await store.commit({ deletions: [{ id: saved.id, expires: now }] });
        this.#ruleUndo.delete(ticket);
        return { state: 'undone' };
      }
      const offer = this.#ruleOffers.get(ticket);
      if (offer?.scope !== scope) return { state: 'stale' };
      if (edited === undefined) {
        this.#ruleOffers.delete(ticket);
        return { state: 'dismissed' };
      }
      const candidate = ruleCandidate(edited);
      if (!candidate || store.privateKinds.has(workingRulesKind)) return { state: 'invalid' };
      // A rule learned from an app's prompts stays with that app until the owner edits it.
      const entry = await putWorkingRule(store, candidate.text, offer.agent ? { target: 'coding', from: offer.agent.id } : { target: 'all' }, now);
      await store.commit({ entries: [entry] });
      this.#ruleOffers.delete(ticket);
      if (this.#ruleUndo.size >= 8) this.#ruleUndo.delete(this.#ruleUndo.keys().next().value!);
      this.#ruleUndo.set(ticket, { id: entry.id, scope, expires: now + tenMinutes });
      return { state: 'saved', text: candidate.text, id: entry.id, version: entry.version };
    });
  }

  ask(credential: string, input: Ask, mcpSession?: string) {
    return this.withAgent<ToolReply>(credential, async (store, agent) => {
      if (Boolean(agent.mcpKey) !== Boolean(mcpSession)) return { state: 'denied' };
      const parsed = askSchema.parse(input);
      const ask = { ...parsed, kinds: [...new Set(parsed.kinds)].sort() };
      const now = this.now();
      const projection = await project(store, ask, now);
      if (blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds })) return { state: 'denied' };
      const request = mcpSession ? sha256(canonical([mcpSession, requestKey(ask)])) : requestKey(ask);
      const fingerprint = previewKey(projection);
      const consent = this.consent(store, agent, ask, projection, now, request);
      if (!consent) return { state: 'denied' };
      const { grants, needed } = consent;
      if (needed.length) {
        const result = await this.requestApproval(store, agent, ask, projection, needed, request, fingerprint, now,
          undefined, mcpSession ? true : undefined);
        if (mcpSession && result.state === 'approval_required') this.trackScopedApproval(store, result.grant_request_id, now);
        return result;
      }
      const limits = constraints(store.rules.values(), ask);
      if (!projection.content) {
        // A once decision covers one attempt, even when the attempt had no matching excerpt.
        const used = Array.from(grants.values()).filter(grant => grant.consumePreview);
        if (used.length) await store.commit({ grants: used.map(grant => this.usedGrant(grant, now, false)) });
        return { state: 'no_match', ...(limits.length ? { constraints: limits } : {}) };
      }
      if (!canHandOffContext(projection.content)) return { state: 'denied' };
      if (agent.destination.proxy) {
        return this.prepareReference(store, agent, ask, fingerprint, grants, now, limits);
      }
      const receipt = this.makeReceipt(store, agent, ask, projection, grants, now, store.lastReceipt);
      await store.commit({ receipts: [receipt], grants: this.usedGrants(grants, projection, now) });
      if (!this.live()) return { state: 'locked' };
      return { state: 'released', receipt_id: receipt.receipt_id, content: receipt.content,
        ...(limits.length ? { constraints: limits } : {}) };
    });
  }

  private workingProjection(store: Store, now: number, scope: NonNullable<Approval['workingRules']>, agent: Agent): Promise<Preview> {
    if (scope.mode === 'remove') return Promise.resolve({ content: 'Remove the bleib block from the local rules file.',
      entries: [], releasedKinds: [workingRulesKind], sensitiveKinds: [] });
    return projectWorkingRules(store, now, scope.projects, agent.name === mcpClients['claude-desktop'] ? 'desktop' : 'coding', false, agent.id);
  }

  workingRuleFiles(seen: Readonly<Record<string, string>>) {
    return this.serial(async () => {
      const store = this.#state;
      if (!store) return [];
      const now = this.now();
      const eligible = [...store.agents.values()].filter(agent => !agent.revoked && agent.mcpKey && agent.mcpFileSync);
      if (!eligible.length) return [];
      const ask: Ask = { purpose: 'Update the local working rules file', kinds: [workingRulesKind] };
      const clientOf = (agent: Agent) => Object.entries(mcpClients).find(([, name]) => name === agent.name)?.[0];
      const updates = [];
      for (const agent of eligible) {
        const projection = await projectWorkingRules(store, now, [], 'coding', true, agent.id);
        const client = clientOf(agent);
        if (!client || client === 'claude-desktop') continue;
        const allowed = !projection.sensitiveKinds.length && canHandOffContext(projection.content) && !blocked(store.rules.values(), agent, ask);
        const content = allowed ? projection.content : '';
        const skill = client === 'claude-code' || client === 'gemini' ? content : '';
        const digest = sha256(canonical([content, skill]));
        if (seen[agent.id] === digest) continue;
        if (content) {
          const id = 'working-file:' + agent.id;
          const priorGrant = store.grants.get(id);
          if (priorGrant?.revoked && Date.parse(priorGrant.decidedAt ?? '') >= Date.parse(agent.mcpFileSync ?? '')) continue;
          const grant: Grant = { ...scopeFor(agent, workingRulesKind, ask.purpose), id,
            duration: 'automatic', sensitive: false, lastUsed: now, decidedAt: agent.mcpFileSync, revoked: false };
          const receipt = this.makeReceipt(store, agent, ask, projection, new Map([[workingRulesKind, grant]]), now, store.lastReceipt,
            undefined, undefined, undefined, undefined, { tool: agent.name, count: projection.entries.length });
          await store.commit({ grants: [grant], receipts: [receipt] });
        }
        updates.push({ client, id: agent.id, name: agent.name, digest, content, skill });
      }
      return this.live() ? updates : [];
    });
  }

  mcpWorkingRules(credential: string, input: NonNullable<Approval['workingRules']> & { operation?: string }, generation: string) {
    return this.withAgent<ToolReply>(credential, async (store, agent) => {
      if (!agent.mcpKey || agent.name === mcpClients['claude-desktop'] && (input.mode !== 'session' || input.projects.length)) return { state: 'denied' };
      const projects = [...new Set(input.projects)].sort();
      const scope = { projects, project: input.project, mode: input.mode };
      const now = this.now();
      const projection = await this.workingProjection(store, now, scope, agent);
      if (!projection.content) return { state: 'no_match' };
      if (!canHandOffContext(projection.content)) return { state: 'denied' };
      const metadata = projection.entries.map(({ id }) => store.entries.get(id)?.workingRule);
      const packs = [...new Set(metadata.flatMap(meta => meta?.pack ? [canonical([packKey(meta), meta.pack.revision, meta.pack.edition])] : []))].sort();
      const matchedProjects = scope.mode === 'session'
        ? [...new Set(metadata.flatMap(meta => meta?.project ? [ruleScopeKey(meta.project)] : []))].sort() : projects;
      const ask: Ask = { purpose: 'Working rules ' + scope.mode + ' ' + sha256(canonical([matchedProjects, packs])), kinds: [workingRulesKind] };
      if (blocked(store.rules.values(), agent, ask) || (scope.mode !== 'session' && !input.operation)) return { state: 'denied' };
      const request = sha256(canonical([generation, requestKey(ask), input.operation]));
      const consent = this.consent(store, agent, ask, projection, now, request);
      if (!consent) return { state: 'denied' };
      if (consent.needed.length) {
        const result = await this.requestApproval(store, agent, ask, projection, consent.needed, request,
          previewKey(projection), now, undefined, true, scope);
        if (result.state === 'approval_required') this.trackScopedApproval(store, result.grant_request_id, now);
        return result;
      }
      const purpose = scope.mode === 'session' ? 'Working rules' : scope.mode === 'sync' ? 'Sync working rules to a local file' : 'Remove working rules from a local file';
      const receipt = this.makeReceipt(store, agent, ask, projection, consent.grants, now, store.lastReceipt, undefined, undefined,
        purpose, undefined, { tool: agent.name, project: scope.project, count: projection.entries.length });
      await store.commit({ receipts: [receipt], grants: this.usedGrants(consent.grants, projection, now) });
      if (!this.live()) return { state: 'locked' };
      if (scope.mode === 'session') return { state: 'released', receipt_id: receipt.receipt_id, content: receipt.content };
      const remove = scope.mode === 'remove';
      return { state: 'released', receipt_id: receipt.receipt_id, content: remove ? '' : receipt.content,
        skill: '' };
    });
  }

  private consent(store: Store, agent: Agent, ask: Ask, projection: Preview, now: number, request = requestKey(ask), allowBrowserAutomatic = false, defaultAutomatic = false): Consent | undefined {
    const grants = new Map<Kind, Grant>();
    const needed: Kind[] = [];
    const fingerprint = previewKey(projection);
    const scoped = agent.browserSite && this.options.kindScopedBrowserAutomatic;
    const firstBrowserShare = agent.browserSite && !this.hasReleasedTo(store, agent.id, scoped);
    const introduced = !firstBrowserShare && (!agent.browserSite || allowBrowserAutomatic) && this.isAutomatic(store, agent, now);
    for (const kind of new Set(projection.releasedKinds)) {
      let grant = currentGrant(store, scopeFor(agent, kind, ask.purpose), now,
        projection.sensitiveKinds.includes(kind), request, fingerprint);
      if (grant?.duration === 'automatic' && !defaultAutomatic && (!introduced || scoped && !grant.decidedAt)) grant = undefined;
      if (grant?.duration === 'denied') return;
      const id = `automatic:${agent.id}:${kind}`;
      const revokedAutomatic = store.grants.get(id)?.revoked;
      if (defaultAutomatic && revokedAutomatic && grant?.duration === 'automatic') grant = undefined;
      const withdrawn = [...store.grants.values()].some(item => item.withdrawn && sameScope(item, scopeFor(agent, kind, ask.purpose)));
      if (!grant && (defaultAutomatic || kind !== workingRulesKind && introduced && !scoped) &&
          !withdrawn && !projection.sensitiveKinds.includes(kind)) {
        if (revokedAutomatic && !defaultAutomatic) return;
        if (!revokedAutomatic) grant = { ...scopeFor(agent, kind, ask.purpose), id, duration: 'automatic',
          sensitive: false, lastUsed: now, revoked: false };
      }
      if (grant) grants.set(kind, grant);
      else needed.push(kind);
    }
    return { grants, needed };
  }

  private isAutomatic(store: Store, agent: Agent, now: number) {
    if (agent.browserRecipientUnknown || agent.introduced?.destination !== agent.destination.value) return false;
    if (agent.browserSite && this.options.kindScopedBrowserAutomatic && ![...store.grants.values()].some(grant =>
        grant.agentId === agent.id && grant.destination === agent.destination.value && grant.duration === 'automatic' &&
        grant.decidedAt && !grant.revoked && now - grant.lastUsed < grantLifetime)) return false;
    let lastUse = Date.parse(agent.introduced.time);
    for (const grant of store.grants.values()) {
      if (!grant.revoked && grant.agentId === agent.id && grant.destination === agent.destination.value &&
          grant.duration === 'automatic') lastUse = Math.max(lastUse, grant.lastUsed);
    }
    return now - lastUse < grantLifetime;
  }

  private hasReleasedTo(store: Store, agentId: string, explicit = false) {
    return this.confirmedReceipts(store).some(receipt => receipt.agent_id === agentId && receipt.content &&
      (!explicit || receipt.decisions?.length && receipt.decisions.every(decision => decision.mode !== 'automatic')));
  }

  private repeatedBrowserKinds(store: Store, agent: Agent, kinds: Kind[]) {
    const needed = new Set(kinds);
    const seen = new Set<Kind>();
    const repeated = new Set<Kind>();
    for (const receipt of store.receipts.values()) {
      if (receipt.agent_id !== agent.id || receipt.destination !== agent.destination.value || !receipt.content ||
          receipt.browser_write && !store.insertedBrowserReceipts.has(receipt.receipt_id)) continue;
      for (const kind of new Set(receipt.decisions?.filter(decision => decision.mode === 'once').map(decision => decision.kind))) {
        if (!needed.has(kind) || receipt.sensitive_kinds?.includes(kind) || asksEveryTime(kind)) continue;
        if (seen.has(kind)) {
          repeated.add(kind);
          needed.delete(kind);
        } else seen.add(kind);
      }
      if (!needed.size) break;
    }
    return repeated;
  }

  private browserAutomaticChoice(store: Store, agent: Agent) {
    if (agent.browserAutomatic !== undefined) return agent.browserAutomatic;
    if (!agent.introduced && [...store.grants.values()].some(grant => grant.agentId === agent.id &&
        grant.duration === 'automatic' && grant.decidedAt && grant.revoked && !grant.withdrawn)) return false;
  }

  automatic(id: string, enabled: boolean, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const agent = store.agents.get(id);
      if (!agent || agent.revoked) throw new UserError('This AI is disconnected.');
      if (agent.browserSite && this.options.browserAutomaticDefault) {
        await store.commit({ agents: [{ ...agent, browserAutomatic: enabled }] });
        return;
      }
      const scoped = agent.browserSite && this.options.kindScopedBrowserAutomatic;
      // Codes, so the bleib window can say why the switch stays off and what to do (LOOPFIX 8: never a silent snap back).
      // (The bleib window in the browser; the desktop window and MCP tools keep the sentences.)
      const refuse = (code: string, sentence: string) => new UserError(agent.browserSite ? code : sentence);
      if (enabled && agent.browserRecipientUnknown) throw refuse('automatic_account', 'Share something with this AI once before turning on automatic sharing.');
      if (enabled && !this.hasReleasedTo(store, id, scoped)) throw refuse('automatic_share', 'Share something with this AI once before turning on automatic sharing.');
      const grants = [...store.grants.values()].filter(grant => grant.agentId === id &&
        (enabled ? grant.duration === 'automatic' && !grant.withdrawn && (!scoped || Boolean(grant.decidedAt)) : !grant.revoked &&
          (grant.duration === 'automatic' || grant.duration === 'always')));
      if (scoped && enabled && !grants.length) throw refuse('automatic_choose', 'Choose Always add for a detail in a chat first.');
      await store.commit({ agents: [{ ...agent, introduced: enabled
        ? { destination: agent.destination.value, time: new Date(now).toISOString() } : undefined }],
      grants: grants.map(grant => ({ ...grant, revoked: !enabled, lastUsed: enabled ? now : grant.lastUsed })) });
    }, authorize);
  }

  // Why the "Always add everyday details" switch can't turn on yet, as automatic() would refuse it: an account bleib can't
  // tell apart, nothing shared yet, or (Always Add by category) no category chosen with Always Add in a chat.
  private automaticBlocked(store: Store, agent: Agent): 'automatic_account' | 'automatic_share' | 'automatic_choose' | undefined {
    if (!agent.browserSite || this.options.browserAutomaticDefault) return;
    if (agent.browserRecipientUnknown) return 'automatic_account';
    const scoped = this.options.kindScopedBrowserAutomatic;
    if (!this.hasReleasedTo(store, agent.id, scoped)) return 'automatic_share';
    if (scoped && ![...store.grants.values()].some(grant => grant.agentId === agent.id && grant.duration === 'automatic' &&
      !grant.withdrawn && Boolean(grant.decidedAt))) return 'automatic_choose';
  }

  private trackScopedApproval(store: Store, approval: string, now: number) {
    for (const id of this.#scopedApprovals) {
      const old = store.approvals.get(id);
      if (!old || old.expires <= now || old.decided) this.#scopedApprovals.delete(id);
    }
    this.#scopedApprovals.add(approval);
  }

  private async requestApproval(store: Store, agent: Agent, ask: Ask, projection: Preview,
    needed: Kind[], request: string, fingerprint: string, now: number, browserSuggestion?: true, browserScoped?: true,
    workingRules?: Approval['workingRules']): Promise<ToolReply> {
    const pending = [...store.approvals.values()].filter(item =>
      item.agentId === agent.id && !item.decided && item.expires > now);
    const prior = pending.find(item => item.request === request && item.fingerprint === fingerprint &&
      canonical(item.needed) === canonical(needed));
    if (prior) return this.approvalReply(prior.id);
    if (pending.length >= maxPendingPerAgent) return { state: 'unavailable' };
    const approval: Approval = {
      ...projection, id: randomUUID(), agentId: agent.id, agentName: agent.name, destination: agent.destination,
      ask, ...(agent.browserSite ? { ownerTask: browserReceiptPurpose(agent.browserSite, ask.question, ask.language) } : {}),
      ...(browserSuggestion ? { browserSuggestion } : {}), ...(browserScoped ? { browserScoped } : {}), ...(agent.mcpKey ? { mcp: true as const } : {}), needed, request, fingerprint, expires: now + tenMinutes, decided: false,
      ...(workingRules && { workingRules }),
    };
    await store.commit({ approvals: [approval] });
    return this.approvalReply(approval.id, true);
  }

  browserStatus(credential: string) {
    return this.serial(() => {
      const store = this.#state;
      if (!store) return { state: 'locked' };
      const hash = sha256(credential);
      if ([...store.agents.values()].some(agent => agent.browserConsentWithdrawn && equal(agent.credentialHash, hash))) {
        return { state: 'consent_withdrawn' };
      }
      const sites = (Object.keys(browserSites) as BrowserSite[]).filter(site => {
        return [...store.agents.values()].some(agent => agent.browserSite === site && agent.browserCredentialVersion === 2 && !agent.revoked &&
          equal(agent.credentialHash, hash));
      });
      return sites.length ? { state: 'ready', sites } : { state: 'denied' };
    });
  }

  withdrawBrowserConsent(after: () => void) {
    return this.owner(async store => {
      const agents = [...store.agents.values()].filter(agent => agent.browserSite && !agent.browserConsentWithdrawn);
      const ids = new Set(agents.map(agent => agent.id));
      await store.commit({
        agents: agents.map(agent => ({ ...agent, revoked: true, browserConsentWithdrawn: true })),
        approvals: [...store.approvals.values()].filter(item => ids.has(item.agentId) && !item.decided)
          .map(item => ({ ...item, decided: true })),
      });
      after();
    });
  }

  previewBrowser(input: Extract<BrowserCommand, { action: 'preview' }>) {
    const { credential, site } = input;
    return this.withAgent(credential, async (store, agent) => {
      const ask = { purpose: browserPurpose, kinds: input.ask.kind ? [input.ask.kind] : [...kinds], question: input.ask.question, language: input.ask.language };
      const now = this.now();
      const projection = await projectBrowser(store, ask, now, site);
      if (!projection.content && projection.skipped?.length) {
        const receipt = this.makeReceipt(store, agent, ask, projection, new Map(), now, store.lastReceipt);
        await store.commit({ receipts: [receipt] });
        return { state: 'no_match' } as const;
      }
      if (blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds })) return { state: 'denied' } as const;
      const request = input.requestScope ? sha256(requestKey(ask) + input.requestScope) : requestKey(ask);
      const consent = this.consent(store, agent, ask, projection, now, request);
      if (!consent) return { state: 'denied' } as const;
      const fingerprint = previewKey(projection);
      if (consent.needed.length) {
        const approval = await this.requestApproval(store, agent, ask, projection, consent.needed, request, fingerprint, now,
          undefined, input.requestScope ? true : undefined);
        if (input.requestScope && approval.state === 'approval_required') {
          this.trackScopedApproval(store, approval.grant_request_id, now);
        }
        return approval;
      }
      if (!projection.content) {
        const used = this.usedGrants(consent.grants, projection, now);
        if (used.length) await store.commit({ grants: used });
        return { state: 'no_match' } as const;
      }
      for (const [key, preview] of this.#browserPreviews) {
        if (preview.expires <= now || preview.agentId === agent.id && (!input.requestScope || preview.request === request)) this.#browserPreviews.delete(key);
      }
      if (this.#browserPreviews.size >= 256) return { state: 'unavailable' } as const;
      const ticket = secret();
      this.#browserPreviews.set(ticket, { agentId: agent.id, ask, request, fingerprint, expires: now + tenMinutes });
      return { state: 'preview', content: projection.content, kinds: projection.releasedKinds, ticket,
        automatic: false } as const;
    }, site);
  }

  releaseBrowser(input: Extract<BrowserCommand, { action: 'release' }>) {
    const { credential, site, ticket } = input;
    return this.withAgent(credential, async (store, agent) => {
      const preview = this.#browserPreviews.get(ticket);
      const now = this.now();
      if (!preview || preview.agentId !== agent.id) return { state: 'stale' } as const;
      this.#browserPreviews.delete(ticket);
      const { ask } = preview;
      if (preview.expires <= now) return { state: 'stale' } as const;
      const projection = await projectBrowser(store, ask, now, site);
      const consent = this.consent(store, agent, ask, projection, now, preview.request);
      if (blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds }) ||
          !projection.content || previewKey(projection) !== preview.fingerprint || !consent || consent.needed.length) {
        return { state: 'stale' } as const;
      }
      const { grants } = consent;
      const receipt = this.makeReceipt(store, agent, ask, projection, grants, now, store.lastReceipt);
      await store.commit({ receipts: [receipt], grants: this.usedGrants(grants, projection, now) });
      return this.live() ? { state: 'released', receipt_id: receipt.receipt_id, content: receipt.content } as const : { state: 'locked' } as const;
    }, site);
  }

  private get picker() { return this.options.picker; }

  private async classifySlot(statement: string) {
    if (statement.length > 240 || pickerAbstains(statement.trim())) return 'unclassified';
    const template = templateSlot(statement);
    if (template) return template;
    const picker = await this.picker.load();
    try {
      const slot = await memorySlot(statement.trim(), picker);
      return slot !== 'unclassified' && !modelSlotFits(slot, statement) ? 'unclassified' : slot;
    } catch {
      this.picker.failed();
      return 'unclassified';
    }
  }

  private startTemplateMigration(store: Store) {
    if (store.templateRulesVersion >= templateRulesVersion) return;
    const ids = store.entries.keys();
    const batch = () => {
      if (this.#state !== store) return;
      void this.serial(() => this.#state === store && this.recheckTemplateSlots(store, ids))
        .then(more => { if (more) schedule(batch, 0); }, () => {});
    };
    schedule(batch, 0);
  }

  private async recheckTemplateSlots(store: Store, ids: Iterator<string>) {
    const entries: Entry[] = [];
    let complete = false;
    // Count inspected rows too, so a vault full of skipped or unmatched notes still yields between batches.
    for (let scanned = 0; scanned < 32; scanned++) {
      const next = ids.next();
      if (next.done) { complete = true; break; }
      const entry = store.entries.get(next.value);
      if (!entry || entry.supersededBy || entry.category ||
          entry.slot !== 'location.home' && (entry.slot !== 'unclassified' || replacementSlot(entry))) continue;
      const { body, metadata } = splitMarkdown(await store.readEntry(entry));
      const text = body.trim();
      if (metadata.x_classification_confirmed === true || text.length > 240 || pickerAbstains(text)) continue;
      const slot = templateSlot(text);
      if (slot && (entry.slot !== 'location.home' || slot === 'location.office')) entries.push({ ...entry, slot });
    }
    if (complete) await store.commit({ entries, templateRulesVersion });
    else if (entries.length) await store.commit({ entries });
    return !complete;
  }

  private startSlotMigration(store: Store) {
    if (this.#slotMigration === store) return;
    this.#slotMigration = store;
    const batch = () => {
      if (this.#state !== store) return;
      void this.serial(async () => this.#state === store && (await this.migrateSlots(store, 32)) === 32)
        .then(more => { if (more) schedule(batch, 0); }, () => {});
    };
    void this.picker.load().then(picker => { if (picker) batch(); });
  }

  private async migrateSlots(store: Store, limit: number) {
    const entries = [];
    const picker = this.picker.ready();
    for (const entry of store.entries.values()) {
      if (entry.supersededBy || entry.slot === 'unclassified' || entry.slot && isSlot(entry.slot)) continue;
      const body = splitMarkdown(await store.readEntry(entry)).body.trim();
      const slot = templateSlot(body) ?? (picker ? await this.classifySlot(body) : undefined);
      if (slot) entries.push({ ...entry, slot, captureSlot: replacementSlot(entry) });
      if (entries.length >= limit) break;
    }
    if (entries.length) await store.commit({ entries });
    return entries.length;
  }

  quietBrowser(input: Extract<BrowserCommand, { action: 'quiet' }>) {
    return this.withAgent(input.credential, async (store, agent) => {
      const ask = { purpose: browserPurpose, kinds: [...kinds], question: input.request, language: input.language };
      const now = this.now();
      const picker = this.picker.ready();
      let scores;
      if (!input.entry && picker && !pickerAbstains(input.request) && !taskAbstains(input.request)) {
        try {
          const language = input.language ?? 'en';
          scores = await picker.suggestions?.(input.request, language) ?? await picker.needs(input.request, language);
        }
        catch { this.picker.failed(); }
      }
      await this.migrateSlots(store, 32);
      this.startSlotMigration(store);
      const first = Boolean(agent.browserRecipientUnknown) || !this.hasReleasedTo(store, agent.id, this.options.kindScopedBrowserAutomatic);
      const choice = this.options.browserAutomaticDefault ? this.browserAutomaticChoice(store, agent) : undefined;
      const defaultMode = Boolean(this.options.browserAutomaticDefault && input.defaultAutomatic && !input.entry && choice !== false);
      const defaultAutomatic = defaultMode && !input.confirmedOnly && !agent.browserRecipientUnknown;
      const automaticEnabled = defaultAutomatic || !input.confirmedOnly && !first && choice !== false && this.isAutomatic(store, agent, now);
      const automaticPaused = automaticEnabled && this.browserAutomaticPaused(store, agent, now);
      const { projection, privateEntries, scored, pinned, tasks, hinted } = input.entry
        ? await chosenBrowser(store, ask, now, input.entry, input.site)
        : await suggestBrowser(store, ask, now, scores, first || automaticEnabled || input.confirmedOnly === true, entry => this.pinScope(entry, agent), input.site);
      if (blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds })) return { state: 'denied' } as const;
      const consent = this.consent(store, agent, ask, projection, now, undefined, !input.confirmedOnly, defaultAutomatic);
      if (!consent) return { state: 'denied' } as const;
      if (!projection.content) {
        if (projection.skipped?.length) {
          await store.commit({ receipts: [this.makeReceipt(store, agent, ask, projection, new Map(), now, store.lastReceipt)] });
        }
        return { state: 'no_match' } as const;
      }
      for (const [ticket, offer] of this.#browserOffers) if (offer.expires <= now) this.#browserOffers.delete(ticket);
      if (this.#browserOffers.size >= 256) return { state: 'unavailable' } as const;
      const ticket = secret();
      const observations: Observation[] = projection.entries.map(ref => {
        const value = store.entries.get(ref.id)?.slot;
        const slot = value && isSlot(value) ? value : 'unclassified';
        return { slot, score: scored.find(item => item.slot === slot)?.score ?? 0 };
      });
      // Kind-scoped Always Add adds by itself only what this draft's task needs, so the receipt can name the task.
      const scoped = this.options.kindScopedBrowserAutomatic;
      const facts = browserFacts(projection);
      const candidates = automaticEnabled ? projection.entries.flatMap((ref, index) =>
        !privateEntries.has(ref.id) && !hinted?.has(ref.id) && (!scoped || consent.grants.get(projection.releasedKinds[index]!)?.duration === 'automatic' &&
          (pinned.has(ref.id) || tasks.has(ref.id) || projection.releasedKinds[index] === workingRulesKind)) &&
          this.autoCandidate(store, agent, ref.id, facts[index]!, observations[index]!, ask.language, defaultAutomatic) ? [index] : []) : [];
      const autoSelection = subsetBrowserProjection(projection, candidates, ask.language, privateEntries);
      const eligible = candidates.length && this.hasAutomaticGrants(store, agent, ask, autoSelection, now, defaultAutomatic) ? candidates : [];
      const automatic = automaticPaused ? [] : eligible;
      const offer: BrowserOffer = { agentId: agent.id, ask, projection, observations, tasks, expires: now + tenMinutes,
        removed: new Set(), first, pinned, automatic, defaultAutomatic, privateEntries, confirmedOnly: input.confirmedOnly };
      this.#browserOffers.set(ticket, offer);
      const repeated = !first && !input.confirmedOnly
        ? this.repeatedBrowserKinds(store, agent, projection.releasedKinds) : new Set<Kind>();
      const pills = projection.entries.flatMap((ref, index) => {
        const kind = projection.releasedKinds[index]!;
        const privateDetail = privateEntries.has(ref.id);
        const entry = store.entries.get(ref.id);
        if (defaultMode && !privateDetail && entry &&
            effectiveChoice(entry, agent) !== 'ask' && this.learnedBrowserExclusion(store, agent, entry)) {
          offer.removed.add(index);
          return [];
        }
        return [privateDetail ? { index, privateDetail: true as const }
          : { index, kind, detail: facts[index] && aboutDetail(facts[index]), slot: entry?.slot,
            canAlwaysAdd: repeated.has(kind) && !asksEveryTime(kind, entry?.slot, facts[index]) &&
              (!this.options.browserAutomaticDefault || entry && automaticSafe(entry, facts[index]!)) }];
      });
      if (!pills.length) {
        this.#browserOffers.delete(ticket);
        return { state: 'no_match' } as const;
      }
      return { state: 'suggested', ticket, pills, automatic: automatic.length > 0, automaticIndices: automatic, first: first && !agent.browserRecipientUnknown } as const;
    }, input.site);
  }

  // What each detail in a live offer would share, for bleib's own private ask (founder, 30 Nov: the person must see what
  // they agree to): a Private detail's exact sentence, an everyday one's short detail as its pill shows it. Only the
  // extension's worker asks, and it hands them to bleib's own frame, never to the AI's page.
  askWordsBrowser(input: Extract<BrowserCommand, { action: 'ask-words' }>) {
    return this.withAgent(input.credential, async (store, agent) => {
      const offer = this.#browserOffers.get(input.ticket);
      if (!offer || offer.agentId !== agent.id || offer.expires <= this.now()) return { state: 'stale' } as const;
      const facts = browserFacts(offer.projection);
      const words = offer.projection.entries.flatMap((ref, index) => offer.removed.has(index) ? [] : [{
        index, kind: offer.projection.releasedKinds[index]!, slot: store.entries.get(ref.id)?.slot,
        ...offer.privateEntries.has(ref.id) ? { private: true as const, text: facts[index] ?? '' } : { text: facts[index] ? aboutDetail(facts[index]) : '' },
      }]);
      return { state: 'words', words } as const;
    }, input.site);
  }

  picksBrowser(input: Extract<BrowserCommand, { action: 'picks' }>) {
    return this.withAgent(input.credential, async (store, agent) =>
      ({ state: 'picks', picks: await browserPicks(store, this.now(), agent.id, entry => this.pinFor(entry, agent), input.site) }) as const, input.site);
  }

  searchBrowser(credential: string, site: BrowserSite, query: string) {
    return this.withAgent(credential, async (store, agent) =>
      ({ state: 'picks', ...await searchBrowser(store, this.now(), agent.id, entry => this.pinFor(entry, agent), query, site) }) as const, site);
  }

  // The account budget resets after its own confirmed send. The site budget spans accounts and sends.
  private automaticLimitUntil(store: Store, now: number, limit: number, matches: (receipt: Receipt) => boolean, checkpoints: ReadonlySet<string>) {
    for (const receipt of Array.from(store.receipts.values()).reverse()) {
      const expires = Date.parse(receipt.time) + tenMinutes;
      if (checkpoints.has(receipt.hash) || expires <= now) break;
      if (matches(receipt) && (receipt.browser_share_mode === 'automatic' || !this.options.kindScopedBrowserAutomatic &&
          receipt.decisions?.some(decision => decision.mode === 'automatic')) && --limit === 0) return expires;
    }
    return 0;
  }

  private accountAutomaticUntil(store: Store, agent: Agent, now: number) {
    return this.automaticLimitUntil(store, now, automaticReleaseLimit, receipt =>
      receipt.agent_id === agent.id && receipt.destination === agent.destination.value,
    new Set(agent.browserSendCheckpoint ? [agent.browserSendCheckpoint] : []));
  }

  private siteAutomaticUntil(store: Store, site: BrowserSite, now: number) {
    const checkpoints = new Set([...store.agents.values()].flatMap(agent =>
      agent.browserSite === site && agent.browserAutomaticResume ? [agent.browserAutomaticResume] : []));
    return this.automaticLimitUntil(store, now, automaticSiteReleaseLimit, receipt => receipt.browser_site === site, checkpoints);
  }

  private browserAutomaticPaused(store: Store, agent: Agent, now: number) {
    return Boolean(this.accountAutomaticUntil(store, agent, now) || agent.browserSite && this.siteAutomaticUntil(store, agent.browserSite, now));
  }

  private automaticPauses(store: Store, now: number) {
    const sites = new Map<BrowserSite, number>();
    const accounts = [];
    for (const agent of store.agents.values()) {
      if (!agent.browserSite || agent.revoked || agent.browserRecipientUnknown || this.browserAutomaticChoice(store, agent) === false) continue;
      if (!sites.has(agent.browserSite)) sites.set(agent.browserSite, this.siteAutomaticUntil(store, agent.browserSite, now));
      const until = this.accountAutomaticUntil(store, agent, now);
      if (until || sites.get(agent.browserSite)) accounts.push({ agent, until });
    }
    return { sites, accounts };
  }

  browserAutomaticPause(authorize?: OwnerGuard) {
    return this.owner((store, now) => {
      const { accounts, sites } = this.automaticPauses(store, now);
      return Math.max(0, ...accounts.map(({ until }) => until), ...sites.values());
    }, authorize);
  }

  resumeBrowserAutomatic(authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const { accounts, sites } = this.automaticPauses(store, now);
      const head = store.lastReceipt;
      if (!accounts.length || !head) return;
      await store.commit({ agents: accounts.map(({ agent, until }) => ({ ...agent,
        ...(until ? { browserSendCheckpoint: head } : {}),
        ...(sites.get(agent.browserSite!) ? { browserAutomaticResume: head } : {}),
      })) });
    }, authorize);
  }

  private hasAutomaticGrants(store: Store, agent: Agent, ask: Ask, projection: Preview, now: number, defaultAutomatic: boolean) {
    const consent = this.consent(store, agent, ask, projection, now, undefined, true, defaultAutomatic);
    return consent && !consent.needed.length && [...consent.grants.values()].every(grant => grant.duration === 'automatic');
  }

  private pinFor(entry: Entry, agent: Agent) {
    return effectiveChoice(entry, agent) !== 'ask' && (entry.alwaysAdd || entry.sharing?.[agent.id] === 'always');
  }

  // Always add to new chats joins every new chat; Always Add for this AI account only a draft whose task needs it.
  private pinScope(entry: Entry, agent: Agent): PinScope {
    if (!this.pinFor(entry, agent)) return false;
    return entry.alwaysAdd || !this.options.kindScopedBrowserAutomatic ? true : 'task';
  }

  private learnedBrowserExclusion(store: Store, agent: Agent, entry: Entry) {
    return Boolean(agent.browserSite && !this.pinFor(entry, agent) &&
      (store.browserSuggestionRemovals.get(agent.browserSite + ':' + entry.id)?.count ?? 0) >= 2);
  }

  private autoCandidate(store: Store, agent: Agent, id: string, sentence: string, { slot, score }: Observation, language: Ask['language'], defaultAutomatic = false) {
    const entry = store.entries.get(id);
    if (!entry || entry.workingRule?.pack || asksEveryTime(entry.kind, entry.slot, sentence) ||
        this.options.browserAutomaticDefault && !automaticSafe(entry, sentence)) return false;
    // A kind-scoped Always Add covers the memories and categories the person chose, never others learned in that kind.
    if (this.learnedBrowserExclusion(store, agent, entry)) return false;
    return !privateMemory(entry, store.privateKinds) && effectiveChoice(entry, agent) !== 'ask' && (defaultAutomatic || this.pinFor(entry, agent) ||
      entry.kind === workingRulesKind && Boolean(entry.workingRule) ||
      effectiveChoice(entry, agent) === 'always' ||
      !this.options.kindScopedBrowserAutomatic && language !== undefined && isSlot(slot) &&
        highConfidence(store.pickerLearning, { slot, score }, language));
  }

  alwaysAddEntries(authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entries = [];
      for (const entry of store.entries.values()) {
        if (await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault)) entries.push(entry);
      }
      return entries.sort((a, b) => Number(Boolean(b.alwaysAdd)) - Number(Boolean(a.alwaysAdd)));
    }, authorize);
  }

  setAlwaysAdd(id: string, version: number, enabled: boolean, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      if (!entry || entry.version !== version ||
          (enabled || !entry.alwaysAdd) && !await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault)) {
        throw new UserError('Choose a current everyday memory.');
      }
      if (enabled && !entry.alwaysAdd &&
          [...store.entries.values()].filter(item => !item.supersededBy && item.alwaysAdd).length >= alwaysAddLimit) {
        throw new UserError('Choose up to four memories to always add.');
      }
      await store.commit({ entries: [{ ...entry, alwaysAdd: enabled ? true : undefined }] });
    }, authorize);
  }

  private feedback(store: Store, offer: BrowserOffer, include: number[], mode: 'add' | 'remove' | 'dismiss') {
    return learnChoices(store.pickerLearning, offer.observations.flatMap((observation, index) => {
      const kept = include.includes(index);
      if (offer.removed.has(index) || mode === 'remove' && !kept) return [];
      return [{ ...observation, choice: mode === 'dismiss' ? 'dismissed' : mode === 'add' && kept ? 'added' : 'removed' }];
    }));
  }

  pickBrowser(input: Extract<BrowserCommand, { action: 'pick' }>) {
    return this.withAgent(input.credential, async (store, agent) => {
      const { ticket, include, mode } = input;
      const offer = this.#browserOffers.get(ticket);
      const now = this.now();
      if (!offer || offer.agentId !== agent.id || offer.expires <= now) return { state: 'stale' } as const;
      if (mode === 'remove') {
        const index = include[0];
        if (index === undefined || include.length !== 1 || !offer.projection.entries[index] ||
            offer.removed.has(index) || offer.approval) return { state: 'invalid' } as const;
        await store.commit({ pickerLearning: this.feedback(store, offer, include, 'remove') });
        offer.removed.add(index);
        return { state: 'removed' } as const;
      }
      if (mode === 'dismiss' || mode === 'cancel') {
        this.#browserOffers.delete(ticket);
        const approval = offer.approval && store.approvals.get(offer.approval.id);
        const learns = mode === 'dismiss';
        if (learns || approval && !approval.decided) await store.commit({
          ...(approval && !approval.decided ? { approvals: [{ ...approval, decided: true }] } : {}),
          ...(learns ? { pickerLearning: this.feedback(store, offer, [], 'dismiss') } : {}),
        });
        return { state: 'dismissed' } as const;
      }
      // Once the person has decided the approval (declined the Private detail), the rest of the offer may still go in
      // without it; anything it holds that needs approval asks again.
      if (offer.approval && offer.approval.include !== include.join() && store.approvals.get(offer.approval.id)?.decided !== false) offer.approval = undefined;
      if (!include.length || include.some((index, i) => !offer.projection.entries[index] || offer.removed.has(index) ||
          i > 0 && index <= include[i - 1]!) || offer.approval && offer.approval.include !== include.join()) {
        return { state: 'invalid' } as const;
      }
      const expected = subsetBrowserProjection(offer.projection, include, offer.ask.language, offer.privateEntries);
      // The rendered projection applies the more protective policy to all details of the same kind.
      expected.sensitiveKinds = expected.releasedKinds.filter(kind => expected.sensitiveKinds.includes(kind));
      const projection = await revalidateSuggestion(store, offer.ask, expected, now, offer.pinned, input.site, offer.tasks);
      if (!projection?.content || previewKey(projection) !== previewKey(expected)) return { state: 'stale' } as const;
      const ask = offer.ask;
      if (blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds })) return { state: 'denied' } as const;
      const request = sha256(requestKey(ask) + ticket);
      if (offer.confirmedOnly && mode !== 'once' && mode !== 'private') return { state: 'stale' } as const;
      // Share on a Private detail is its own choice: it releases only an ask that holds one.
      if (mode === 'private' && !projection.sensitiveKinds.length) return { state: 'stale' } as const;
      const automatic = mode === 'automatic';
      const introduce = mode === 'introduce';
      const eligible = introduce && this.options.kindScopedBrowserAutomatic
        ? this.repeatedBrowserKinds(store, agent, projection.releasedKinds) : undefined;
      const facts = browserFacts(projection);
      if (introduce && (agent.browserRecipientUnknown || projection.sensitiveKinds.length || projection.entries.some(({ id }, index) => {
        const entry = store.entries.get(id)!;
        return asksEveryTime(entry.kind, entry.slot, facts[index]) || this.options.browserAutomaticDefault && !automaticSafe(entry, facts[index]!);
      }) ||
          (eligible
            ? !projection.releasedKinds.every(kind => eligible.has(kind))
            : !offer.first || this.hasReleasedTo(store, agent.id)))) {
        return { state: 'stale' } as const;
      }
      if (automatic && this.browserAutomaticPaused(store, agent, now)) return { state: 'ask_required' } as const;
      const defaultAutomatic = automatic && offer.defaultAutomatic === true;
      if (automatic && this.options.browserAutomaticDefault && this.browserAutomaticChoice(store, agent) === false) return { state: 'stale' } as const;
      const consent = this.consent(store, agent, ask, projection, now, request, automatic, defaultAutomatic);
      if (!consent) return { state: 'denied' } as const;
      if (automatic && (include.some(index => !offer.automatic.includes(index)) || projection.sensitiveKinds.length || consent.needed.length ||
          ![...consent.grants.values()].every(grant => grant.duration === 'automatic') ||
          !include.every((index, selected) => this.autoCandidate(store, agent, offer.projection.entries[index]!.id,
            facts[selected]!, offer.observations[index]!, ask.language, defaultAutomatic)) ||
          projection.entries.some(ref => {
            const entry = store.entries.get(ref.id);
            return offer.pinned.has(ref.id) && (!entry || !this.pinFor(entry, agent));
          }))) {
        return { state: 'stale' } as const;
      }
      // The person's Add tap in the page is the consent for everyday details, on the first share to an AI too, and
      // whether or not bleib can read the chat's account: only Private details open the approval
      // window, and an unknown account only keeps automatic adding off (Always Add was refused above).
      if ((introduce || mode === 'once') && !projection.sensitiveKinds.length) {
        for (const kind of consent.needed.splice(0)) {
          consent.grants.set(kind, { ...scopeFor(agent, kind, ask.purpose), id: randomUUID(), duration: 'once',
            lastUsed: now, decidedAt: new Date(now).toISOString(), revoked: true, sensitive: false });
        }
      }
      // A Private detail in a chat is shared by the person's own tap on the ask (founder, 30 Nov): a separate, deliberate
      // yes that the extension accepts only as a trusted press on its own unobscured control, never by a key sent to the
      // composer. It decides once, for this ask, and the receipt records the tap; it never turns Always Add on.
      if (mode === 'private') {
        for (const kind of consent.needed.splice(0)) {
          consent.grants.set(kind, { ...scopeFor(agent, kind, ask.purpose), id: randomUUID(), duration: 'once',
            lastUsed: now, decidedAt: new Date(now).toISOString(), revoked: true, sensitive: projection.sensitiveKinds.includes(kind) });
        }
      }
      if (consent.needed.length) {
        if (offer.approval) return this.approvalReply(offer.approval.id);
        const result = await this.requestApproval(store, agent, ask, projection, consent.needed, request, previewKey(projection), now, true);
        if (result.state === 'approval_required') offer.approval = { include: include.join(), id: result.grant_request_id, pinned: offer.pinned };
        return result;
      }
      return this.releaseChoice(store, agent, ticket, offer, projection, consent, include, mode, now);
    }, input.site);
  }

  private async releaseChoice(store: Store, agent: Agent, ticket: string, offer: BrowserOffer, projection: Preview, consent: Consent,
    include: number[], mode: 'add' | 'once' | 'private' | 'introduce' | 'automatic', now: number) {
    const explanations = new Map<string, string[]>();
    for (const ref of projection.entries) {
      const task = offer.tasks.get(ref.id);
      if (!task) continue;
      const slots = explanations.get(task.label) ?? [];
      slots.push(slotLabels[task.slot][offer.ask.language ?? 'en']);
      explanations.set(task.label, slots);
    }
    const explanation = [...explanations].map(([label, slots]) => label + ' → ' + slots.join(', ')).join(' · ');
    const purpose = explanation.length <= 240 ? explanation : explanation.slice(0, 239).trimEnd() + '…';
    const accountHint = mode === 'automatic' && this.options.kindScopedBrowserAutomatic
      ? /\/([a-f0-9]{32})$/u.exec(agent.destination.value)?.[1] : undefined;
    if (mode === 'automatic' && this.options.kindScopedBrowserAutomatic && !accountHint) return { state: 'stale' } as const;
    const receipt = this.makeReceipt(store, agent, offer.ask, projection, consent.grants, now, store.lastReceipt, undefined, undefined, purpose, accountHint,
      undefined, mode === 'private');
    const introduced = { destination: agent.destination.value, time: new Date(now).toISOString() };
    const automaticGrants: Grant[] = mode === 'introduce' && this.options.kindScopedBrowserAutomatic
      ? [...new Set(projection.releasedKinds)].map(kind => ({ ...scopeFor(agent, kind, offer.ask.purpose),
        id: `automatic:${agent.id}:${kind}`, duration: 'automatic', sensitive: false, revoked: false,
        lastUsed: now, decidedAt: introduced.time })) : [];
    // Always Add in the chat is the same choice as Always Add on the memory: these details now add by themselves for
    // this AI, up to the limit, and the person can turn each off in their bleib.
    const alwaysEntries: Entry[] = [];
    if (mode === 'introduce' && this.options.kindScopedBrowserAutomatic) {
      let pins = [...store.entries.values()].filter(item => !item.supersededBy && this.pinFor(item, agent)).length;
      for (const ref of projection.entries) {
        const entry = store.entries.get(ref.id);
        if (!entry || entry.workingRule || this.pinFor(entry, agent) || pins >= alwaysAddLimit || !await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault)) continue;
        alwaysEntries.push({ ...entry, sharing: { ...entry.sharing, [agent.id]: 'always' } });
        pins++;
      }
    }
    const offered = mode === 'once' && !offer.confirmedOnly ? await this.thirdAddCategory(store, agent, projection, now) : undefined;
    await store.commit({ receipts: [receipt], grants: [...this.usedGrants(consent.grants, projection, now), ...automaticGrants],
      ...(alwaysEntries.length ? { entries: alwaysEntries } : {}),
      ...(mode === 'introduce' ? { agents: [{ ...agent, introduced }] } : {}),
      ...(offered ? { agents: [{ ...agent, alwaysOffered: [...agent.alwaysOffered ?? [], offered] }] } : {}),
      ...(mode !== 'automatic' ? { pickerLearning: this.feedback(store, offer, include, 'add') } : {}) });
    for (const index of include) offer.removed.add(index);
    if (mode !== 'automatic' || offer.removed.size === offer.projection.entries.length) this.#browserOffers.delete(ticket);
    for (const [key, undo] of this.#addUndo) if (undo.expires <= now) this.#addUndo.delete(key);
    if (this.#addUndo.size >= 256) this.#addUndo.delete(this.#addUndo.keys().next().value!);
    const undo = secret();
    this.#addUndo.set(undo, { agentId: agent.id, observations: include.map(index => offer.observations[index]!),
      expires: now + tenMinutes });
    let alwaysOffer: { ticket: string; category: MemoryCategory } | undefined;
    if (offered) {
      for (const [key, item] of this.#alwaysOffers) if (item.expires <= now) this.#alwaysOffers.delete(key);
      if (this.#alwaysOffers.size >= 64) this.#alwaysOffers.delete(this.#alwaysOffers.keys().next().value!);
      alwaysOffer = { ticket: secret(), category: offered };
      this.#alwaysOffers.set(alwaysOffer.ticket, { agentId: agent.id, category: offered, expires: now + tenMinutes });
    }
    return this.live() ? { state: 'released', receipt_id: receipt.receipt_id, content: receipt.content, facts: browserFacts(projection), undo,
      ...(alwaysOffer && { alwaysOffer }) } as const
      : { state: 'locked' } as const;
  }

  // The everyday category this Add makes the third the person added by hand in this AI account, if bleib may offer to
  // add it by itself: never a Private detail, never twice, never one already added by itself, never an account bleib
  // can't tell apart from another.
  private async thirdAddCategory(store: Store, agent: Agent, projection: Preview, now: number) {
    if (!agent.browserSite || !this.options.kindScopedBrowserAutomatic || agent.browserRecipientUnknown ||
        !this.hasReleasedTo(store, agent.id, true)) return;
    const categoryOf = (id: string) => {
      const entry = store.entries.get(id);
      if (!entry || entry.workingRule || privateMemory(entry, store.privateKinds) || asksEveryTime(entry.kind)) return;
      return memoryCategory(entry);
    };
    const adding = await this.alwaysAddedCategories(store, agent, now);
    const facts = browserFacts(projection);
    const candidates = new Set(projection.entries.flatMap((ref, index) => {
      const entry = store.entries.get(ref.id);
      if (!entry || asksEveryTime(entry.kind, entry.slot, facts[index]) || projection.sensitiveKinds.includes(entry.kind) ||
          this.options.browserAutomaticDefault && !automaticSafe(entry, facts[index]!)) return [];
      return [categoryOf(ref.id)].filter((category): category is MemoryCategory => Boolean(category) &&
        !agent.alwaysOffered?.includes(category!) && !adding.has(category!) && agent.memoryDefaults?.[category!] !== 'always');
    }));
    if (!candidates.size) return;
    // Earlier Adds by hand in this account that are in a draft: this one makes the third.
    const counts = new Map<MemoryCategory, number>();
    for (const receipt of store.receipts.values()) {
      if (receipt.agent_id !== agent.id || receipt.destination !== agent.destination.value || receipt.browser_share_mode ||
          !receipt.decisions?.some(decision => decision.mode === 'once') ||
          receipt.browser_write && !store.insertedBrowserReceipts.has(receipt.receipt_id)) continue;
      for (const category of new Set(receipt.entries.map(ref => categoryOf(ref.id)))) {
        if (category && candidates.has(category)) counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    return [...candidates].find(category => (counts.get(category) ?? 0) >= 2);
  }

  // One tap on the offer turns Always Add on for that category in this AI account; dismissing it leaves it off, and the
  // offer never comes back (it was recorded when it was made).
  alwaysOfferBrowser({ credential, site, ticket, accept }: Extract<BrowserCommand, { action: 'always-offer' }>) {
    return this.withAgent(credential, async (store, agent) => {
      const now = this.now();
      const item = this.#alwaysOffers.get(ticket);
      if (!item || item.agentId !== agent.id || item.expires <= now) return { state: 'stale' } as const;
      this.#alwaysOffers.delete(ticket);
      if (!accept) {
        await store.commit({ agents: [{ ...agent, memoryDefaults: { ...agent.memoryDefaults, [item.category]: 'ask' } }] });
        return { state: 'dismissed' } as const;
      }
      const kind: Kind = item.category === 'food' || item.category === 'travel' ? 'preferences' : item.category;
      if (agent.browserRecipientUnknown || sensitiveKind(kind) || store.privateKinds.has(kind) || !this.hasReleasedTo(store, agent.id, true)) {
        return { state: 'stale' } as const;
      }
      const time = new Date(now).toISOString();
      const grants: Grant[] = this.automaticKind(store, agent, kind, now) ? [] : [{ ...scopeFor(agent, kind, browserPurpose),
        id: `automatic:${agent.id}:${kind}`, duration: 'automatic', sensitive: false, revoked: false, lastUsed: now, decidedAt: time }];
      const introduced = agent.introduced?.destination === agent.destination.value ? agent.introduced
        : { destination: agent.destination.value, time };
      await store.commit({ agents: [{ ...agent, introduced, memoryDefaults: { ...agent.memoryDefaults, [item.category]: 'always' } }],
        ...(grants.length ? { grants } : {}) });
      return { state: 'updated' } as const;
    }, site);
  }

  undoBrowserAdd({ credential, site, ticket }: Extract<BrowserCommand, { action: 'undo-add' }>) {
    return this.withAgent(credential, async (store, agent) => {
      const added = this.#addUndo.get(ticket);
      if (!added || added.agentId !== agent.id || added.expires <= this.now()) return { state: 'stale' } as const;
      await store.commit({ pickerLearning: learnChoices(store.pickerLearning,
        added.observations.map(observation => ({ ...observation, choice: 'removed' }))) });
      this.#addUndo.delete(ticket);
      return { state: 'removed' } as const;
    }, site);
  }

  resetPicker(authorize?: OwnerGuard) {
    return this.owner(async store => {
      const approvals = [...store.approvals.values()].filter(item => item.browserSuggestion && !item.decided)
        .map(item => ({ ...item, decided: true }));
      await store.commit({ pickerLearning: {}, approvals,
        browserSuggestionRemovals: [...store.browserSuggestionRemovals.values()].map(item => ({ ...item, count: 0 })) });
      this.#browserOffers.clear();
      this.#addUndo.clear();
      await store.purgeDeletions(this.now(), true);
    }, authorize);
  }

  reviewStatus(credential: string) {
    return this.serial(async () => {
      const store = this.#state;
      if (!store) return { state: 'locked' };
      const permitted = (Object.keys(browserSites) as BrowserSite[]).some(site =>
        [...store.agents.values()].some(agent => agent.browserSite === site && agent.browserCredentialVersion === 2 && !agent.revoked &&
          equal(agent.credentialHash, sha256(credential))));
      if (!permitted) return { state: 'denied' };
      return this.reviewOverview(store);
    });
  }

  async keepAllProposals(authorize?: OwnerGuard) {
    const pending = await this.proposals(authorize);
    for (const item of pending) {
      await this.decideProposal(item.id, 'save', undefined, authorize, !item.exportSource && assessFact(item.content).automatic);
    }
  }

  markReviewSeen(authorize?: OwnerGuard) {
    return this.owner(store => store.commit({ reviewShownAt: this.now() }), authorize);
  }

  memoryChanges(authorize?: OwnerGuard) {
    return this.owner(store => [...store.memoryChanges.values()].reverse().map(event => ({ ...event,
      title: store.entries.get(event.entry.id)?.title ?? event.entry.id,
      previousTitle: event.previous && store.entries.get(event.previous.id)?.title })), authorize);
  }

  // A confirmed save ("Save to bleib?", or something told to bleib that it can't place) is Private: it is offered when
  // it helps and asks each time, never added by itself.
  private async holdsFact(store: Store, content: string) {
    for (const entry of store.entries.values()) {
      if (!entry.supersededBy && cleanFact(splitMarkdown(await store.readEntry(entry)).body) === cleanFact(content)) return true;
    }
    return false;
  }

  private async saveCaptured(store: Store, captureBy: string, content: string, assessment = assessFact(content), confirmedPrivate = false, replace?: Entry) {
    const time = new Date(this.now()).toISOString();
    if (await this.holdsFact(store, content)) return { state: 'duplicate' as const, kind: assessment.kind };
    const id = randomUUID();
    const slot = await this.classifySlot(content);
    const captureSlot = assessment.slot;
    const previous = replace ?? (!confirmedPrivate && captureSlot && [...store.entries.values()].find(entry =>
      replacementSlot(entry) === captureSlot && !entry.supersededBy && entry.automaticCapture &&
      (entry.captureAgentId === captureBy || captureBy === 'owner') && entry.version === 1 && !entry.sensitive && !entry.ownerOnly));
    const replaced = captureBy === 'owner' && previous
      ? { id: previous.id, text: splitMarkdown(await store.readEntry(previous)).body } : undefined;
    const markdown = formatMemory(content, { source: { origin: captureBy === 'owner' ? 'user' : 'chat', basis: 'provided', at: time } },
      { id, title: proposalTitle({ content } as Proposal), kind: assessment.kind,
        sensitive: confirmedPrivate, updated: time, created: time });
    const entry = await store.putEntry({ id, title: content.slice(0, 80), kind: assessment.kind,
      sensitive: confirmedPrivate, addedAt: Date.parse(time), version: 1, ...(confirmedPrivate ? captureBy === 'owner' ? { captureAgentId: captureBy } : {} : { automaticCapture: true, captureAgentId: captureBy }), slot, captureSlot }, markdown);
    await store.commit({ entries: [entry, ...(previous ? [{ ...previous, supersededBy: id }] : [])],
      memoryChanges: [{ id: randomUUID(), time, action: previous ? 'superseded' : 'saved', entry: { id, version: 1 },
        ...(previous ? { previous: { id: previous.id, version: previous.version } } : {}) }] });
    return { state: 'saved' as const, id, kind: assessment.kind, ...(replaced && { replaced }), ...(confirmedPrivate && { private: true as const }) };
  }

  // The everyday home a new one from a chat would replace: "I just moved to Hamburg" offers to update "I live in Berlin."
  // A Private home is never named on the page, so it is left as it is.
  private async everydayHome(store: Store, note: string) {
    let home: { entry: Entry; text: string } | undefined;
    for (const entry of store.entries.values()) {
      if (entry.supersededBy || entry.sensitive || entry.ownerOnly || store.privateKinds.has(entry.kind) || sensitiveKind(entry.kind) ||
          replacementSlot(entry) !== 'residence' && entry.slot !== 'location.home') continue;
      const text = splitMarkdown(await store.readEntry(entry)).body.trim();
      if (assessFact(text).slot !== 'residence' || cleanFact(text) === cleanFact(note)) continue;
      if (!home || (entry.addedAt ?? 0) > (home.entry.addedAt ?? 0)) home = { entry, text };
    }
    return home;
  }

  private async captureFact(store: Store, captureBy: string, note: string, ticket?: string) {
    const now = this.now();
    if (note.length > 240 || /[\p{Cc}\p{Cf}]/u.test(note)) return { state: 'invalid' } as const;
    const assessment = assessBrowserCapture(note);
    const digest = sha256(note);
    if (ticket) {
      const offer = this.#captureOffers.get(ticket);
      if (!offer || offer.agentId !== captureBy || offer.expires <= now || offer.digest !== digest) return { state: 'stale' } as const;
      this.#captureOffers.delete(ticket);
      const previous = offer.replaces && store.entries.get(offer.replaces.id);
      if (previous && previous.version === offer.replaces!.version && !previous.supersededBy) {
        // The person chose Update: the new home takes the old one's place and stays as everyday as it was.
        return this.saveCaptured(store, captureBy, homeStatement(note), { ...assessment, kind: 'location' }, false, previous);
      }
      if (captureBy !== 'owner' && everydayLike(store, note, assessment)) return this.saveCaptured(store, captureBy, note, { ...assessment, kind: 'preferences' });
      return this.saveConfirmedCapture(store, captureBy, note, assessment, now);
    }
    // A fact bleib already holds, told again in any chat, is never offered a second time (real-site run, 0.9.11).
    if (await this.holdsFact(store, note)) return { state: 'duplicate', kind: assessment.kind } as const;
    const protectedSlot = assessment.slot && [...store.entries.values()].some(entry => replacementSlot(entry) === assessment.slot &&
      !entry.supersededBy && (entry.sensitive || entry.ownerOnly || entry.version !== 1 || !entry.automaticCapture));
    if (assessment.automatic && !store.privateKinds.has(assessment.kind) && !protectedSlot) {
      return this.saveCaptured(store, captureBy, note, assessment);
    }
    // One rule for everyday likes from a chat: bleib asks once, then keeps them as it keeps green
    // tea, with Undo and never Private. A like it can't place by itself ("I prefer aisle seats on trains.") asks while
    // bleib holds no everyday memory from a chat, and is saved as everyday when the person says Save.
    const everyday = captureBy !== 'owner' && everydayLike(store, note, assessment);
    if (everyday && keptFromChat(store)) return this.saveCaptured(store, captureBy, note, { ...assessment, kind: 'preferences' });
    // Telling bleib is saving: what the person tells bleib directly is saved at once, Private when its kind is, and
    // Tell bleib offers Undo instead of asking "Save to bleib?" a second time.
    if (captureBy === 'owner') return this.saveConfirmedCapture(store, captureBy, note, assessment, now);
    for (const [key, offer] of this.#captureOffers) if (offer.expires <= now) this.#captureOffers.delete(key);
    if (this.#captureOffers.size >= 256) return { state: 'unavailable' } as const;
    const key = secret();
    const home = captureBy !== 'owner' && assessment.slot === 'residence' ? await this.everydayHome(store, note) : undefined;
    this.#captureOffers.set(key, { agentId: captureBy, digest, expires: now + tenMinutes,
      ...(home && { replaces: { id: home.entry.id, version: home.entry.version } }) });
    // Tell bleib names the real category the memory will have, so a hobby shows Activities, not a lock.
    return { state: 'confirm_save', ticket: key, kind: memoryDefaults(note).kind, ...(home && { replaces: home.text }),
      ...(everyday && { everyday: true as const }) } as const;
  }

  captureOwner(note: string, ticket?: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const rule = ticket ? undefined : toldRule(note);
      return rule ? this.saveToldRule(store, rule, now) : this.captureFact(store, 'owner', note, ticket);
    }, authorize);
  }

  // An instruction told to bleib is a working rule for every tool, offered where the task fits.
  private async saveToldRule(store: Store, text: string, now: number) {
    const rule = parsePersonalRule(text, { target: 'all' });
    const same = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/[\s.!]+$/u, '').replace(/\s+/gu, ' ');
    for (const entry of store.entries.values()) {
      if (entry.workingRule && !entry.supersededBy && same(splitMarkdown(await store.readEntry(entry)).body) === same(rule.text)) {
        return { state: 'duplicate' as const, kind: workingRulesKind };
      }
    }
    const entry = await putWorkingRule(store, rule.text, rule.meta, now);
    await store.commit({ entries: [entry] });
    return { state: 'saved' as const, id: entry.id, kind: workingRulesKind, rule: true as const };
  }

  private async saveConfirmedCapture(store: Store, captureBy: string, note: string, assessment: ReturnType<typeof assessFact>, now: number) {
    // What the person tells bleib directly is Private only when its kind is sensitive; a private save
    // from a chat keeps the flag. Either way the memory gets its real category, never Private.
    const defaults = memoryDefaults(note);
    const result = await this.saveCaptured(store, captureBy, note, { ...assessment, kind: defaults.kind },
      captureBy === 'owner' ? defaults.sensitive || store.privateKinds.has(defaults.kind) : true);
    if (result.state !== 'saved' || captureBy === 'owner' || !this.live()) return result;
    for (const [key, item] of this.#confirmedCaptureUndo) if (item.expires <= now) this.#confirmedCaptureUndo.delete(key);
    if (this.#confirmedCaptureUndo.size >= 256) this.#confirmedCaptureUndo.delete(this.#confirmedCaptureUndo.keys().next().value!);
    const undo = secret();
    this.#confirmedCaptureUndo.set(undo, { agentId: captureBy, id: result.id, expires: now + tenMinutes });
    return { ...result, undo };
  }

  undoOwnerCapture(id: string, authorize?: OwnerGuard) {
    return this.owner(store => this.undoCaptured(store, 'owner', id), authorize);
  }

  undoCapture(input: Extract<BrowserCommand, { action: 'undo-save' }>) {
    return this.withAgent(input.credential, async (store, agent) => {
      if (!input.ticket) return this.undoCaptured(store, agent.id, input.id);
      const confirmed = this.#confirmedCaptureUndo.get(input.ticket);
      if (!confirmed || confirmed.expires <= this.now() || confirmed.agentId !== agent.id || confirmed.id !== input.id) {
        return { state: 'stale' } as const;
      }
      const result = await this.undoCaptured(store, agent.id, input.id, true);
      if (result.state === 'undone') this.#confirmedCaptureUndo.delete(input.ticket);
      return result;
    }, input.site);
  }

  private async undoCaptured(store: Store, captureBy: string, id: string, confirmed = false) {
    const entry = store.entries.get(id);
    if (!entry || (confirmed ? !entry.sensitive || entry.automaticCapture :
        entry.captureAgentId !== captureBy || (!entry.automaticCapture && captureBy !== 'owner')) ||
        entry.version !== 1 || entry.supersededBy) {
      return { state: 'stale' } as const;
    }
    const event = [...store.memoryChanges.values()].find(item => item.entry.id === entry.id && item.action !== 'undo');
    const previous = event?.previous && store.entries.get(event.previous.id);
    if (previous && (previous.version !== event!.previous!.version || previous.supersededBy !== entry.id)) {
      return { state: 'stale' } as const;
    }
    await store.commit({ entries: [{ ...entry, supersededBy: 'undone' },
      ...(previous ? [{ ...previous, supersededBy: undefined }] : [])],
      memoryChanges: [{ id: randomUUID(), time: new Date(this.now()).toISOString(), action: 'undo',
        entry: { id: entry.id, version: entry.version }, ...(event?.previous ? { previous: event.previous } : {}) }] });
    return { state: 'undone' } as const;
  }

  proposeBrowser(input: Extract<BrowserCommand, { action: 'propose' }>) {
    const { credential, site, note } = input;
    return this.withAgent(credential, async (store, agent) => {
      if (input.capture) return this.captureFact(store, agent.id, note, input.ticket);
      if (input.ticket) return { state: 'invalid' } as const;
      const assessment = assessFact(note);
      // A fact bleib already holds, told again in any chat, is never offered a second time (real-site run, 0.9.11).
    if (await this.holdsFact(store, note)) return { state: 'duplicate', kind: assessment.kind } as const;
    const protectedSlot = assessment.slot && [...store.entries.values()].some(entry => replacementSlot(entry) === assessment.slot &&
        !entry.supersededBy && (entry.sensitive || entry.ownerOnly || entry.version !== 1 || !entry.automaticCapture));
      if (assessment.automatic && !store.privateKinds.has('preferences') && !protectedSlot) return this.saveCaptured(store, agent.id, note);
      const proposals = [...store.proposals.values()];
      if (proposals.some(item => item.agentId === agent.id && item.browserCapture && normalize(item.content) === normalize(note))) {
        return { state: 'queued', count: 0 } as const;
      }
      if (proposals.filter(item => !item.status && !item.importId).length >= maxPendingProposals) return { state: 'unavailable' } as const;
      const app = browserSites[site].name;
      await store.commit({ proposals: [{ id: randomUUID(), content: note, kind: memoryKind(note),
        reason: `Saved from your ${app} draft.`, browserCapture: true, agent: app, agentId: agent.id,
        time: new Date(this.now()).toISOString() }] });
      return { state: 'queued', count: 1 } as const;
    }, site);
  }

  private approvalReply(id: string, fresh = false): ToolReply {
    return { state: 'approval_required', grant_request_id: id, fresh };
  }

  private usedGrant(grant: Grant, now: number, disclosed = true): Grant {
    return { ...grant, lastUsed: disclosed ? now : grant.lastUsed, revoked: grant.duration === 'once', consumePreview: undefined };
  }

  private usedGrants(grants: Map<Kind, Grant>, projection: Preview, now: number) {
    return [...grants.values()].filter(grant => grant.consumePreview || projection.releasedKinds.includes(grant.kind))
      .map(grant => this.usedGrant(grant, now, projection.releasedKinds.includes(grant.kind)));
  }

  private makeReceipt(store: Store, agent: Agent, ask: Ask, projection: Preview, grants: Map<Kind, Grant>, now: number,
    previous: string | null, observed?: ObservedDestination, outboundDigest?: string, browserWhy?: string, automaticAccountHint?: string,
    working?: Receipt['working_rules'], tapped = false): Receipt {
    const grantIds = projection.releasedKinds.map(kind => grants.get(kind)!.id);
    const body: Omit<Receipt, 'hash'> = {
      receipt_id: randomUUID(), time: new Date(now).toISOString(), agent: agent.name, agent_id: agent.id,
      destination: agent.destination.value, destination_basis: observed ? 'observed' : 'declared',
      ...(agent.browserSite ? { browser_site: agent.browserSite } : {}),
      ...(automaticAccountHint ? { browser_account_hint: automaticAccountHint, browser_share_mode: 'automatic' as const } : {}),
      ...(tapped ? { browser_share_mode: 'tap' as const } : {}),
      ...(working && { working_rules: working }),
      ...(agent.browserSite && projection.content && this.options.acknowledgeBrowserWrites ? { browser_write: 'acknowledge' } : {}),
      provider: observed?.provider ?? agent.destination.provider, model: observed?.model ?? agent.destination.model,
      ...(observed ? { destination_host: new URL(observed.origin).host, outbound_digest: outboundDigest } : {}),
      purpose: browserWhy || (agent.browserSite ? browserReceiptPurpose(agent.browserSite, ask.question, ask.language) : ask.purpose),
      kinds: projection.releasedKinds, grant_id: grantIds[0] ?? 'nothing-released',
      not_shared_kinds: kinds.filter(kind => !projection.releasedKinds.includes(kind) &&
        [...store.entries.values()].some(entry => !entry.supersededBy && entry.kind === kind)),
      grant_ids: grantIds, content: projection.content, content_digest: sha256(projection.content),
      decisions: projection.releasedKinds.map(kind => {
        const { id, duration, decidedAt } = grants.get(kind)!;
        return { kind, grant_id: id, mode: duration === 'automatic' ? 'automatic' : duration === 'once' ? 'once' : 'always', decided_at: decidedAt };
      }),
      sensitive_kinds: projection.sensitiveKinds, ...(projection.skipped?.length ? { skipped: projection.skipped } : {}), entries: projection.entries, prev_hash: previous,
    };
    return { ...body, hash: sha256(canonical(body)) };
  }

  private prepareReference(store: Store, agent: Agent, ask: Ask, fingerprint: string, grants: Map<Kind, Grant>, now: number, limits: string[]): ToolReply {
    for (const [key, saved] of this.#references) {
      if (saved.expires <= now) this.#references.delete(key);
    }
    if (this.#references.size >= 256 ||
        [...this.#references.values()].filter(saved => saved.agentId === agent.id).length >= maxPendingPerAgent) {
      return { state: 'unavailable' };
    }
    const nonce = secret();
    const reference = `${referencePrefix}${nonce}.${store.projectionProof(agent.id, nonce)}`;
    this.#references.set(reference, { agentId: agent.id, ask, fingerprint,
      grants: [...grants.values()].map(grant => grant.id), expires: now + tenMinutes });
    return { state: 'proxy_ready', reference, ...(limits.length ? { constraints: limits } : {}) };
  }

  private matchesRoute(target: Destination, route: Omit<ObservedDestination, 'model'>) {
    return (target.value !== 'local') === route.hosted &&
      (!route.hosted || normalize(target.provider ?? '') === normalize(route.provider));
  }

  forward<T>(credential: string, observed: ObservedDestination, references: string[],
    encode: (replacements: string[]) => Uint8Array, dispatch: (payload: Uint8Array) => T) {
    return this.withAgent(credential, async (store, agent) => {
      const now = this.now();
      const target = agent.destination;
      if (!target.proxy) return { state: 'denied' } as const;
      if (target.proxy.protocol !== observed.protocol || target.proxy.origin !== observed.origin ||
          !this.matchesRoute(target, observed) || (target.model !== null && target.model !== observed.model)) {
        if (!store.destinationBlocks.has(agent.id)) {
          await store.commit({ destinationBlocks: [{ agentId: agent.id, time: new Date(now).toISOString() }] });
        }
        return { state: 'destination_conflict' } as const;
      }

      const releases = [];
      const replacements = [];
      const consumed = new Set<string>();
      for (const key of references) {
        const parsed = referencePattern.exec(key);
        if (!parsed || !equal(store.projectionProof(agent.id, parsed[1]!), parsed[2]!)) {
          return { state: 'reference_unavailable' } as const;
        }
        const reference = this.#references.get(key);
        if (!reference || reference.expires <= now) {
          replacements.push(unavailableProjection);
          continue;
        }
        if (reference.agentId !== agent.id) {
          return { state: 'reference_unavailable' } as const;
        }
        const { ask } = reference;
        const projection = await project(store, ask, now);
        const fingerprint = previewKey(projection);
        if (!canHandOffContext(projection.content) || blocked(store.rules.values(), agent, { ...ask, kinds: projection.releasedKinds }) || fingerprint !== reference.fingerprint) return { state: 'reference_unavailable' } as const;
        const consent = this.consent(store, agent, ask, projection, now);
        if (!consent || consent.needed.length) return { state: 'reference_unavailable' } as const;
        const { grants } = consent;
        for (const [index, kind] of projection.releasedKinds.entries()) {
          const grant = grants.get(kind);
          if (!grant || grant.duration === 'denied' || grant.id !== reference.grants[index] ||
              (grant.duration === 'once' && consumed.has(grant.id))) return { state: 'reference_unavailable' } as const;
          if (grant.duration === 'once') consumed.add(grant.id);
          grants.set(kind, grant);
        }
        releases.push({ ask, projection, grants });
        replacements.push(projection.content);
      }

      const payload = encode(replacements);
      if (releases.length) {
        const digest = sha256(payload);
        const receipts = [];
        const grants = new Map<string, Grant>();
        let previous = store.lastReceipt;
        for (const item of releases) {
          const receipt = this.makeReceipt(store, agent, item.ask, item.projection, item.grants, now, previous, observed, digest);
          receipts.push(receipt);
          previous = receipt.hash;
          for (const grant of this.usedGrants(item.grants, item.projection, now)) {
            if (!grants.has(grant.id) || grants.get(grant.id)!.lastUsed < grant.lastUsed) grants.set(grant.id, grant);
          }
        }
        await store.commit({ receipts, grants: [...grants.values()] });
        for (const key of references) this.#references.delete(key);
      }
      if (!this.live()) return { state: 'locked' } as const;
      return { state: 'forwarded', dispatch: dispatch(payload) } as const;
    });
  }

  privateKinds(authorize?: OwnerGuard) {
    return this.owner(store => [...store.privateKinds], authorize);
  }

  markPrivateKinds(values: unknown[], authorize?: OwnerGuard) {
    return this.owner(store => store.commit({ privateKinds: [...new Set(values.map(value => kindSchema.parse(value)))] }), authorize);
  }

  rules(authorize?: OwnerGuard) {
    return this.owner(store => [...store.rules.values()], authorize);
  }

  previewRule(text: string, authorize?: OwnerGuard) {
    return this.owner(store => parseRule(text, store.agents.values()), authorize);
  }

  saveRule(text: string, fingerprint: string, authorize?: OwnerGuard) {
    return this.owner(async store => {
      const preview = parseRule(text, store.agents.values());
      if (!equal(preview.fingerprint, fingerprint)) throw new UserError('The rule changed. Review it again.');
      if (store.rules.size >= 100) throw new UserError('Remove a rule before saving another one.');
      await store.commit({ rules: [{ id: randomUUID(), text: preview.text, policy: preview.policy }] });
    }, authorize);
  }

  removeRule(id: string, authorize?: OwnerGuard) {
    return this.owner(async store => {
      if (!store.rules.has(id)) throw new UserError('That rule was not found.');
      await store.commit({ removedRules: [id] });
    }, authorize);
  }

  destinationAlerts(authorize?: OwnerGuard) {
    return this.owner(store => [...store.destinationBlocks].map(([id, time]) =>
      ({ name: store.agents.get(id)?.name ?? 'An agent', time })), authorize);
  }

  clearDestinationAlerts(authorize?: OwnerGuard) {
    return this.owner(store => store.commit({ clearedDestinationBlocks: [...store.destinationBlocks.keys()] }), authorize);
  }

  timeline(authorize?: OwnerGuard) {
    return this.owner((store, now) => ({
      receipts: [...store.receipts.values()].reverse(), report: this.sharingSummary(store, now),
    }), authorize);
  }

  summary(authorize?: OwnerGuard) {
    return this.owner((store, now) => this.sharingSummary(store, now), authorize);
  }

  approve(id: string, choice: 'once' | 'always' | 'introduce' | 'no', _confirmed: boolean, authorize?: OwnerGuard, fresh?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const approval = store.approvals.get(id);
      const agent = approval && store.agents.get(approval.agentId);
      if (!approval || approval.decided || approval.expires <= now || !agent || agent.revoked) {
        throw new UserError('This request is no longer active.');
      }
      if (approval.browserScoped && !this.#scopedApprovals.has(id)) throw new UserError('This request is no longer active.');
      if (approval.browserSuggestion && ![...this.#browserOffers.values()].some(offer =>
        offer.approval?.id === id && offer.expires > now)) throw new UserError('This request is no longer active.');
      if (blocked(store.rules.values(), agent, { ...approval.ask, kinds: approval.releasedKinds })) throw new UserError('A wallet rule blocks this request.');
      const pending = [...this.#browserOffers.values()].find(offer => offer.approval?.id === id);
      const projection = approval.workingRules ? await this.workingProjection(store, now, approval.workingRules, agent)
        : approval.browserSuggestion ? await revalidateSuggestion(store, approval.ask, approval, now, pending?.approval?.pinned, agent.browserSite)
        : await (agent.browserSite ? projectBrowser(store, approval.ask, now, agent.browserSite) : project(store, approval.ask, now));
      if (!projection || previewKey(projection) !== approval.fingerprint) {
        throw new UserError('The notes changed. Ask the agent to send a new request.');
      }
      if ((choice === 'always' || choice === 'introduce') && approval.sensitiveKinds.length) {
        throw new UserError('Allow sensitive information once for this request.');
      }
      if (approval.workingRules && (choice === 'introduce' || choice === 'always' && approval.workingRules.mode !== 'session')) {
        throw new UserError('Allow this file change once.');
      }
      if (choice !== 'no' && approval.sensitiveKinds.length && fresh) {
        if (!await fresh()) throw new UserError(unlockFirst);
        if (approval.expires <= this.now()) throw new UserError('This request is no longer active.');
      }
      // Declining keeps the chat's offer for what needs no approval, so the everyday details can still go in without the
      // declined one; the chat dismisses it otherwise, and it expires on its own.
      if (choice === 'no' && pending) {
        await store.commit({ approvals: [{ ...approval, decided: true }] });
        return;
      }
      const grants = [];
      for (const kind of approval.needed) {
        const scope = scopeFor(agent, kind, approval.ask.purpose);
        const sensitive = approval.sensitiveKinds.includes(kind);
        const existing = currentGrant(store, scope, now, sensitive, approval.request, approval.fingerprint);
        // Browser previews and explicit picks use one-time decisions even when Automatic is available.
        if (existing && (existing.duration !== 'automatic' || !agent.browserSite && this.isAutomatic(store, agent, now))) {
          throw new UserError('A decision already covers this request. Ask the agent to try again.');
        }
        if (choice === 'always') {
          for (const grant of store.grants.values()) {
            if (sameScope(grant, scope) && grant.duration === 'always' && !grant.revoked) {
              grants.push({ ...grant, revoked: true });
            }
          }
        }
        grants.push({
          ...scope, purpose: choice === 'no' || kind === workingRulesKind ? scope.purpose : undefined, id: randomUUID(), duration: choice === 'no' ? 'denied' : choice === 'introduce' ? 'once' : choice,
          lastUsed: now, decidedAt: new Date(now).toISOString(), revoked: false, sensitive,
          ...(!['once', 'introduce'].includes(choice) ? {} : { consumePreview: {
            request: approval.request, fingerprint: approval.fingerprint,
            expires: approval.expires,
          } }),
        } satisfies Grant);
      }
      await store.commit({ grants, approvals: [{ ...approval, decided: true }],
        ...(choice === 'introduce' && !agent.browserSite ? { agents: [{ ...agent, introduced: { destination: agent.destination.value, time: new Date(now).toISOString() } }] } : {}) });
    }, authorize);
  }

  propose(credential: string, input: unknown) {
    return this.withAgent<ToolReply>(credential, async (store, agent) => {
      const proposal = proposeSchema.parse(input);
      if (proposal.kind === workingRulesKind) return { state: 'denied' };
      const pending = [...store.proposals.values()].filter(item => !item.status && !item.importId);
      if (pending.length >= maxPendingProposals ||
          pending.filter(item => item.agentId === agent.id || (!item.agentId && item.agent === agent.name)).length >= maxPendingPerAgent) {
        return { state: 'unavailable' };
      }
      const id = randomUUID();
      await store.commit({ proposals: [{
        ...proposal, id, agent: agent.name, agentId: agent.id, time: new Date(this.now()).toISOString(),
      }] });
      return { state: 'proposal_pending', proposal_id: id };
    });
  }

  pasteMemory(app: MemoryApp, text: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entries = splitPastedMemory(text);
      const count = [...store.proposals.values()].filter(item => !item.status && !item.importId).length;
      if (count + entries.length > maxPendingProposals) throw new UserError('Review some pending suggestions before pasting more.');
      const time = new Date(now).toISOString();
      await store.commit({ proposals: entries.map(entry => ({
        ...entry, id: randomUUID(), agent: app, reason: `Copied from ${app} memory by you.`, pastedFrom: app, time,
      })) });
    }, authorize);
  }

  saveWorkingRule(text: string, fields: RuleFields, id?: string, version?: number, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const old = id ? store.entries.get(id) : undefined;
      if (id && (!old?.workingRule || old.workingRule.pack || old.version !== version)) throw new UserError('This rule cannot be edited.');
      const rule = await this.ruleInput(() => parsePersonalRule(text, fields));
      if (ruleFlag(rule.text, Boolean(rule.meta.project)) === 'project') throw new UserError('Choose a project for this build command.');
      const entry = await putWorkingRule(store, rule.text, { ...rule.meta, disabled: old?.workingRule?.disabled }, now, old);
      await store.commit({ entries: [entry] });
      return { id: entry.id };
    }, authorize);
  }

  enableWorkingRule(id: string, version: number, enabled: boolean, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      if (!entry?.workingRule || entry.version !== version) throw new UserError('Open the current rule and try again.');
      const text = splitMarkdown(await store.readEntry(entry)).body.trim();
      if (ruleFlag(text, Boolean(entry.workingRule.project)) === 'secret') throw new UserError('This rule contains a secret.');
      const updated = await putWorkingRule(store, text, { ...entry.workingRule, disabled: enabled ? undefined : true }, now, entry);
      await store.commit({ entries: [updated] });
    }, authorize);
  }

  private async ruleInput<T>(read: () => T | Promise<T>) {
    try { return await read(); }
    catch { throw new UserError('Check the rule for secrets and use plain text with a valid project.'); }
  }

  private workingImport(name: string, text: string, project: RuleScope | undefined, now: number, agent?: AppSource) {
    return this.ruleInput(async () => {
      const rows = await importRuleFile(name, text, project);
      if (!rows.length) throw new Error('Empty rules file');
      const token = secret();
      for (const [id, record] of this.#workingImports) if (record.expires <= now) this.#workingImports.delete(id);
      this.evictWorkingImport(agent);
      this.#workingImports.set(token, { name, rows, expires: now + tenMinutes, agent });
      return { name, rows, token };
    });
  }

  // An app keeps at most two files waiting and never pushes out a review the owner started.
  private evictWorkingImport(agent?: AppSource) {
    const records = [...this.#workingImports];
    const own = agent ? records.filter(([, record]) => record.agent?.id === agent.id) : [];
    const fromApps = records.filter(([, record]) => record.agent);
    const oldest = own.length >= 2 ? own[0] : records.length >= 6 ? fromApps[0] ?? (agent ? undefined : records[0]) : undefined;
    if (oldest) this.#workingImports.delete(oldest[0]);
    else if (records.length >= 6) throw new UserError('Finish the rules files waiting in Review first.');
  }

  prepareWorkingImport(name: string, text: string, project: RuleScope | undefined, authorize?: OwnerGuard) {
    return this.owner((_store, now) => this.workingImport(name, text, project, now), authorize);
  }

  // Rules the person may export to a chat app's own settings or skills: everyday, unscoped, not private and not app-only.
  exportableWorkingRules(authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      if (store.privateKinds.has(workingRulesKind)) return [];
      const { picked } = await workingRulesFor(store, now, 'chat', [], Number.MAX_SAFE_INTEGER, true);
      return picked.map(rule => rule.text);
    }, authorize);
  }

  pendingWorkingImports(authorize?: OwnerGuard) {
    return this.owner((_store, now) => [...this.#workingImports].flatMap(([token, item]) =>
      item.agent && item.expires > now ? [{ token, name: item.name, rows: item.rows, from: item.agent.name }] : []), authorize);
  }

  requestWorkingImport(credential: string, name: string, text: string, project?: RuleScope) {
    return this.withAgent<ToolReply>(credential, async (_store, agent) => {
      if (!agent.mcpKey) return { state: 'denied' };
      const preview = await this.workingImport(name, text, project, this.now(), { id: agent.id, name: agent.name });
      return this.live() ? { state: 'proposal_pending', proposal_id: preview.token } : { state: 'locked' };
    });
  }

  saveWorkingImport(token: string, selected: number[], authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const review = this.#workingImports.get(token);
      if (!review || review.expires <= now) throw new UserError('Choose the rules file again.');
      const entries = [];
      for (const index of new Set(selected)) {
        const row = review.rows[index];
        if (!row || row.flag === 'secret' || row.flag === 'project') throw new UserError('Only reviewed rules can be saved.');
        entries.push(await putWorkingRule(store, row.text, review.agent ? { ...row.meta, from: review.agent.id } : row.meta, now));
      }
      await store.commit({ entries });
      this.#workingImports.delete(token);
      const id = randomUUID();
      this.rememberImportUndo(id, { entries, previous: [], expires: now + tenMinutes });
      return { id, count: entries.length, canUndo: entries.length > 0 };
    }, authorize);
  }

  guidedImportPreview(facts: string[], authorize?: OwnerGuard, kept: number[] = [], details: (ImportMetadata | null)[] = []) {
    return this.owner(async (store, now) => {
      const plan = await planGuidedImport(store, facts, kept, details, now);
      return { revision: plan.revision, rows: plan.rows.map(({ conflicts, ...row }) => ({
        ...row, conflicts: conflicts.map(item => item.content), conflictSites: conflicts.map(item => item.site ?? null),
      })), already: plan.already };
    }, authorize);
  }

  // The import's practice task: the first of these everyday tasks for which bleib's own quiet
  // path, the one a chat's ask uses, would offer something that isn't Private, so the person's first try always adds
  // something. Nothing is released or recorded; -1 when none of them would offer anything.
  practiceTask(tasks: { text: string; language: 'en' | 'de' }[], site?: BrowserSite, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      for (const [index, task] of tasks.entries()) {
        const ask = { purpose: browserPurpose, kinds: [...kinds], question: task.text, language: task.language };
        let scores;
        const picker = this.picker.ready();
        if (picker && !pickerAbstains(task.text) && !taskAbstains(task.text)) {
          try { scores = await picker.suggestions?.(task.text, task.language) ?? await picker.needs(task.text, task.language); }
          catch { this.picker.failed(); }
        }
        const { projection, privateEntries } = await suggestBrowser(store, ask, now, scores, false, undefined, site);
        if (projection.entries.some(ref => !privateEntries.has(ref.id))) return { index };
      }
      return { index: -1 };
    }, authorize);
  }

  saveGuidedImport(source: GuidedSource, facts: string[], selection: GuidedSelection[], revision: string, authorize?: OwnerGuard, kept: number[] = [], details: (ImportMetadata | null)[] = []) {
    return this.owner(async (store, now) => {
      const { summary, undo } = await applyGuidedImport(store, source, facts, selection, revision, now, content => this.classifySlot(content), kept, details);
      this.rememberImportUndo(summary.id, undo);
      return { ...summary, canUndo: this.#importUndo.has(summary.id) };
    }, authorize);
  }

  private rememberImportUndo(id: string, undo: ImportUndo, pending = 0) {
    for (const [key, record] of this.#importUndo) if (record.expires <= this.now()) this.#importUndo.delete(key);
    if (this.#importUndo.size >= 32) this.#importUndo.delete(this.#importUndo.keys().next().value!);
    if (undo.entries.length || pending) this.#importUndo.set(id, undo);
  }

  importProviderExport(app: MemoryApp, entries: ProviderDetail[], authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const { summary, undo, added } = await importDetails(store, app, entries, now, content => this.classifySlot(content));
      this.rememberImportUndo(summary.id, undo, summary.sensitive);
      return { ...summary, canUndo: this.#importUndo.has(summary.id), added };
    }, authorize);
  }

  pendingImports(authorize?: OwnerGuard) {
    return this.owner(store => {
      const batches = new Map<string, { id: string; provider: string; count: number }>();
      for (const row of store.proposals.values()) {
        if (!row.importId) continue;
        const batch = batches.get(row.importId) ?? { id: row.importId, provider: row.agent, count: 0 };
        batch.count++;
        batches.set(row.importId, batch);
      }
      return [...batches.values()].reverse();
    }, authorize);
  }

  importReview(id: string, authorize?: OwnerGuard) {
    return this.owner(store => [...store.proposals.values()].filter(row => row.importId === id)
      .map(({ id, kind, content, exportSource }) => ({ id, kind, content, exportSource })), authorize);
  }

  decideImport(id: string, choice: 'keep' | 'remove', item?: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const kept = await settleImport(store, id, choice, now, content => this.classifySlot(content), item);
      this.#importUndo.get(id)?.entries.push(...kept);
    }, authorize);
  }

  undoProviderImport(id: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const undo = this.#importUndo.get(id);
      if (!undo) throw new UserError('This import can no longer be undone.');
      await undoImport(store, id, undo, now);
      this.#importUndo.delete(id);
    }, authorize);
  }

  decideProposal(id: string, decision: 'save' | 'dismiss',
    edit?: { title: string; content: string; kind: Kind }, authorize?: OwnerGuard, share = false) {
    return this.owner(async (store, now) => {
      const item = store.proposals.get(id);
      if (!item || item.status || item.importId) throw new UserError('This suggestion has already been reviewed.');
      if (decision === 'dismiss') {
        await store.commit({ proposals: [{ ...item, status: 'dismissed' }] });
        return;
      }

      // A suggestion queued before Private stopped being a category keeps its flag but gets its real category.
      const kind = kindSchema.parse(edit?.kind ?? (item.kind === 'private' ? memoryKind(item.content) : item.kind));
      if (kind === workingRulesKind) throw new UserError('Import or create this as a working rule.');
      const content = edit?.content ?? item.content;
      const title = edit?.title.trim() ?? proposalTitle(item);
      if (!title || title.length > 120 || !content.trim() || byteLength(content) > maxMemoryBytes) {
        throw new UserError('Enter a title and keep the note between 1 character and 128 KiB.');
      }

      const assessment = assessFact(content);
      const captureSlot = item.browserCapture ? assessment.slot : undefined;
      const previous = captureSlot && [...store.entries.values()].find(entry =>
        replacementSlot(entry) === captureSlot && !entry.supersededBy);
      const sensitive = store.privateKinds.has(kind) || sensitiveKind(kind) || !assessment.automatic || Boolean(previous && previous.sensitive);
      for (const current of store.entries.values()) {
        if (!current.supersededBy && current.kind === kind &&
            cleanFact(splitMarkdown(await store.readEntry(current)).body) === cleanFact(content)) {
          await store.commit({ proposals: [{ ...item, status: 'saved' }],
            proposalEntries: [{ proposalId: id, entryId: current.id }] });
          return;
        }
      }
      const entryId = randomUUID();
      const time = new Date(now).toISOString();
      const metadata = {
        source: { origin: item.pastedFrom ? 'import' : item.browserCapture ? 'chat' : 'agent', basis: 'provided', at: item.time },
        ...(item.pastedFrom ? { x_import: { format: item.pastedFrom, ...(item.exportSource ? { source: item.exportSource } : {}) } } : {}),
      };
      const markdown = formatMemory(content, metadata, { id: entryId, title, kind, sensitive, updated: time, created: time });
      const entry = await store.putEntry({ id: entryId, title, kind, sensitive, addedAt: now, version: 1,
        // A Private save asks each time it is offered; only an everyday one the person chose not to share stays out.
        ownerOnly: Boolean(previous && previous.ownerOnly) || !sensitive && !share, slot: await this.classifySlot(content), captureSlot }, markdown);
      await store.commit({ entries: [entry, ...(previous ? [{ ...previous, supersededBy: entryId }] : [])],
        ...(previous ? { memoryChanges: [{ id: randomUUID(), time, action: 'superseded' as const,
          entry: { id: entryId, version: 1 }, previous: { id: previous.id, version: previous.version } }] } : {}),
        proposals: [{ ...item, status: 'saved' }] });
    }, authorize);
  }

  revoke(idOrName: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const grant = store.grants.get(idOrName);
      const exactAgent = store.agents.get(idOrName);
      const agents = exactAgent ? [exactAgent] : [...store.agents.values()].filter(agent =>
        !agent.revoked && agent.name === idOrName);
      if (agents.length > 1 && !grant) throw new UserError('More than one agent has this name. Use its ID.');
      const agent = agents[0];
      if ((!grant || grant.revoked) && (!agent || agent.revoked)) throw new UserError('No active agent or decision matched.');
      const approvals = [...store.approvals.values()].filter(item => !item.decided && item.expires > now &&
        (agent && !grant ? item.agentId === agent.id : grant && item.agentId === grant.agentId &&
          item.ask.kinds.includes(grant.kind) &&
          (grant.duration !== 'denied' || !grant.purpose || normalize(item.ask.purpose) === grant.purpose)));
      await store.commit({
        ...(grant ? { grants: [{ ...grant, revoked: true, withdrawn: true }] } : agent ? { agents: [{ ...agent, mcpKey: undefined, revoked: true }] } : {}),
        approvals: approvals.map(item => ({ ...item, decided: true })),
      });
    }, authorize);
  }

  // Undoes Disconnect for a browser AI: its account adds again with the choices it had. Coding tools pair again
  // instead, and a withdrawn chat consent is renewed by allowing chat access, never here.
  reconnect(id: string, authorize?: OwnerGuard) {
    return this.owner(async store => {
      const agent = disconnectedBrowserAgents(store).find(item => item.id === id);
      if (!agent) throw new UserError('This AI is already connected.');
      await store.commit({ agents: [{ ...agent, revoked: false }] });
    }, authorize);
  }

  // The worker's side of the same: "Turn On" in a chat reconnects that chat's own account, and switching an AI's
  // chat access on reconnects every account of that AI.
  reconnectBrowser(site: BrowserSite, credential?: string) {
    return this.serial(async () => {
      const store = this.#state;
      if (!store) return { state: 'locked' } as const;
      const hash = credential === undefined ? undefined : sha256(credential);
      const agents = disconnectedBrowserAgents(store, site).filter(agent => !hash || equal(agent.credentialHash, hash));
      if (agents.length) await store.commit({ agents: agents.map(agent => ({ ...agent, revoked: false })) });
      return { state: agents.length ? 'reconnected' : 'unchanged' } as const;
    });
  }

  // Read only, so looking at a chat never adds an AI to the list: is this chat's account one the person disconnected?
  browserDisconnected(site: BrowserSite, credential: string) {
    return this.serial(() => {
      const hash = sha256(credential);
      return Boolean(this.#state && disconnectedBrowserAgents(this.#state, site).some(agent => equal(agent.credentialHash, hash)));
    });
  }

  disconnectedSites() {
    return this.serial(() => {
      const store = this.#state;
      if (!store) return [];
      const connected = new Set([...store.agents.values()].filter(agent => agent.browserSite && !agent.revoked).map(agent => agent.browserSite));
      return [...new Set(disconnectedBrowserAgents(store).map(agent => agent.browserSite!))].filter(site => !connected.has(site));
    });
  }

  memoryIndex(authorize?: OwnerGuard) {
    return this.owner(async store => {
      await this.migrateSlots(store, 32);
      this.startSlotMigration(store);
      // A receipt can document exposure before Send, even when the insertion could not be confirmed.
      const activity = this.memoryActivity(store.receipts.values());
      const agents = [...store.agents.values()].filter(agent => agent.browserSite && !agent.revoked &&
        this.isAutomatic(store, agent, this.now()) && this.hasReleasedTo(store, agent.id));
      return [...store.entries.values()].filter(entry => !entry.supersededBy).map(entry => {
        const privateEntry = privateMemory(entry, store.privateKinds);
        const automaticFor = privateEntry || !entry.slot || !isSlot(entry.slot) ? [] : agents.filter(agent =>
          this.pinFor(entry, agent) || effectiveChoice(entry, agent) === 'always').map(agent => agent.name);
        return { ...entry, privateEntry, automaticFor, lastUsed: activity.get(entry.id) };
      }).reverse();
    }, authorize);
  }

  needsProtectionNotice() {
    return this.owner(async store => {
      const live = [...store.entries.values()].filter(entry => !entry.supersededBy);
      if (live.length >= 3 || live.some(entry => privateMemory(entry, store.privateKinds))) return true;
      for (const entry of live) {
        const { metadata } = splitMarkdown(await store.readEntry(entry));
        if ((metadata.source as { origin?: string } | undefined)?.origin === 'import') return true;
      }
      return false;
    });
  }

  memorySearch(query: string, language: 'en' | 'de', authorize?: OwnerGuard) {
    return this.owner(async store => {
      let matches: Awaited<ReturnType<import('./picker.js').Picker['needs']>> = [];
      try {
        const picker = this.picker.ready();
        if (picker && !pickerAbstains(query)) matches = await picker.needs(query, language);
      } catch { this.picker.failed(); }
      const wanted = new Set(matches.filter(({ score }) => score >= 0.44).slice(0, 2).map(({ slot }) => slot));
      return [...store.entries.values()].filter(entry => !entry.supersededBy && entry.slot &&
        isSlot(entry.slot) && wanted.has(entry.slot)).map(({ id }) => id);
    }, authorize);
  }

  private memoryActivity(receipts: Iterable<Receipt>) {
    const activity = new Map<string, string>();
    for (const receipt of receipts) for (const { id } of receipt.entries) {
      if (receipt.time > (activity.get(id) ?? '')) activity.set(id, receipt.time);
    }
    return activity;
  }

  // The connected AI accounts a memory can go to in a chat.
  private siteAgents(store: Store, entry: Entry) {
    return [...store.agents.values()].filter(agent => agent.browserSite && !agent.revoked && availableToProvider(entry, agent.browserSite));
  }

  memoryDetail(id: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      if (!entry || entry.supersededBy) throw new UserError('This memory is unavailable.');
      const { metadata, body } = splitMarkdown(await store.readEntry(entry));
      const origin = (metadata.source as { origin?: string } | undefined)?.origin;
      const source = (metadata.x_import as { format?: string } | undefined)?.format ??
        (entry.captureAgentId && store.agents.get(entry.captureAgentId)?.name);
      const history = [...store.receipts.values()].reverse().filter(receipt => receipt.entries.some(ref => ref.id === id))
        .map(receipt => {
          const { time, agent, receipt_id, insertion, sent_entries, removed_entries } = this.activityReceipt(receipt, store);
          // A partial Send leaves draft exposure for details removed before the message went.
          const omitted = sent_entries && !receipt.entries.some((ref, index) => ref.id === id && sent_entries.includes(index));
          const removed = removed_entries?.some(index => receipt.entries[index]?.id === id && !sent_entries?.includes(index));
          return { time, agent, id: receipt_id, insertion: removed ? 'removed' as const : omitted ? 'unsent' as const : insertion };
        });
      const always = !!await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault);
      const rows = this.siteAgents(store, entry).map(agent => ({ agent, row: {
        id: agent.id, name: agent.name,
        allowed: always && !agent.browserRecipientUnknown && this.isAutomatic(store, agent, now) && this.hasReleasedTo(store, agent.id),
        override: entry.sharing?.[agent.id],
        // The memory says Always Add only while bleib really adds it by itself for this AI account.
        choice: always && !agent.browserRecipientUnknown && this.isAutomatic(store, agent, now) && this.automaticKind(store, agent, entry.kind, now) &&
          (effectiveChoice(entry, agent) === 'always' || effectiveChoice(entry, agent) !== 'ask' && entry.alwaysAdd) ? 'always' as const : 'ask' as const,
      } }));
      // Sharing lists each AI once, though a second account or a reconnect gives it another
      // agent: the row is the one that adds this memory by itself, else the one that can, else a known account, else
      // the newest.
      const rank = ({ agent, row }: typeof rows[number]) =>
        Number(row.choice === 'always') * 4 + Number(row.allowed) * 2 + Number(!agent.browserRecipientUnknown);
      const perSite = new Map<string, typeof rows[number]>();
      for (const item of rows) {
        const kept = perSite.get(item.agent.browserSite!);
        if (!kept || rank(item) >= rank(kept)) perSite.set(item.agent.browserSite!, item);
      }
      const choices = [...perSite.values()].map(({ row }) => row);
      return { ...entry, body, created: String(metadata.recorded_at ?? metadata.x_created ?? ''), origin, source, history, choices,
        ...(entry.workingRule && { workingConflict: await workingConflict(store, entry, body, now) }),
        privateEntry: privateMemory(entry, store.privateKinds), fixedPrivacy: sensitiveKind(entry.kind) ||
          store.privateKinds.has(entry.kind) || privateMemory(entry, store.privateKinds) && sensitiveMemory(body) };
    }, authorize);
  }

  newMemory(body: string, requestedKind: Kind | undefined, requestedPrivacy: boolean, category: Entry['category'], authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      if (!body.trim() || /[\p{Cf}\u0000-\u0008\u000B-\u001F\u007F]/u.test(body)) throw new UserError('Enter a memory as plain text.');
      const defaults = memoryDefaults(body);
      const kind = requestedKind ?? defaults.kind;
      if (kind === workingRulesKind) throw new UserError('Create this from Working rules.');
      // The same sentence again, differing only in case, spacing or closing punctuation, is the memory already kept:
      // it is found before any privacy decision, so two copies can never end up with different flags.
      const fact = cleanFact(body);
      for (const entry of store.entries.values()) {
        if (!entry.supersededBy && !entry.workingRule && (entry.sensitive || !requestedPrivacy) &&
            cleanFact(splitMarkdown(await store.readEntry(entry)).body) === fact) return { id: entry.id };
      }
      // The person's own Private choice is kept either way: off stays off unless the words are clearly sensitive
      // (health, money, family…), as with a kind they chose; bleib's "can't tell" guess never overrides it.
      const sensitive = requestedPrivacy || sensitiveMemory(body) || sensitiveKind(kind) || store.privateKinds.has(kind);
      const id = randomUUID();
      const title = body.split(/\r?\n/u).find(line => line.trim())!.trim().slice(0, 120);
      const time = new Date(now).toISOString();
      const markdown = formatMemory(body, { source: { origin: 'user', basis: 'provided', at: time } },
        { id, title, kind, sensitive, updated: time, created: time });
      const entry = await store.putEntry({ id, title, kind, sensitive, category: kind === 'preferences' ? category : undefined, version: 1, addedAt: now,
        slot: await this.classifySlot(body) }, markdown);
      await store.commit({ entries: [entry] });
      return { id };
    }, authorize);
  }

  memorySharing(id: string, version: number, agentId: string, choice: SharingChoice | null, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      const agent = store.agents.get(agentId);
      if (!entry || entry.supersededBy || entry.version !== version || !agent?.browserSite || agent.revoked || !availableToProvider(entry, agent.browserSite)) {
        throw new UserError('Open the current memory and try again.');
      }
      if (choice === 'always' && (agent.browserRecipientUnknown || !this.isAutomatic(store, agent, now) ||
          !this.hasReleasedTo(store, agentId) || !await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault))) {
        throw new UserError('Choose Always Add for this account in a chat first.');
      }
      if (choice === 'always' && !this.pinFor(entry, agent) && [...store.entries.values()].filter(item =>
        !item.supersededBy && this.pinFor(item, agent)).length >= alwaysAddLimit) {
        throw new UserError('Choose up to four memories to always add.');
      }
      const sharing = { ...entry.sharing };
      if (choice) sharing[agentId] = choice;
      else delete sharing[agentId];
      // The memory lists each AI once, so Suggest there applies to every account of that AI.
      if (choice === 'ask') for (const other of this.siteAgents(store, entry)) if (other.browserSite === agent.browserSite) sharing[other.id] = 'ask';
      const histories = { ...agent.memoryChoices };
      if (choice && entry.sharing?.[agentId] !== choice && !privateMemory(entry, store.privateKinds) &&
          await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault)) histories[memoryCategory(entry)] = observeChoice(histories[memoryCategory(entry)], choice, id);
      // Always Add on the memory is the same choice as Always Add in the chat, so it also opens the memory's kind for
      // this AI account when the chat never did.
      const grants: Grant[] = choice === 'always' && !this.automaticKind(store, agent, entry.kind, now)
        ? [{ ...scopeFor(agent, entry.kind, browserPurpose), id: `automatic:${agent.id}:${entry.kind}`, duration: 'automatic',
          sensitive: false, revoked: false, lastUsed: now, decidedAt: new Date(now).toISOString() }] : [];
      await store.commit({ entries: [{ ...entry, sharing }], agents: [{ ...agent, memoryChoices: histories }], ...(grants.length ? { grants } : {}) });
      return { prior: entry.sharing?.[agentId] ?? null };
    }, authorize);
  }

  // Per AI account and category: Always Add while anything in the category adds by itself there, so the person can
  // switch the whole category off in one place, plus the defaults bleib learned.
  sharingDefaults(authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const rows = [];
      for (const agent of [...store.agents.values()].filter(agent => agent.browserSite && !agent.revoked)) {
        const adding = await this.alwaysAddedCategories(store, agent, now);
        for (const kind of [...kinds, 'food', 'travel'] as const) {
          const policyKind = kind === 'food' || kind === 'travel' ? 'preferences' : kind;
          if (sensitiveKind(policyKind) || store.privateKinds.has(policyKind)) continue;
          const active = adding.has(kind) ? 'always' as const : agent.memoryDefaults?.[kind];
          const proposed = learnedChoice(agent.memoryChoices?.[kind]);
          const allowed = this.isAutomatic(store, agent, now) && this.hasReleasedTo(store, agent.id) && this.automaticKind(store, agent, policyKind, now);
          if (active || proposed) rows.push({ kind, id: agent.id, name: agent.name, active, proposed, allowed });
        }
      }
      return rows;
    }, authorize);
  }

  private async alwaysAddedCategories(store: Store, agent: Agent, now: number) {
    const categories = new Set<MemoryCategory>();
    if (!this.isAutomatic(store, agent, now)) return categories;
    for (const entry of store.entries.values()) {
      if (entry.supersededBy || entry.ownerOnly || !availableToProvider(entry, agent.browserSite) || !this.automaticKind(store, agent, entry.kind, now) ||
          !(this.pinFor(entry, agent) || effectiveChoice(entry, agent) === 'always') || !await alwaysAddCandidate(store, entry, now, this.options.browserAutomaticDefault)) continue;
      categories.add(memoryCategory(entry));
    }
    return categories;
  }

  // In kind-scoped mode a memory adds by itself only once its kind was Always Added for this AI account.
  private automaticKind(store: Store, agent: Agent, kind: Kind, now: number) {
    if (!agent.browserSite || !this.options.kindScopedBrowserAutomatic) return true;
    return [...store.grants.values()].some(grant => grant.agentId === agent.id && grant.kind === kind &&
      grant.destination === agent.destination.value && grant.duration === 'automatic' && Boolean(grant.decidedAt) &&
      !grant.revoked && now - grant.lastUsed < grantLifetime);
  }

  dismissSharingDefault(agentId: string, kind: MemoryCategory, authorize?: OwnerGuard) {
    return this.owner(async store => {
      const agent = store.agents.get(agentId);
      if (!agent?.browserSite || agent.revoked) return;
      const memoryChoices = { ...agent.memoryChoices };
      delete memoryChoices[kind];
      await store.commit({ agents: [{ ...agent, memoryChoices }] });
    }, authorize);
  }

  sharingDefault(agentId: string, kind: MemoryCategory, choice: SharingChoice | null, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const agent = store.agents.get(agentId);
      const policyKind = kind === 'food' || kind === 'travel' ? 'preferences' : kind;
      // Ask Each Time is always there to choose; Always Add needs what bleib learned or the kind already Always Added.
      if (!agent?.browserSite || agent.revoked || (choice === 'always' && (sensitiveKind(policyKind) || store.privateKinds.has(policyKind) ||
          learnedChoice(agent.memoryChoices?.[kind]) !== choice && !this.automaticKind(store, agent, policyKind, now) ||
          !this.isAutomatic(store, agent, now) || !this.hasReleasedTo(store, agentId)))) {
        throw new UserError('This sharing suggestion is no longer available.');
      }
      const memoryDefaults = { ...agent.memoryDefaults };
      const memoryChoices = { ...agent.memoryChoices };
      if (choice) memoryDefaults[kind] = choice;
      else { delete memoryDefaults[kind]; delete memoryChoices[kind]; }
      // Ask Each Time for a category also ends each of its memories' own Always Add for this AI account.
      const entries = choice !== 'ask' ? [] : [...store.entries.values()].filter(entry => !entry.supersededBy &&
        entry.sharing?.[agentId] === 'always' && memoryCategory(entry) === kind).map(entry => {
        const sharing = { ...entry.sharing };
        delete sharing[agentId];
        return { ...entry, sharing };
      });
      await store.commit({ agents: [{ ...agent, memoryDefaults, memoryChoices }], ...(entries.length ? { entries } : {}) });
    }, authorize);
  }

  private async findTidyMemories(store: Store, now: number) {
    const activity = this.memoryActivity(this.sharedReceipts(store));
    const rows = [];
    for (const entry of [...store.entries.values()].reverse().filter(item => !item.supersededBy).slice(0, 200)) {
      const { body, metadata } = splitMarkdown(await store.readEntry(entry));
      if (body.length > 480) continue;
      const updatedAt = Math.max(0, Date.parse(String(metadata.updated ?? '')) || 0, entry.addedAt ?? 0);
      rows.push({ entry, body, reviewedAt: entry.reviewedAt, updatedAt,
        activityAt: Math.max(updatedAt, Date.parse(activity.get(entry.id) ?? '') || 0) });
    }
    return tidySuggestions(rows, store.privateKinds, now).slice(0, 12).map(({ entries, ...item }) => {
      const shown = entries.slice(0, 6);
      return { ...item, key: sha256(canonical(shown.map(({ entry, activityAt }) => ({ entry, activityAt })))),
        entries: shown };
    });
  }

  tidyMemories(authorize?: OwnerGuard) {
    return this.owner((store, now) => this.findTidyMemories(store, now), authorize);
  }

  tidyMemory(keys: string[], batch: boolean, choice: 'keep' | 'merge' | 'newest' | 'discard' | 'selected',
    authorize?: OwnerGuard, selectedId?: string) {
    return this.owner(async (store, now) => {
      const suggestions = (await this.findTidyMemories(store, now)).filter(item => keys.includes(item.key) && (!batch || item.safe));
      if (Boolean(selectedId) !== (choice === 'selected') || suggestions.length !== keys.length || !batch && keys.length !== 1 ||
          batch && choice !== 'merge' || suggestions.some(item =>
        choice === 'merge' && !item.safe || choice === 'newest' && item.type === 'stale' ||
        choice === 'discard' && item.type !== 'stale' || choice === 'selected' &&
          (item.type !== 'conflict' || !item.entries.some(({ entry }) => entry.id === selectedId)))) {
        throw new UserError('These memories changed. Review them again.');
      }
      if (this.#tidyUndo.size >= 32) throw new UserError('Wait for earlier review changes to finish before making more.');
      const rows: Entry[] = [];
      const deleted = new Set<string>();
      for (const item of suggestions) {
        for (const [index, { entry }] of item.entries.entries()) {
          rows.push(entry);
          if (choice === 'discard' || (choice === 'selected' ? entry.id !== selectedId : index && choice !== 'keep')) deleted.add(entry.id);
        }
      }
      const expires = now + tenMinutes;
      await store.commit({ entries: rows.filter(row => !deleted.has(row.id)).map(entry => ({ ...entry, reviewedAt: now })),
        deletions: [...deleted].map(id => ({ id, expires })) });
      const token = secret();
      this.#tidyUndo.set(token, { rows, deleted, reviewedAt: now, expires });
      this.scheduleDeletion();
      return { token };
    }, authorize);
  }

  undoTidy(token: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const record = this.#tidyUndo.get(token);
      if (!record || record.expires <= now || record.rows.some(entry => {
        const current = store.entries.get(entry.id);
        return record.deleted.has(entry.id) ? current : !current || current.reviewedAt !== record.reviewedAt || current.version !== entry.version;
      })) throw new UserError('These changes can no longer be undone.');
      const restored = [];
      for (const entry of record.rows) {
        if (record.deleted.has(entry.id)) restored.push(await store.putEntry({ ...entry, version: entry.version + 1 }, await store.readEntry(entry)));
        else restored.push({ ...store.entries.get(entry.id)!, reviewedAt: entry.reviewedAt });
      }
      await store.commit({ entries: restored });
      this.#tidyUndo.delete(token);
      this.scheduleDeletion();
    }, authorize);
  }

  entries(authorize?: OwnerGuard) {
    return this.owner(async store => {
      await this.migrateSlots(store, 64);
      this.startSlotMigration(store);
      return Array.from(store.entries.values()).filter(entry => !entry.supersededBy);
    }, authorize);
  }

  deleteEntry(id: string, version: number, authorize?: OwnerGuard) {
    return this.deleteEntries([{ id, version }], authorize);
  }

  // One Delete takes out every memory chosen, one or a whole import, and keeps them for ten minutes, so one Undo brings
  // back exactly what that Delete took (268 imported memories took 268 presses).
  deleteEntries(items: { id: string; version: number }[], authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entries = items.map(({ id, version }) => {
        const entry = store.entries.get(id);
        if (!entry || entry.workingRule?.pack || entry.supersededBy || entry.version !== version) {
          throw new UserError(items.length === 1 ? 'This memory changed. Open it again before deleting.'
            : 'Some of these memories changed. Select them again before deleting.');
        }
        return entry;
      });
      const token = secret();
      const expires = now + tenMinutes;
      await store.commit({ deletions: entries.map(({ id }) => ({ id, expires })) });
      this.#deletionUndo.set(token, { entries, expires });
      this.scheduleDeletion();
      return { token, count: entries.length };
    }, authorize);
  }

  // A rule pack comes and goes as one thing, as an installed extension does: removing it removes every rule it brought,
  // in every revision, each with the same ten-minute undo as Delete.
  removeWorkingPack(id: string, version: number, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      const pack = entry?.workingRule?.pack;
      if (!entry || !pack || entry.supersededBy || entry.version !== version) throw new UserError('This rule changed. Open it again before removing its pack.');
      const same = (other?: typeof pack) => other?.publisher === pack.publisher && other.name === pack.name && other.signer === pack.signer;
      const members = [...store.entries.values()].filter(item => item.kind === workingRulesKind && same(item.workingRule?.pack));
      const expires = now + tenMinutes;
      await store.commit({ deletions: members.map(item => ({ id: item.id, expires })) });
      const tokens = members.map(item => {
        const token = secret();
        this.#deletionUndo.set(token, { entries: [item], expires });
        return token;
      });
      this.scheduleDeletion();
      return { tokens, count: members.filter(item => !item.supersededBy).length };
    }, authorize);
  }

  // Undo restores all of one Delete or none of it: a memory that a newer one has replaced since keeps the rest out too,
  // so the library never ends up with part of what the person took out.
  undoDeletion(token: string, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const record = this.#deletionUndo.get(token);
      if (!record || record.expires <= now) throw new UserError('This memory can no longer be restored with Undo.');
      const live = [...store.entries.values()].filter(current => !current.supersededBy);
      for (const entry of record.entries) {
        const slot = replacementSlot(entry);
        if (store.entries.has(entry.id) || (slot && live.some(current => replacementSlot(current) === slot))) {
          throw new UserError('A newer memory already fills this place.');
        }
      }
      const restored = [];
      for (const entry of record.entries) restored.push(await store.putEntry({ ...entry, version: entry.version + 1 }, await store.readEntry(entry)));
      await store.commit({ entries: restored });
      this.#deletionUndo.delete(token);
      this.scheduleDeletion();
      return { count: restored.length };
    }, authorize);
  }

  // Each source's import, so the library can remove one AI's whole import in one step: the live memories it brought.
  importSources(authorize?: OwnerGuard) {
    return this.owner(async store => {
      const sources = new Map<string, { id: string; version: number }[]>();
      for (const entry of store.entries.values()) {
        if (entry.supersededBy || entry.workingRule) continue;
        const { metadata } = splitMarkdown(await store.readEntry(entry));
        const origin = (metadata.source as { origin?: unknown } | undefined)?.origin;
        const app = (metadata.x_import as { format?: unknown } | undefined)?.format;
        if (origin !== 'import' || typeof app !== 'string') continue;
        sources.set(app, [...sources.get(app) ?? [], { id: entry.id, version: entry.version }]);
      }
      return [...sources].map(([source, items]) => ({ source, items }));
    }, authorize);
  }

  deleteEverything(passphrase: string, authorize: OwnerGuard) {
    return this.owner(async store => {
      try {
        await store.erase(this.home, passphrase);
      } finally {
        this.close();
      }
    }, authorize);
  }

  entry(id: string, authorize?: OwnerGuard) {
    return this.owner(async store => {
      const entry = store.entries.get(id);
      if (!entry) throw new UserError('That note was not found.');
      return { ...entry, body: splitMarkdown(await store.readEntry(entry)).body };
    }, authorize);
  }

  edit(id: string, version: number, input: { title: string; body: string; kind: Kind; sensitive: boolean; ownerOnly?: boolean; category?: Entry['category'] | null }, authorize?: OwnerGuard) {
    return this.owner(async (store, now) => {
      const entry = store.entries.get(id);
      if (!entry || entry.version !== version) throw new UserError('This note changed. Open it again before saving.');
      if (entry.workingRule || input.kind === workingRulesKind) throw new UserError('Edit this from Working rules.');
      const title = input.title.trim();
      if (!title || title.length > 120 || byteLength(input.body) > maxMemoryBytes) {
        throw new UserError('Enter a title and keep the note at or below 128 KiB.');
      }
      const kind = kindSchema.parse(input.kind);
      const { metadata } = splitMarkdown(await store.readEntry(entry));
      const updated = new Date(now).toISOString();
      const sensitive = input.sensitive || sensitiveKind(kind) || store.privateKinds.has(kind) || sensitiveMemory(input.body);
      const markdown = formatMemory(input.body, { ...metadata, x_classification_confirmed: true }, {
        id, title, kind, sensitive, updated, created: String(metadata.recorded_at ?? updated),
      });
      const saved = await store.putEntry({ ...entry, title, kind, sensitive, version: version + 1,
        ownerOnly: input.ownerOnly ?? entry.ownerOnly, category: kind === 'preferences'
          ? input.category === null ? undefined : input.category ?? entry.category : undefined, alwaysAdd: undefined, sharing: undefined, reviewedAt: undefined, slot: await this.classifySlot(input.body) }, markdown);
      await store.commit({ entries: [saved] });
    }, authorize);
  }

  approvals(authorize?: OwnerGuard) {
    return this.owner((store, now) => Array.from(store.approvals.values()).filter(item =>
      !item.decided && item.expires > now && !store.agents.get(item.agentId)?.revoked &&
      (!item.browserScoped || this.#scopedApprovals.has(item.id)) &&
      (!item.browserSuggestion || [...this.#browserOffers.values()].some(offer => offer.approval?.id === item.id))), authorize);
  }

  grants(authorize?: OwnerGuard) {
    return this.owner((store, now) => {
      const grants = [...store.grants.values()].filter(grant => !grant.revoked && !store.agents.get(grant.agentId)?.revoked &&
        (grant.duration !== 'always' || now - grant.lastUsed < grantLifetime) &&
        (grant.duration !== 'once' || (grant.consumePreview?.expires ?? 0) > now));
      const disconnected = new Set(disconnectedBrowserAgents(store));
      // A disconnected browser AI keeps its row, as "Disconnected" with Reconnect.
      const agents = [...store.agents.values()].filter(agent => !agent.revoked || disconnected.has(agent)).map(agent => ({
        id: agent.id, name: agent.name, destination: agent.destination, browserSite: agent.browserSite, mcp: Boolean(agent.mcpKey),
        disconnected: agent.revoked,
        mcpRuleHook: Boolean(agent.mcpRuleHook), mcpFileSync: Boolean(agent.mcpFileSync),
        automatic: agent.browserSite && this.options.browserAutomaticDefault ? this.browserAutomaticChoice(store, agent) !== false
          : this.isAutomatic(store, agent, now) || grants.some(grant =>
          !agent.browserSite && grant.agentId === agent.id && grant.destination === agent.destination.value && grant.duration === 'always' &&
          !grant.sensitive && !sensitiveKind(grant.kind) && !store.privateKinds.has(grant.kind)),
        introduced: this.hasReleasedTo(store, agent.id),
        automaticBlocked: this.automaticBlocked(store, agent),
      }));
      return { agents, grants };
    }, authorize);
  }

  proposals(authorize?: OwnerGuard) {
    return this.owner(store => Array.from(store.proposals.values()).filter(item => !item.status && !item.importId).reverse(), authorize);
  }

  verifyReceipts(authorize?: OwnerGuard) {
    return this.owner(store => this.verified(store), authorize);
  }

  exportReceipts(id?: string, authorize?: OwnerGuard, save?: (value: ReturnType<typeof exportReceipts>) => Promise<void>) {
    return this.owner(async store => {
      const proof = await this.verified(store);
      const receipt = id ? store.receipts.get(id) : undefined;
      if (id && !receipt) throw new UserError('That receipt was not found.');
      const report = exportReceipts(receipt ? [receipt] : store.receipts.values(), proof, Boolean(save));
      return save ? save(report) : report;
    }, authorize);
  }

  exportEverything(authorize: OwnerGuard, save: (value: string) => Promise<void>) {
    return this.owner(async store => {
      const chain = await this.verified(store);
      const memories = await Promise.all([...store.entries.values()].filter(entry => !entry.supersededBy)
        .map(entry => store.readEntry(entry)));
      const receipts = exportReceipts(store.receipts.values(), chain, true);
      return save([
        '# bleib', '## Memories', ...memories, '## Receipts (JSON)',
        `\`\`\`json\n${JSON.stringify(receipts, null, 2)}\n\`\`\``,
      ].join('\n\n'));
    }, authorize);
  }

  // The readable export (L1): each live memory as the person wrote it, with its category, private flag and source,
  // and every receipt as Activity shows it, newest first, with its sent state.
  readableExport(authorize: OwnerGuard) {
    return this.owner(async store => ({
      memories: await this.readableMemories(store),
      receipts: [...store.receipts.values()].reverse().map(receipt => this.activityReceipt(receipt, store)),
    }), authorize);
  }

  private readableMemories(store: Store) {
    return Promise.all([...store.entries.values()].filter(entry => !entry.supersededBy).map(async entry => {
      const { metadata, body } = splitMarkdown(await store.readEntry(entry));
      const source = metadata.source as { origin?: unknown; at?: unknown } | undefined;
      const imported = metadata.x_import as { format?: unknown; details?: unknown } | undefined;
      const app = imported?.format ?? (entry.captureAgentId && store.agents.get(entry.captureAgentId)?.name);
      const text = (value: unknown) => typeof value === 'string' && value ? value : undefined;
      return {
        id: entry.id, text: body.trim(), kind: entry.kind, category: memoryCategory(entry),
        private: privateMemory(entry, store.privateKinds),
        source: { origin: text(source?.origin) ?? 'user', app: text(app), at: text(source?.at) },
        created: text(metadata.recorded_at ?? metadata.x_created), updated: text(metadata.updated),
        importDetails: importMetadata(imported?.details),
      };
    }));
  }

  previewBackupMerge(contents: BackupContents) {
    return this.owner(async store => {
      const { rows, revision, omitted } = await planBackupMerge(store, contents);
      return { revision, omitted, titles: rows.map(({ entry }) => entry.title) };
    });
  }

  saveBackupMerge(contents: BackupContents, revision: string) {
    return this.owner(async (store, now) => {
      const entries = await mergeBackup(store, contents, revision, now);
      const id = randomUUID();
      this.rememberImportUndo(id, { entries, previous: [], expires: now + tenMinutes });
      return { id, count: entries.length };
    });
  }

  backup(authorize: OwnerGuard, save: (value: Uint8Array) => Promise<void>) {
    return this.owner(async store => save(await store.backup()), authorize);
  }

  private async verified(store: Store) {
    try {
      return await store.verifyReceipts();
    } catch {
      this.close();
      throw new UserError('Receipt verification failed. The wallet was locked.');
    }
  }

  acknowledgeBrowserWrite(id: string, current: () => boolean) {
    return this.serial(async () => {
      const store = this.#state;
      if (store?.receipts.get(id)?.browser_write && !store.insertedBrowserReceipts.has(id) && this.live() && current()) {
        await store.commit({ insertedBrowserReceipts: [id] });
      }
    });
  }

  // The message the receipt's draft text went into was seen to go. `kept` is the entries still in it.
  acknowledgeBrowserSend(id: string, kept: number[] | undefined, current: () => boolean) {
    return this.serial(async () => {
      const store = this.#state;
      const receipt = store?.receipts.get(id);
      if (!store || !receipt?.browser_write || !store.insertedBrowserReceipts.has(id) || store.sentBrowserReceipts.has(id) ||
          kept && !validKept(kept, receipt.entries.length) || !this.live() || !current()) return false;
      const agent = store.agents.get(receipt.agent_id);
      const completed = agent && !agent.revoked && agent.destination.value === receipt.destination && this.browserSendCheckpoint(store, agent);
      await store.commit({ sentBrowserReceipts: [kept ? { id, kept } : { id }], ...(completed ? { agents: [completed] } : {}) });
      return true;
    });
  }

  private browserSendCheckpoint(store: Store, agent: Agent) {
    if (agent.browserRecipientUnknown || !store.lastReceipt || agent.browserSendCheckpoint === store.lastReceipt) return;
    return { ...agent, browserSendCheckpoint: store.lastReceipt };
  }

  acknowledgeBrowserRemoval(id: string, indices: number[], learn: boolean, current: () => boolean) {
    return this.serial(async () => {
      const store = this.#state;
      const receipt = store?.receipts.get(id);
      if (!store || !receipt?.browser_write || !store.insertedBrowserReceipts.has(id) ||
          store.sentBrowserReceipts.has(id) || !validRemoved(indices, receipt.entries.length) || !this.live() || !current()) return false;
      const before = store.removedBrowserReceipts.get(id) ?? [];
      const newlyRemoved = indices.filter(index => !before.includes(index));
      if (!newlyRemoved.length) return true;
      const site = receipt.browser_site;
      const browserSuggestionRemovals = learn && site && receipt.browser_share_mode === 'automatic'
        ? [...new Set(newlyRemoved.map(index => receipt.entries[index]!.id))].map(entry => {
          const prior = store.browserSuggestionRemovals.get(site + ':' + entry);
          return { site, entry, count: Math.min(2, (prior?.count ?? 0) + 1), at: this.now() };
        }) : [];
      await store.commit({ removedBrowserReceipts: [{ id, indices: [...before, ...newlyRemoved].sort((a, b) => a - b) }],
        browserSuggestionRemovals });
      return true;
    });
  }

  browserSuggestionExclusions(authorize?: OwnerGuard) {
    return this.owner(store => [...store.browserSuggestionRemovals.values()].flatMap(({ site, entry, count, at }) => {
      const memory = store.entries.get(entry);
      return count >= 2 && memory && !memory.supersededBy ? [{ site, entry, at, title: memory.title }] : [];
    }), authorize);
  }

  restoreBrowserSuggestion(site: BrowserSite, entry: string, authorize?: OwnerGuard) {
    return this.owner(async store => {
      await store.commit({ browserSuggestionRemovals: [{ site, entry, count: 0, at: this.now() }] });
    }, authorize);
  }

  private confirmedReceipts(store: Store) {
    return [...store.receipts.values()].filter(receipt => !receipt.browser_write || store.insertedBrowserReceipts.has(receipt.receipt_id));
  }

  // The weekly summary counts direct releases and observed sends here. Draft exposure has its own weekly totals.
  private sharedReceipts(store: Store) {
    return [...store.receipts.values()].flatMap(receipt => {
      if (!receipt.browser_write) return [receipt];
      if (!store.sentBrowserReceipts.has(receipt.receipt_id)) return [];
      const kept = store.sentBrowserReceipts.get(receipt.receipt_id);
      return [kept ? { ...receipt, entries: kept.map(index => receipt.entries[index]!), kinds: kept.map(index => receipt.kinds[index]!) } : receipt];
    });
  }

  private sharingSummary(store: Store, now: number) {
    return summarize(this.sharedReceipts(store), now, {
      inserted: this.confirmedReceipts(store),
      uncertain: [...store.receipts.values()].filter(receipt =>
        receipt.browser_write && !store.insertedBrowserReceipts.has(receipt.receipt_id)),
    });
  }

  private activityReceipt(receipt: Receipt, store: Store): ActivityReceipt {
    if (!receipt.browser_write) return receipt;
    const kept = store.sentBrowserReceipts.get(receipt.receipt_id);
    const removed = store.removedBrowserReceipts.get(receipt.receipt_id);
    return { ...receipt, insertion: store.sentBrowserReceipts.has(receipt.receipt_id) ? 'sent'
      : removed?.length === receipt.entries.length ? 'removed'
      : store.insertedBrowserReceipts.has(receipt.receipt_id) ? 'unsent' : 'unconfirmed',
    ...(kept && { sent_entries: kept }), ...(removed && { removed_entries: removed }) };
  }

  activityReceipts(id: string | undefined, authorize?: OwnerGuard) {
    return this.readReceipts(id, authorize, (receipt, store) => this.activityReceipt(receipt, store));
  }

  receipts(id?: string, authorize?: OwnerGuard) {
    return this.readReceipts(id, authorize, receipt => receipt);
  }

  private readReceipts<T>(id: string | undefined, authorize: OwnerGuard | undefined, project: (receipt: Receipt, store: Store) => T) {
    return this.owner(store => {
      if (!id) return Array.from(store.receipts.values()).reverse().map(receipt => project(receipt, store));
      const receipt = store.receipts.get(id);
      if (!receipt) throw new UserError('That receipt was not found.');
      return [project(receipt, store)];
    }, authorize);
  }

  receiptMemorySources(authorize?: OwnerGuard) {
    return this.owner(store => {
      const sources = new Map<string, { id: string; title?: string; kind: Kind }>();
      for (const receipt of [...store.receipts.values()].reverse()) {
        const facts = aboutFacts(receipt.content, receipt.entries.length) ?? receipt.content.split('\n');
        receipt.entries.forEach(({ id }, index) => {
          if (sources.has(id)) return;
          const entry = store.entries.get(id);
          const kind = entry?.kind ?? receipt.kinds[index];
          if (!kind) return;
          const original = facts.length === receipt.entries.length ? facts[index]?.trim().slice(0, 120) : undefined;
          sources.set(id, { id, kind, title: entry && !entry.supersededBy ? entry.title : original });
        });
      }
      return [...sources.values()];
    }, authorize);
  }
}
