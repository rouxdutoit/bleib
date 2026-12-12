import { appRulesGroup } from './owner-skills';
import { appApproval, connectApps } from './mcp-view';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import type { VaultStatus } from './vault-onboarding';
import type { Approval, Destination, Entry, Kind } from '../../wallet/src/domain';
import type { BrowserConnections } from '../../wallet/src/browser-connections';
import type { Wallet } from '../../wallet/src/wallet';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import { bleibCard, cardPills, pillRemove } from './ui/bleib-card';
import { actions, button, element, quietButton } from './ui/elements';
import { kindLabels } from './owner-copy';
import { complete } from './ui/button-state';
import { focusQuietly } from './ui/focus';
import { dialog, doneAction, kindChoiceLabel, kindLabel, kindPill, kindSymbol, paginate,
  type OwnerView, type Page } from './owner-controls';
import { alert, description, field, input, password, section, select, switchField, symbolPill } from './ui/forms';
import { showAlert } from './ui/dialog';
import { chevron, disclosure, groupFooter, ownerIcon, placeholderRow, providerIcon, rowContent, rowList, textPair } from './ui/layout';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { providerTextAccess } from './provider-consent';
import { providers, sites, type Site } from './providers';

type Grants = Awaited<ReturnType<Wallet['grants']>>;
type Tool = Awaited<ReturnType<Wallet['installedClients']>>[number];
type Rule = Awaited<ReturnType<Wallet['rules']>>[number];

function destinationLabel(view: OwnerView, destination: Destination) {
  return destination.value === 'local' ? view.copy.onDevice : destination.provider ?? view.copy.hosted;
}

export async function approvals(view: OwnerView, selected?: string, vault?: VaultStatus) {
  const { copy, stage } = view;
  const notices = await ownerCall({ action: 'destination-alerts' });
  if (!view.report(notices)) return;
  const alerts = notices.value as { name: string }[];
  if (alerts.length) stage.append(section(copy.blocked, element('p', copy.blockedExplain),
    ...alerts.map(item => element('p', item.name)), actions(doneAction(view, copy.dismiss, copy.reviewed,
      () => ownerCall({ action: 'clear-alerts' }), undefined, () => view.reload()))));
  const list = element('div', '', 'stack');
  const more = element('div');
  stage.append(list, more);
  await paginate<Approval>(view, more, offset => ({ action: 'approvals', offset }), items => {
    if (!items.length) list.append(element('p', copy.approvalEmpty, 'card'));
    for (const item of items) list.append(approvalCard(view, item, vault));
  });
  if (selected) {
    const result = await ownerCall({ action: 'approvals', id: selected });
    if (view.report(result)) {
      const item = (result.value as Page<Approval>).items[0];
      if (item) approvalDialog(view, item, vault);
    }
  }
}

function approvalTile(item: Approval) {
  if (item.sensitiveKinds.length) return ownerIcon('lock');
  const kind = item.needed[0];
  return kind ? ownerIcon(kindSymbol(kind)) : providerIcon(item.agentName, item.destination.provider);
}

function markPrivateApproval(node: HTMLElement, item: Approval) {
  if (item.sensitiveKinds.length) node.dataset.privacy = item.sensitiveKinds.includes('health') ? 'health' : 'private';
}

function approvalTitle(view: OwnerView, item: Approval) {
  const kinds = [...new Set(item.sensitiveKinds)];
  const kind = kinds.length === 1 ? kinds[0] : undefined;
  return kind ? view.copy.shareKind(item.agentName, kindLabel(view, kind)) : view.copy.share(item.agentName);
}

export function approvalCard(view: OwnerView, item: Approval, vault?: VaultStatus) {
  const { copy } = view;
  if (item.mcp) return bleibCard(copy.share(item.agentName),
    actions(button(copy.show, () => appApproval(view, item, vault), true)));
  const card = section(approvalTitle(view, item), element('p', item.ownerTask ?? item.ask.purpose, 'request-purpose'),
    element('p', item.sensitiveKinds.length ? copy.sharingPrivacy : copy.firstShare, 'secondary'),
    actions(button(copy.show, () => approvalDialog(view, item, vault), true)));
  card.classList.add('request-card');
  markPrivateApproval(card, item);
  card.prepend(approvalTile(item));
  return card;
}

function approvalDialog(view: OwnerView, item: Approval, vault?: VaultStatus) {
  if (item.mcp) return appApproval(view, item, vault);
  const { copy } = view;
  const isPrivate = item.sensitiveKinds.length > 0;
  const shell = dialog(view, approvalTitle(view, item), modal => {
    const proof = isPrivate ? ownerVerification(view, vault, undefined, dialogSignal(modal)) : undefined;
    const output = alert();
    // What goes out is quoted, read-only text, never drawn like a field the person could edit.
    const preview = element('blockquote', item.content || copy.nothingShared, 'shared-quote');
    preview.dir = 'auto';
    const run = (choice: 'once' | 'no') => {
      const command = { action: 'approve', id: item.id, choice } as const;
      return choice !== 'no' && proof ? proof.run({ action: 'owner', command }) : ownerCall(command);
    };
    // One step: the decision closes the alert, and a request from a chat returns there, where the detail goes in by
    // itself (the worker brings the chat tab forward). Nothing is left to dismiss.
    const finished = () => {
      modal.addEventListener('close', () => void view.reload(), { once: true });
      modal.close();
    };
    const allow = doneAction(view, copy.allow, copy.allowed, () => run('once'), output, finished);
    const deny = doneAction(view, copy.notNow, copy.reviewed, () => run('no'), output, finished);
    deny.classList.remove('primary');
    deny.classList.add('plain');
    deny.autofocus = true;
    proof?.watch(allow);
    const badge = element('div', '', 'actions');
    badge.append(...item.needed.map(kind => {
      if (kind !== 'health' || !item.sensitiveKinds.includes(kind)) return kindPill(view, kind);
      const health = symbolPill(kindLabel(view, kind), 'lock');
      health.classList.add('approval-kind');
      health.dataset.privacy = 'health';
      return health;
    }));
    const reason = element('div', '', 'request-reason');
    reason.id = 'share-alert-reason';
    modal.setAttribute('aria-describedby', reason.id);
    const task = element('p', item.ownerTask ? copy.sharingTask(item.ownerTask) : item.ask.purpose, 'request-purpose');
    task.dir = 'auto';
    reason.append(task, element('p', isPrivate ? copy.sharingPrivacy : copy.firstShare, 'secondary'));
    const extra = element('div', '', 'stack');
    extra.append(element('p', copy.sharingPrivacy), ...(item.skipped?.length ? [element('p', copy.omitted)] : []));
    const details = disclosure(view.language === 'de' ? 'Was privat bleibt' : 'What stays private', extra);
    details.classList.add('sharing-details');
    return { body: [reason, description([[copy.where, destinationLabel(view, item.destination)]]),
      element('h3', copy.shareDetails), preview, badge, details, ...(proof?.controls ?? []), output], primary: allow, cancel: deny };
  }, copy.close);
  shell.classList.add('sharing-dialog', 'alert-panel', 'alert-wide');
  const safe = shell.querySelector<HTMLButtonElement>('.sheet-actions button');
  if (safe) focusQuietly(safe);
  shell.classList.toggle('sharing-proof', isPrivate);
  markPrivateApproval(shell, item);
  shell.querySelector('.sheet-header')?.prepend(approvalTile(item));
  shell.setAttribute('role', 'alertdialog');
  shell.addEventListener('close', () => {
    if (location.hash.startsWith('#approvals/')) history.replaceState(null, '', '#approvals');
  }, { once: true });
}

type Agent = Grants['agents'][number];

// Disconnect asks first and names what stops, as macOS asks before removing a login item.
// Resolves true once the AI is disconnected.
function confirmDisconnect(view: OwnerView, ai: Agent) {
  const { copy } = view;
  return new Promise<boolean>(resolve => {
    let disconnected = false;
    const shell = showAlert(view.stage, copy.disconnectTitle(ai.name), alertDialog => {
      const output = alert();
      const disconnect = button(copy.disconnect, async () => {
        if (!view.report(await ownerCall({ action: 'revoke', target: ai.id }), output)) return;
        disconnected = true;
        alertDialog.close();
      });
      disconnect.classList.add('destructive');
      // A coding tool pairs again with a new code, so only a browser AI promises a reconnect.
      return { message: ai.browserSite ? copy.disconnectMessage(ai.name) : copy.disconnectAppMessage(ai.name), body: [output],
        cancel: button(copy.cancel, () => alertDialog.close()), actions: [disconnect] };
    });
    shell.classList.add('ai-disconnect');
    shell.addEventListener('close', () => resolve(disconnected), { once: true });
  });
}

// Reconnects an AI and puts its connected row where `row` was. Rows change in place, so the view and its tells stay
// current (a full reload would retire the tell carrying the Undo).
async function reconnectRow(view: OwnerView, ai: Agent, paused: boolean, row: HTMLElement) {
  if (!view.report(await ownerCall({ action: 'reconnect', id: ai.id }))) return;
  const next = AI(view, { ...ai, disconnected: false }, paused);
  const focused = row.contains(document.activeElement);
  row.replaceWith(next);
  if (focused) next.focus();
  view.banner(view.copy.reconnected);
}

// A disconnected AI keeps its row, saying so, with the one button that undoes it.
function disconnectedRow(view: OwnerView, ai: Agent, paused: boolean) {
  const { copy } = view;
  const row = element('div', '', 'ai-settings-row');
  const reconnect = button(copy.reconnect, () => reconnectRow(view, ai, paused, row));
  row.dataset.disconnected = '';
  return rowContent(row, providerIcon(ai.name, ai.destination.provider), textPair(ai.name, copy.disconnected), reconnect);
}

// The tell after Disconnect carries the Undo, as Delete's does: the AI's pill, whose × reconnects it.
function disconnectedTell(view: OwnerView, ai: Agent, paused: boolean, row: HTMLElement) {
  const { copy } = view;
  const pill = symbolPill(ai.name);
  pillRemove(pill, `${copy.undo}: ${ai.name}`, () => reconnectRow(view, ai, paused, row));
  view.banner(copy.offFor(ai.name), cardPills(pill));
}

// Add on a Private detail in a chat opens this small window and nothing else: what goes out, quoted
// exactly, the chat it is for, and the device's own verification. With a passkey it starts at once, as AutoFill asks for
// Touch ID, and verifying is the Allow; the passphrase is the fallback. Deciding closes the window back to the chat.
export async function approvalWindow(view: OwnerView, root: HTMLElement, id: string, vault?: VaultStatus) {
  const { copy } = view;
  const result = await ownerCall({ action: 'approvals', id });
  const item = result.state === 'owner_ok' ? (result.value as Page<Approval>).items[0] : undefined;
  const panel = element('section', '', 'card lock-card approve-card');
  root.replaceChildren(panel);
  if (!item || item.mcp) {
    panel.append(element('p', copy.approvalEmpty));
    return;
  }
  const controller = new AbortController();
  addEventListener('pagehide', () => controller.abort(), { once: true });
  // The passkey first and, on a vault that also has a passphrase, Use a Passphrase as the fallback; either one is
  // accepted.
  const proof = item.sensitiveKinds.length ? ownerVerification(view, vault, vault?.passkey && !vault.passphrase ? 'passkey' : undefined, controller.signal) : undefined;
  const output = alert();
  const heading = element('h1', approvalTitle(view, item));
  heading.id = `approve-${item.id}`;
  panel.setAttribute('aria-labelledby', heading.id);
  const task = element('p', item.ownerTask ? copy.sharingTask(item.ownerTask) : item.ask.purpose, 'secondary');
  task.dir = 'auto';
  const quote = element('blockquote', item.content || copy.nothingShared, 'shared-quote');
  quote.dir = 'auto';
  const run = (choice: 'once' | 'no') => {
    const command = { action: 'approve', id: item.id, choice } as const;
    return choice !== 'no' && proof ? proof.run({ action: 'owner', command }) : ownerCall(command);
  };
  // The worker closes this window once the decision is in and brings the chat forward, where the detail goes in by itself.
  const allow = doneAction(view, copy.allow, copy.allowed, () => run('once'), output);
  const deny = doneAction(view, copy.notNow, copy.reviewed, () => run('no'), output);
  deny.classList.remove('primary');
  deny.classList.add('plain');
  if (proof) proof.watch(allow);
  const head = approvalTile(item);
  head.classList.add('approve-glyph');
  const footer = actions(deny, allow);
  footer.classList.add('setup-actions');
  panel.append(head, heading, task, quote, ...(proof?.controls ?? []), output, footer);
  document.title = approvalTitle(view, item);
  // The passkey starts with the window; cancelling it leaves Allow Once to try again. The passphrase field takes focus
  // once it is on screen and the window has focus, so typing goes straight in.
  // A window that waited for another one starts nothing by itself: the person reads whose request
  // it is, then Allow Once asks for the passkey.
  const waited = location.hash.split('/')[2] === 'next';
  if (proof?.usesPasskey() && !waited) void run('once').then(reply => { if (reply.state !== 'cancelled' && view.report(reply, output)) complete(allow); });
  else focusWhenShown(() => proof?.passphraseField() ?? allow, controller.signal);
}

// Turn On in a chat whose AI was disconnected: bleib's own small window asks once, and Turn On reconnects that chat's
// account; the worker then closes the window and the chat says bleib is on.
export function reconnectWindow(view: OwnerView, root: HTMLElement, site: Site) {
  const { copy } = view;
  const name = providers[site].name;
  const panel = element('section', '', 'card lock-card approve-card');
  root.replaceChildren(panel);
  const heading = element('h1', copy.turnOnTitle(name));
  heading.id = `reconnect-${site}`;
  panel.setAttribute('aria-labelledby', heading.id);
  const head = providerIcon(site);
  head.classList.add('approve-glyph');
  const output = alert();
  const turnOn = doneAction(view, copy.turnOn, copy.reconnected, () => ownerMessage({ action: 'reconnect-confirm', site }), output);
  const notNow = button(copy.notNow, () => window.close());
  notNow.classList.add('plain');
  const footer = actions(notNow, turnOn);
  footer.classList.add('setup-actions');
  panel.append(head, heading, element('p', copy.turnOnLine(name), 'secondary'), output, footer);
  document.title = copy.turnOnTitle(name);
  focusWhenShown(() => turnOn, new AbortController().signal);
}

// A new window gets keyboard focus a moment after its first paint, so focusing at once can land nowhere.
// A button bleib focuses shows no ring until the keyboard is used, as the reveal's primary does.
function focusWhenShown(target: () => HTMLElement | undefined, signal: AbortSignal) {
  const place = () => {
    const field = target();
    if (!field || document.activeElement === field || document.activeElement && document.activeElement !== document.body) return;
    if (field instanceof HTMLButtonElement) focusQuietly(field);
    else field.focus();
  };
  requestAnimationFrame(place);
  addEventListener('focus', place, { once: true, signal });
}

function AI(view: OwnerView, ai: Agent, paused: boolean): HTMLElement {
  const { copy } = view;
  if (ai.disconnected) return disconnectedRow(view, ai, paused);
  const automatic = input('', 'checkbox');
  automatic.checked = ai.automatic;
  // A switch that can't turn on is dimmed with a footnote that says why and what to do, as Apple dims a setting it can't
  // apply; it never flips and snaps back (LOOPFIX 8).
  const blocked = !ai.automatic && ai.browserSite ? ai.automaticBlocked : undefined;
  automatic.disabled = Boolean(blocked) || !ai.browserSite && !ai.introduced && !ai.automatic;
  const why = element('p', blocked ? copy.automaticBlocked(blocked, ai.name, ai.browserSite) : '', 'secondary automatic-footnote');
  why.hidden = !blocked;
  let disconnected = false;
  const status = () => disconnected ? copy.disconnected : paused ? copy.paused : automatic.checked ? copy.automatic : copy.suggests;
  const badge = element('span', status(), 'secondary');
  badge.setAttribute('role', 'status');
  const output = alert();
  automatic.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    automatic.disabled = true;
    const result = await ownerCall({ action: 'automatic', id: ai.id, enabled: automatic.checked });
    if (view.report(result, output)) badge.textContent = status();
    else {
      automatic.checked = !automatic.checked;
      if (/^automatic_/u.test(result.state)) {
        output.replaceChildren();
        why.textContent = copy.automaticBlocked(result.state, ai.name, ai.browserSite);
        why.hidden = false;
        automatic.disabled = true;
        return;
      }
    }
    automatic.disabled = false;
  });
  automatic.setAttribute('aria-describedby', why.id = 'automatic-why-' + ai.id);
  const toggle = element('div', '', 'automatic-setting');
  toggle.append(field(copy.automaticChoice, automatic), why);
  toggle.hidden = !ai.browserSite;
  const choice = actions();
  let sheet: HTMLDialogElement | undefined;
  // The open sheet shows the AI's state in place; the list follows when the sheet closes.
  const show = (off: boolean) => {
    disconnected = off;
    toggle.hidden = off || !ai.browserSite;
    badge.textContent = status();
    choice.replaceChildren(off ? reconnect : disconnect);
  };
  // Destructive and quiet, as Apple draws Remove in a sheet: red text, never the black primary.
  const disconnect = quietButton(copy.disconnect, async () => {
    if (!await confirmDisconnect(view, ai)) return;
    show(true);
    // A coding tool leaves the list; it pairs again with a new code.
    if (!ai.browserSite) sheet?.close();
  });
  disconnect.classList.add('destructive');
  const reconnect = button(copy.reconnect, async () => {
    if (view.report(await ownerCall({ action: 'reconnect', id: ai.id }), output)) show(false);
  });
  const open = button('', () => {
    show(false);
    sheet = dialog(view, ai.name, () => [description([[copy.where, destinationLabel(view, ai.destination)]]),
      ...(paused ? [element('p', copy.pausedHere, 'secondary')] : []),
      // Its switch and Disconnect act at once, so the sheet closes with Done, never a Cancel that undoes nothing.
      toggle, choice, output], view.language === 'de' ? 'Fertig' : 'Done');
    sheet.addEventListener('close', () => {
      if (!disconnected) return;
      if (!ai.browserSite) { void view.reload(); return; }
      // Back in the list, the row says Disconnected and the tell carries the Undo.
      const row = disconnectedRow(view, ai, paused);
      open.replaceWith(row);
      row.querySelector('button')?.focus({ preventScroll: true });
      disconnectedTell(view, ai, paused, row);
    }, { once: true });
  });
  open.classList.add('ai-settings-row', 'navigation-row');
  open.setAttribute('aria-haspopup', 'dialog');
  // A navigation row (rule 9): how this AI gets your memories, then the chevron that opens its sheet.
  const accessory = element('span', '', 'row-accessory');
  accessory.append(badge, chevron());
  return rowContent(open, providerIcon(ai.name, ai.destination.provider), textPair(ai.name), accessory);
}

async function pausedSites() {
  if (desktop) return new Set<Site>();
  // The mute switch belongs to this browser profile.
  const access = await Promise.allSettled(sites.map(site => providerTextAccess(site)));
  return new Set(sites.filter((_, index) => {
    const result = access[index];
    return result?.status === 'fulfilled' && result.value !== 'allowed';
  }));
}

export async function ais(view: OwnerView) {
  const { copy, stage } = view;
  const result = await ownerCall({ action: 'grants' });
  if (!view.report(result)) return;
  const { agents, grants } = result.value as Grants;
  const paused = agents.some(ai => ai.browserSite) ? await pausedSites() : new Set<Site>();
  const rows = element('div', '', 'group-rows');
  rows.append(...agents.map(ai => AI(view, ai, ai.browserSite !== undefined && paused.has(ai.browserSite))));
  if (!agents.length) rows.append(placeholderRow(copy.noAIs));
  const connected = rowList(copy.connectedAIs, rows);
  // What stays private and what an AI may keep is said once, under the AIs it is about.
  connected.append(groupFooter(copy.alwaysAsk), groupFooter(copy.providerMayKeep));
  stage.append(connected);
  if (!desktop) stage.append(...await connectApps(view, agents), ...await appRulesGroup(view));
  if (grants.length) {
    stage.append(navigationGroup(copy.accessDecisions, 'key', () => {
      dialog(view, copy.accessDecisions, () => grants.map(grant => {
        const name = agents.find(ai => ai.id === grant.agentId)?.name ?? '';
        const output = alert();
        return actions(element('span', name), kindPill(view, grant.kind), doneAction(view, copy.remove, copy.reviewed,
          () => ownerCall({ action: 'revoke', target: grant.id }), output), output);
      }));
    }));
  }
  await alwaysAdd(view);
  await tools(view);
  await advanced(view, agents);
}

// A drill-down is a row with a chevron in its own group, as in System Settings, never a loose link.
function navigationGroup(title: string, symbol: Parameters<typeof ownerIcon>[0], open: () => void) {
  const control = rowContent(button('', open), ownerIcon(symbol), textPair(title), chevron());
  control.setAttribute('aria-haspopup', 'dialog');
  const rows = element('div', '', 'group-rows');
  rows.append(control);
  const group = element('section', '', 'grouped-list');
  group.append(rows);
  return group;
}

async function alwaysAdd(view: OwnerView) {
  const { copy } = view;
  const rows = element('div', '', 'group-rows');
  const more = element('div');
  const group = rowList(copy.alwaysAdd, rows);
  group.append(groupFooter(copy.alwaysAddExplain), more);
  view.stage.append(group);
  await paginate<Entry>(view, more, offset => ({ action: 'always-add-entries', offset }), entries => {
    if (!entries.length) rows.append(placeholderRow(copy.alwaysAddEmpty));
    for (const entry of entries) {
      const control = input('', 'checkbox');
      control.checked = Boolean(entry.alwaysAdd);
      const output = alert();
      control.addEventListener('change', async event => {
        if (!event.isTrusted) return;
        control.disabled = true;
        const enabled = control.checked;
        const result = await ownerCall({ action: 'always-add', id: entry.id, version: entry.version, enabled });
        if (!view.report(result, output)) control.checked = !enabled;
        control.disabled = false;
      });
      rows.append(rowContent(element('div'), ownerIcon(kindSymbol(memoryCategory(entry))), textPair(entry.title), switchField(entry.title, control, false)), output);
    }
  });
}

type Connection = ReturnType<BrowserConnections['list']>[number];

function connectionCard(view: OwnerView, item: Connection, dates: Intl.DateTimeFormat) {
  const { copy } = view;
  const output = alert();
  const request = section(item.browser, element('p', copy.matchingCode(item.code)),
    element('p', dates.format(item.requestedAt)),
    actions(doneAction(view, copy.connect, copy.connected, () => ownerCall({ action: 'approve-browser', id: item.id }), output),
      button(copy.notNow, async () => {
        if (view.report(await ownerCall({ action: 'decline-browser', id: item.id }), output)) await view.reload();
      })), output);
  window.setTimeout(() => { if (request.isConnected) void view.reload(); }, Math.max(0, item.expiresAt - Date.now()));
  return request;
}

async function tools(view: OwnerView) {
  const { copy, stage } = view;
  if (!desktop) return;
  const pending = await ownerCall({ action: 'connections' });
  if (!view.report(pending)) return;
  const items = pending.value as Connection[];
  const dates = new Intl.DateTimeFormat(view.language, { dateStyle: 'short', timeStyle: 'short' });
  stage.append(section(copy.connections, element('p', copy.connectExplain),
    ...(!items.length ? [element('p', copy.connectEmpty)] : items.map(item => connectionCard(view, item, dates))),
    actions(button(copy.refresh, () => view.reload()))));
  const result = await ownerCall({ action: 'installed-tools' });
  if (!view.report(result)) return;
  const installed = result.value as Tool[];
  if (installed.length) {
    const rows = element('div', '', 'group-rows');
    rows.append(...installed.map(tool => {
      const row = rowContent(element('section', '', 'tool-row'), providerIcon(tool.name), element('h3', tool.name, 'cell-copy'),
        button(copy.connect, () => connectTool(view, tool)));
      return row;
    }));
    stage.append(rowList(copy.tools, rows));
  }
}

function connectTool(view: OwnerView, tool: Tool) {
  const { copy } = view;
  dialog(view, `${copy.connect} · ${tool.name}`, () => {
    const destination = select([['', '—'], ['local', copy.onDeviceChoice], ['provider', copy.hostedChoice]], '');
    const provider = input('', 'text', 100);
    const providerField = field(copy.provider, provider);
    providerField.hidden = true;
    destination.addEventListener('change', () => { providerField.hidden = destination.value !== 'provider'; });
    const proof = password();
    const output = alert();
    // Connect stays dimmed until every field it needs has something in it, so nothing can be sent half filled.
    const connect = doneAction(view, copy.connect, copy.connected, () => {
      const result = ownerCall({ action: 'connect-tool', client: tool.client, digest: tool.digest,
        destination: destination.value === 'local' ? 'local' : `provider:${provider.value.trim()}`, passphrase: proof.value });
      proof.value = '';
      return result;
    }, output);
    const ready = () => { connect.disabled = !destination.value || destination.value === 'provider' && !provider.value.trim() || !proof.value; };
    for (const control of [destination, provider, proof]) control.addEventListener('input', ready);
    destination.addEventListener('change', ready);
    ready();
    return [field(copy.where, destination), providerField, field(copy.passphrase, proof), actions(connect), output];
  });
}

async function advanced(view: OwnerView, agents: Grants['agents']) {
  const { copy } = view;
  const [list, kinds] = await Promise.all([ownerCall({ action: 'rules' }), ownerCall({ action: 'private-kinds' })]);
  if (!view.report(list) || !view.report(kinds) || !view.stage.isConnected) return;
  view.stage.append(navigationGroup(copy.advanced, 'settings', () => {
    dialog(view, copy.advanced, () => [kindSettings(view, kinds.value as Kind[]), ruleSettings(view, list.value as Rule[], agents)]);
  }));
}

function kindSettings(view: OwnerView, kinds: Kind[]) {
  const choices = (Object.keys(kindLabels) as (keyof typeof kindLabels)[]).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];
  const picked = new Set(kinds);
  const output = alert();
  const fields = choices.map(kind => {
    const control = input('', 'checkbox');
    control.checked = picked.has(kind);
    control.addEventListener('change', () => { if (control.checked) picked.add(kind); else picked.delete(kind); });
    return field(kindLabel(view, kind), control, 'checkbox');
  });
  return section(view.copy.privateKinds, ...fields, actions(doneAction(view, view.copy.save, view.copy.saved,
    () => ownerCall({ action: 'mark-private', kinds: [...picked] }), output, () => view.reload())), output);
}

function ruleLabel(view: OwnerView, policy: Rule['policy']) {
  const { copy } = view;
  if (policy.type === 'constraint') {
    const amount = new Intl.NumberFormat(view.language, { style: 'currency', currency: 'EUR' }).format(policy.cents / 100);
    return copy.ruleBudget(policy.topic, amount);
  }
  const kind = kindLabel(view, policy.kind);
  if (policy.type === 'restrict') return copy.ruleAI(kind, policy.agentName);
  return policy.hosted ? copy.ruleLocal(kind) : copy.ruleBlocked(kind);
}

function ruleSettings(view: OwnerView, rules: Rule[], agents: Grants['agents']) {
  const { copy } = view;
  const operation = select([['all', copy.blockAll], ['hosted', copy.blockHosted],
    ...(agents.length ? [['ai', copy.onlyAI] as [string, string]] : []), ['budget', copy.budget]], 'all');
  const kinds = Object.keys(kindLabels).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];
  const kind = select(kinds.map(kind => [kind, kindChoiceLabel(view, kind)]), 'health');
  const who = select(agents.map(agent => [agent.name, agent.name]), agents[0]?.name ?? '');
  const topic = input('', 'text', 80);
  const limit = input('', 'text', 12);
  limit.inputMode = 'decimal';
  const fields = { kind: field(copy.kind, kind), who: field(copy.who, who),
    topic: field(copy.topic, topic), limit: field(copy.limit, limit) };
  function updateFields() {
    fields.kind.hidden = operation.value === 'budget';
    fields.who.hidden = operation.value !== 'ai';
    fields.topic.hidden = fields.limit.hidden = operation.value !== 'budget';
  }
  operation.addEventListener('change', updateFields);
  updateFields();
  const output = alert();
  const preview = button(copy.rulePreview, async () => {
    const raw = operation.value === 'ai' ? `Only ${who.value} may see ${kind.value}`
      : operation.value === 'budget' ? `Keep ${topic.value} under €${limit.value}`
        : `Never share ${kind.value}${operation.value === 'hosted' ? ' with hosted models' : ''}`;
    const result = await ownerCall({ action: 'preview-rule', text: raw });
    if (!view.report(result, output)) return;
    const { fingerprint, text, policy } = result.value as { text: string; fingerprint: string; policy: Rule['policy'] };
    dialog(view, copy.ruleConfirm, shell => [element('p', ruleLabel(view, policy)), actions(doneAction(view, copy.save, copy.saved,
      () => ownerCall({ action: 'save-rule', text, fingerprint }), undefined, () => {
        shell.addEventListener('close', () => void view.reload(), { once: true });
      }))]);
  }, true);
  return section(copy.rules, ...rules.map(item => {
    return actions(element('span', ruleLabel(view, item.policy)), doneAction(view, copy.remove, copy.reviewed,
      () => ownerCall({ action: 'remove-rule', id: item.id }), output, () => view.reload()));
  }), field(copy.rule, operation), ...Object.values(fields), actions(preview), output);
}
