import { tipActionPerformed } from './ui/tips';
import { codingClient, connectionCode, mcpClients, type McpClient } from '../../wallet/src/mcp-protocol';
import type { Approval } from '../../wallet/src/domain';
import { appConnectBrowser, appConnectCommand, appConnectionsKey } from './mcp-command';
import { copyPill } from './ui/copy-pill';
import { send } from './messages';
import { dialog, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerCall } from './owner-transport';
import { bleibCard, cardPills } from './ui/bleib-card';
import { actions, button, element } from './ui/elements';
import { alert, field, input, symbolPill } from './ui/forms';
import { groupFooter, listRows, navigationRow, notification, ownerIcon, providerIcon, rowList, textPair } from './ui/layout';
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
        output.textContent = de ? 'Die Anfrage ist abgelaufen.' : 'This request has expired.';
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
  'claude-code': '~/.claude/skills/bleib-rules', codex: '~/.agents/skills/bleib-rules', gemini: '~/.agents/skills/bleib-rules',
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
  const states = new Map<string, HTMLElement>();
  // Each app is a navigation row (rule 9): its state, then the chevron that opens its sheet.
  const notConnected = de ? 'Nicht verbunden' : 'Not Connected';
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

function connectApp(view: OwnerView, client: McpClient, name: string, paired?: PairedApp) {
  const de = view.language === 'de';
  const browser = appConnectBrowser(FIREFOX, navigator);
  const command = appConnectCommand(client, browser, chrome.runtime.id);
  if (!command) return;
  dialog(view, name, modal => {
    const code = input('', 'password', 80);
    code.required = true;
    code.autocomplete = 'off';
    const output = alert();
    const codeField = field(de ? 'Verbindungscode' : 'Connection code', code);
    const learn = input('', 'checkbox');
    const sync = input('', 'checkbox');
    learn.checked = paired?.mcpRuleHook ?? false;
    sync.checked = paired ? Boolean(paired.mcpFileSync) : true;
    const coding = codingClient.safeParse(client).success;
    const commandSlot = element('div');
    const commandLabel = {
      copy: de ? 'Kopieren' : 'Copy',
      copied: de ? 'Kopiert' : 'Copied', failed: de ? 'Befehl konnte nicht kopiert werden.' : 'Couldn’t copy the command.',
    };
    const updateCommand = () => commandSlot.replaceChildren(...(!paired || !coding || learn.checked && !paired.mcpRuleHook
      ? [copyPill(command + (learn.checked ? ' --learn-rules' : ''), commandLabel)] : []));
    updateCommand();
    learn.addEventListener('change', updateCommand);
    const settings = coding ? paired : undefined;
    let connected = false;
    const confirm = button(settings ? view.copy.save : de ? `${name} verbinden` : `Connect ${name}`, async () => {
      if (connected) {
        modal.close();
        await view.reload();
        return;
      }
      if (settings) {
        const result = await send({ action: 'mcp-rule-settings', id: settings.id, learn: learn.checked, sync: sync.checked });
        if (view.report(result, output)) { modal.close(); await view.reload(); }
        return;
      }
      const parsed = connectionCode.safeParse(code.value);
      if (!parsed.success || parsed.data[1] !== client) {
        view.report({ state: 'mcp_invalid_code' }, output);
        return;
      }
      confirm.disabled = true;
      code.readOnly = true;
      try {
        if (!await chrome.permissions.request({ permissions: ['nativeMessaging'] })) {
          view.report({ state: 'mcp_permission' }, output);
          return;
        }
        if (!modal.open) return;
        const result = await send({ action: 'mcp-connect', code: parsed.data.join(':'), learn: learn.checked, sync: sync.checked });
        code.value = '';
        if (view.report(result, output)) {
          void tipActionPerformed('app-connected');
          if ((result.value as { restart?: boolean } | undefined)?.restart) {
            connected = true;
            codeField.replaceWith(notification(de ? 'Bereit für die App' : 'Ready for the app',
              element('p', de ? 'Starte den Browser neu, falls die App noch keine Verbindung findet.' :
                'Restart your browser if the app can’t connect yet.')));
            confirm.textContent = view.copy.close;
            return;
          }
          modal.close();
          await view.reload();
        }
      } catch {
        view.report({ state: 'mcp_permission' }, output);
      } finally { confirm.disabled = code.readOnly = false; }
    }, true);
    return {
      subtitle: settings ? undefined : de ? 'Der Befehl verbindet die App mit diesem Browser und gibt dir einen Code.' :
        'The command connects this app to this browser and gives you a code.',
      body: [...(coding ? [field(de ? 'Wiederholte Arbeitsregeln erkennen' : 'Notice repeated working rules', learn, 'checkbox'),
        element('p', de ? 'bleib prüft deine Nachrichten auf diesem Gerät. Gespeichert werden nur Regeln, die du bestätigst.' :
          'bleib checks your prompts on this device and saves only the rules you approve.', 'secondary'),
        field(de ? 'Alltagsregeln in der lokalen Datei und im Skill aktuell halten' : 'Keep everyday rules current in the local file and skill', sync, 'checkbox'),
        element('p', de ? 'Die App kann diese Kopie auch lesen, wenn dein bleib gesperrt ist.' :
          'The app can read this copy while your bleib is locked.', 'secondary')] : []), commandSlot,
        ...(!settings ? [element('p', de ? 'Füge den Code aus dem Terminal hier ein.' : 'Paste the code from your terminal here.'), codeField] : []), output],
      primary: confirm,
    };
  });
}

export function appApproval(view: OwnerView, item: Approval, vault?: VaultStatus) {
  const { copy } = view;
  const de = view.language === 'de';
  const title = copy.share(item.agentName);
  const sensitive = item.sensitiveKinds.length > 0;
  const shell = dialog(view, title, modal => {
    const working = item.workingRules;
    const canAlways = !sensitive && (!working || working.mode === 'session');
    const proof = sensitive ? ownerVerification(view, vault, undefined, dialogSignal(modal)) : undefined;
    const choice = input('', 'checkbox');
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
    async function decide(answer: 'once' | 'always' | 'no') {
      if (busy) return;
      busy = true;
      allow.disabled = deny.disabled = true;
      try {
        const command = { action: 'approve', id: item.id, choice: answer } as const;
        const response = answer !== 'no' && proof ? await proof.run({ action: 'owner', command }) : await ownerCall(command);
        if (view.report(response, output)) {
          modal.close();
          await view.reload();
        }
      } finally { busy = allow.disabled = deny.disabled = false; }
    }
    const allow = button(copy.allow, () => decide(canAlways && choice.checked ? 'always' : 'once'), true);
    choice.addEventListener('change', () => {
      allow.textContent = choice.checked ? (de ? 'Immer hinzufügen' : 'Always Add') : copy.allow;
    });
    const deny = button(copy.notNow, () => decide('no'));
    deny.classList.add('plain');
    deny.autofocus = true;
    modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    return {
      body: [task, ...(working?.project ? [element('p', working.project, 'secondary')] : []),
        ...(question ? [question] : []), ...(working?.mode === 'remove' ? [] : [bleibCard(copy.shareDetails, cardPills(...pills))]),
        ...(sensitive ? [element('p', copy.sharingPrivacy, 'secondary')] : []),
        ...(proof ? proof.controls : canAlways ? [field(working ? (de ? 'Arbeitsregeln für diese App immer erlauben' :
          'Always allow working rules for this app') : (de ? 'Diese Kategorien immer hinzufügen' : 'Always add these categories'), choice)] : []),
        ...(working && working.mode !== 'session' ? [] : [element('p', copy.providerMayKeep, 'secondary')]), output],
      cancel: deny, primary: allow,
    };
  });
  shell.classList.add('mcp-approval');
  if (sensitive) {
    shell.dataset.privacy = item.sensitiveKinds.includes('health') ? 'health' : 'private';
    shell.querySelector('.sheet-header')?.prepend(ownerIcon('lock'));
  }
  shell.addEventListener('close', () => {
    if (location.hash === '#approvals/' + item.id) history.replaceState(null, '', '#approvals');
  }, { once: true });
}
