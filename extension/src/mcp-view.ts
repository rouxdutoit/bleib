import { codingClient, connectionCode, mcpClients, type McpClient } from '../../wallet/src/mcp-protocol';
import type { Approval } from '../../wallet/src/domain';
import { appConnectBrowser, appConnectCommand, appConnectionsKey } from './mcp-command';
import { copyPill } from './ui/copy-pill';
import { send } from './messages';
import { dialog, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerCall } from './owner-transport';
import { bleibCard, cardPills } from './ui/bleib-card';
import { actions, button, element, setLines } from './ui/elements';
import { alert, field, input, switchField, symbolPill } from './ui/forms';
import { formGroup, groupFooter, listRows, navigationRow, notification, ownerIcon, providerIcon, rowList, textPair } from './ui/layout';
import type { VaultStatus } from './vault-onboarding';
import { ruleOfferKey, workingRuleAsk, type RuleOffer } from './working-rule-ask';

type Pending = { id: string; agentName: string; expires: number };

async function pending() {
  const result = await send({ action: 'mcp-pending' });
  return result.state === 'ready' ? result.value as Pending[] : [];
}

export async function appRequestCard(language: 'en' | 'de') {
  const [item] = await pending();
  if (!item) {
    const { value } = await send({ action: 'working-rule-pending' });
    if (!value) return;
    const root = element('div');
    root.append(workingRuleAsk(language, value as RuleOffer, fields => send({ action: 'working-rule-choice', ...fields }),
      card => root.replaceChildren(...(card ? [card] : [])), async () => { await send({ action: 'wallet' }); }).card);
    return root;
  }
  const de = language === 'de';
  const output = alert();
  return notification(de ? `${item.agentName} fragt nach Erinnerungen.` : `${item.agentName} is asking for memories.`,
    actions(button(de ? 'Prüfen' : 'Review', async () => {
      if ((await send({ action: 'mcp-open', id: item.id })).state !== 'opened') {
        setLines(output, de ? 'Die Anfrage ist abgelaufen.' : 'This request has expired.');
      }
    }, true)), output);
}

export function watchAppRequests(update: () => void) {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'session' && (changes.mcpPendingChanged || changes[ruleOfferKey])) update();
  };
  chrome.storage.onChanged.addListener(listener);
}

export function appAskAction(view: OwnerView, vault?: VaultStatus) {
  let next: Pending | undefined;
  const control = button(view.language === 'de' ? 'Anfragen' : 'Requests', async () => {
    if (!next) return;
    const response = await ownerCall({ action: 'approvals', id: next.id });
    const item = (response.value as Page<Approval> | undefined)?.items[0];
    if (item?.mcp && control.isConnected) appApproval(view, item, vault);
    else await refresh();
  });
  control.classList.add('mcp-ask');
  control.hidden = true;
  control.setAttribute('aria-haspopup', 'dialog');
  async function refresh() {
    [next] = await pending();
    control.hidden = !next;
  }
  return { control, refresh };
}

type PairedApp = { id: string; name: string; mcp: boolean; mcpRuleHook?: boolean; mcpFileSync?: boolean };

// Skills 2: the bleib-rules skill follows the same automatic-file-updates choice as the rules file, so each connected
// coding app shows where its skill lives and opens the app's sheet to change it. Cursor has no skill folder.
const skillFolders: Partial<Record<McpClient, string>> = {
  'claude-code': '~/.claude/skills/bleib-rules', gemini: '~/.gemini/skills/bleib-rules',
};

function skillRows(view: OwnerView, paired: PairedApp[]) {
  const de = view.language === 'de';
  const rows = listRows();
  for (const [client, folder] of Object.entries(skillFolders) as [McpClient, string][]) {
    const name = mcpClients[client];
    const app = paired.find(item => item.mcp && item.name === name);
    if (!app) continue;
    const value = app.mcpFileSync ? (de ? 'Wird aktuell gehalten' : 'Kept up to date') : (de ? 'Aus' : 'Off');
    const row = navigationRow(textPair(name, folder), providerIcon(name), () => connectApp(view, client, name, app), value);
    row.setAttribute('aria-haspopup', 'dialog');
    row.dataset.skillApp = client;
    const item = element('li');
    item.append(row);
    rows.append(item);
  }
  if (!rows.childElementCount) return [];
  const group = rowList('Skills', rows);
  group.append(groupFooter(de ? 'Die App liest deine Alltagsregeln auch als Skill. Er folgt der Wahl für die lokale Datei.'
    : 'The app also reads your everyday rules as a skill. It follows your choice for the local file.'));
  return [group];
}

export async function connectApps(view: OwnerView, paired: PairedApp[]) {
  const de = view.language === 'de';
  const rows = listRows();
  const group = rowList(de ? 'App verbinden' : 'Connect an app', rows);
  group.dataset.connectApps = '';
  const states = new Map<string, HTMLElement>();
  // Each app is a navigation row (rule 9): its state, then the chevron that opens its sheet.
  const notConnected = de ? 'Nicht verbunden' : 'Not connected';
  for (const [client, name] of Object.entries(mcpClients) as [McpClient, string][]) {
    const open = () => connectApp(view, client, name, paired.find(app => app.mcp && app.name === name));
    const row = navigationRow(textPair(name), providerIcon(name), open, notConnected);
    row.setAttribute('aria-haspopup', 'dialog');
    states.set(name, row.querySelector<HTMLElement>('.row-accessory .secondary')!);
    const item = element('li');
    item.append(row);
    rows.append(item);
  }

  function show(values: Record<string, string>) {
    for (const [name, status] of states) {
      const app = paired.find(item => item.mcp && item.name === name);
      status.textContent = app && values[name] === app.id ? view.copy.connected :
        app ? (de ? 'Warte auf die App' : 'Waiting for the App') : notConnected;
    }
  }

  const result = await send({ action: 'mcp-connections' });
  show((result.value ?? {}) as Record<string, string>);
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (!group.isConnected) { chrome.storage.onChanged.removeListener(listener); return; }
    if (area === 'session' && changes[appConnectionsKey]) {
      show((changes[appConnectionsKey].newValue ?? {}) as Record<string, string>);
    }
  };
  if (paired.some(item => item.mcp)) {
    chrome.storage.onChanged.addListener(listener);
    const mounted = new MutationObserver(() => {
      if (group.isConnected) return;
      mounted.disconnect();
      chrome.storage.onChanged.removeListener(listener);
    });
    mounted.observe(view.stage, { childList: true, subtree: true });
    window.addEventListener('pagehide', () => {
      mounted.disconnect();
      chrome.storage.onChanged.removeListener(listener);
    }, { once: true });
  }
  return [group, ...skillRows(view, paired)];
}

function appRuleSettings(view: OwnerView, app: PairedApp, command: string) {
  const de = view.language === 'de';
  const learnLabel = de ? 'Wiederholte Arbeitsregeln erkennen' : 'Notice repeated working rules';
  const syncLabel = de ? 'Alltagsregeln in der lokalen Datei und im Skill aktuell halten' : 'Keep everyday rules current in the local file and skill';
  dialog(view, app.name, modal => {
    let changed = false;
    const learn = input('', 'checkbox');
    const sync = input('', 'checkbox');
    learn.checked = app.mcpRuleHook ?? false;
    sync.checked = Boolean(app.mcpFileSync);
    const output = alert();
    const hook = element('div', '', 'stack');
    hook.append(element('p', de ? 'Führe den Befehl aus, damit bleib wiederholte Regeln erkennt.' :
      'Run this command so bleib can notice repeated rules.', 'secondary'),
    copyPill(command + ' --learn-rules', commandLabels(de)));
    hook.hidden = !learn.checked;
    const settings = formGroup('', [
      [textPair(learnLabel, de ? 'bleib speichert nur Regeln, die du bestätigst.' : 'bleib saves only the rules you approve.'), switchField(learnLabel, learn, false)],
      [textPair(syncLabel, de ? 'Die App kann diese Kopie auch lesen, wenn dein bleib gesperrt ist.' :
        'The app can read this copy while your bleib is locked.'), switchField(syncLabel, sync, false)],
    ]);
    for (const control of [learn, sync]) control.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      learn.disabled = sync.disabled = true;
      try {
        const result = await send({ action: 'mcp-rule-settings', id: app.id, learn: learn.checked, sync: sync.checked });
        if (view.report(result, output)) changed = true;
        else control.checked = !control.checked;
        hook.hidden = !learn.checked;
      } finally { learn.disabled = sync.disabled = false; }
    });
    modal.addEventListener('cancel', event => { if (learn.disabled || sync.disabled) event.preventDefault(); });
    modal.addEventListener('close', () => { if (changed) void view.reload(); }, { once: true });
    return [settings, hook, output];
  }, view.copy.close);
}

function commandLabels(de: boolean) {
  return { copy: de ? 'Kopieren' : 'Copy', copied: de ? 'Kopiert' : 'Copied',
    failed: de ? 'Befehl konnte nicht kopiert werden.' : 'Couldn’t copy the command.' };
}

function connectApp(view: OwnerView, client: McpClient, name: string, paired?: PairedApp) {
  const de = view.language === 'de';
  const command = appConnectCommand(client, appConnectBrowser(FIREFOX, navigator), chrome.runtime.id);
  if (!command) return;
  if (paired && codingClient.safeParse(client).success) return appRuleSettings(view, paired, command);

  dialog(view, name, modal => {
    const code = input('', 'password', 80);
    code.autocomplete = 'off';
    code.autofocus = true;
    const output = alert();
    const form = element('div', '', 'stack');
    const confirm = button(de ? `${name} verbinden` : `Connect ${name}`, () => pair(code.value), true);
    let pairing = false;
    async function pair(value: string) {
      if (pairing) return;
      const parsed = connectionCode.safeParse(value.trim());
      if (!parsed.success || parsed.data[1] !== client) {
        view.report({ state: 'mcp_invalid_code' }, output);
        return;
      }
      pairing = confirm.disabled = code.readOnly = true;
      try {
        if (!await chrome.permissions.request({ permissions: ['nativeMessaging'] })) {
          view.report({ state: 'mcp_permission' }, output);
          return;
        }
        if (!modal.open) return;
        const result = await send({ action: 'mcp-connect', code: parsed.data.join(':'), learn: false, sync: true });
        if (!view.report(result, output)) return;
        code.value = '';
        const restart = (result.value as { restart?: boolean } | undefined)?.restart;
        modal.close();
        if (restart) await view.reloadWithBanner(de ? 'Starte den Browser neu, falls die App noch keine Verbindung findet.' :
          'Restart your browser if the app can’t connect yet.');
        else await view.reload();
      } catch {
        view.report({ state: 'mcp_permission' }, output);
      } finally { pairing = confirm.disabled = code.readOnly = false; }
    }
    modal.addEventListener('paste', event => {
      if (!event.isTrusted || event.defaultPrevented || !modal.open) return;
      const pasted = event.clipboardData?.getData('text')?.trim();
      const parsed = connectionCode.safeParse(pasted);
      if (!parsed.success || parsed.data[1] !== client) return;
      event.preventDefault();
      code.value = pasted!;
      void pair(code.value);
    });
    form.append(field(de ? 'Verbindungscode' : 'Connection code', code), output);
    return {
      subtitle: de ? 'Führe den Befehl im Terminal aus und füge den Code ein, um die App zu verbinden.' :
        'Run the command in your terminal, then paste the code to connect the app.',
      body: [copyPill(command, commandLabels(de)), form], primary: confirm,
    };
  });
}

export function appApproval(view: OwnerView, item: Approval, vault?: VaultStatus, inline?: HTMLElement) {
  const { copy } = view;
  const de = view.language === 'de';
  const title = copy.share(item.agentName);
  const sensitive = item.sensitiveKinds.length > 0;
  const contents = (modal?: HTMLDialogElement) => {
    const working = item.workingRules;
    const proof = sensitive ? ownerVerification(view, vault, undefined, modal && dialogSignal(modal)) : undefined;
    const output = alert();
    const purpose = working?.mode === 'session' ? (de ? 'Deine Arbeitsregeln für diese App' : 'Your working rules for this app')
      : working?.mode === 'sync' ? (de ? 'Arbeitsregeln in einer Datei speichern' : 'Sync working rules to a local file')
        : working?.mode === 'remove' ? (de ? 'Arbeitsregeln aus der Datei entfernen' : 'Remove working rules from the local file') : item.ask.purpose;
    const task = element('p', purpose, 'share-exact');
    task.dir = 'auto';
    const question = item.ask.question && item.ask.question !== item.ask.purpose
      ? element('p', item.ask.question, 'share-exact secondary') : undefined;
    question?.setAttribute('dir', 'auto');
    const pills = item.content.split('\n').map((line, index) => {
      const kind = item.releasedKinds[index];
      const needsApproval = kind !== undefined && item.sensitiveKinds.includes(kind);
      const pill = symbolPill(line, needsApproval ? 'lock' : kind && kindSymbol(kind));
      if (needsApproval && kind === 'health') {
        pill.classList.add('approval-kind');
        pill.dataset.privacy = 'health';
      }
      pill.lastElementChild?.classList.add('share-exact');
      pill.lastElementChild?.setAttribute('dir', 'auto');
      return pill;
    });
    let busy = false;
    async function decide(answer: 'once' | 'no') {
      if (busy) return;
      busy = true;
      allow.disabled = deny.disabled = true;
      try {
        const command = { action: 'approve', id: item.id, choice: answer } as const;
        const response = answer !== 'no' && proof ? await proof.run({ action: 'owner', command }) : await ownerCall(command);
        if (view.report(response, output)) {
          modal?.close();
          await view.reload();
        }
      } finally {
        busy = deny.disabled = false;
        allow.disabled = proof ? !proof.ready() : false;
      }
    }
    const allow = button(copy.allow, () => decide('once'), true);
    proof?.watch(allow);
    const deny = button(copy.notNow, () => decide('no'));
    if (modal) deny.classList.add('plain');
    deny.autofocus = Boolean(modal);
    modal?.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    return {
      body: [task, ...(working?.project ? [element('p', working.project, 'secondary')] : []),
        ...(question ? [question] : []), ...(working?.mode === 'remove' ? [] : [bleibCard(copy.shareDetails, cardPills(...pills))]),
        ...(sensitive ? [element('p', copy.sharingPrivacy, 'secondary')] : []),
        ...(proof?.controls ?? []),
        ...(working && working.mode !== 'session' ? [] : [element('p', copy.providerMayKeep, 'secondary')]), output],
      cancel: deny, primary: allow,
    };
  };
  if (inline) {
    const decision = contents();
    if (sensitive) inline.dataset.privacy = item.sensitiveKinds.includes('health') ? 'health' : 'private';
    const footer = actions(decision.cancel, decision.primary);
    footer.classList.add('sheet-actions');
    inline.append(element('h2', title), ...decision.body, footer);
    return;
  }
  const shell = dialog(view, title, contents);
  shell.classList.add('mcp-approval');
  if (sensitive) {
    shell.dataset.privacy = item.sensitiveKinds.includes('health') ? 'health' : 'private';
    shell.querySelector('.sheet-header')?.prepend(ownerIcon('lock'));
  }
  shell.addEventListener('close', () => {
    if (location.hash === '#approvals/' + item.id) history.replaceState(null, '', '#approvals');
  }, { once: true });
}
