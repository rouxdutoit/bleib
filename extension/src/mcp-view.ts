import { connectionCode, mcpClients } from '../../wallet/src/mcp-protocol';
import type { Approval } from '../../wallet/src/domain';
import { send } from './messages';
import { dialog, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { dialogSignal, ownerVerification } from './owner-proof-view';
import { ownerCall } from './owner-transport';
import { bleibCard, cardPills } from './ui/bleib-card';
import { actions, button, element } from './ui/elements';
import { alert, field, input, symbolPill } from './ui/forms';
import { notification } from './ui/layout';
import type { VaultStatus } from './vault-onboarding';

type Pending = { id: string; agentName: string; expires: number };

async function pending() {
  const result = await send({ action: 'mcp-pending' });
  return result.state === 'ready' ? result.value as Pending[] : [];
}

export async function appRequestCard(language: 'en' | 'de') {
  const [item] = await pending();
  if (!item) return;
  const de = language === 'de';
  const output = alert();
  return notification(de ? `${item.agentName} fragt nach Erinnerungen.` : `${item.agentName} is asking for memories.`,
    actions(button(de ? 'Ansehen' : 'Review', async () => {
      if ((await send({ action: 'mcp-open', id: item.id })).state !== 'opened') {
        output.textContent = de ? 'Die Anfrage ist abgelaufen.' : 'This request has expired.';
      }
    }, true)), output);
}

export function watchAppRequests(update: () => void) {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'session' && changes.mcpPendingChanged) update();
  };
  chrome.storage.onChanged.addListener(listener);
}

export function appAskAction(view: OwnerView, vault?: VaultStatus) {
  let next: Pending | undefined;
  const control = button(view.language === 'de' ? 'Anfrage' : 'Ask', async () => {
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

export function connectApp(view: OwnerView) {
  const de = view.language === 'de';
  const label = de ? 'App verbinden' : 'Connect an app';
  return button(label, () => {
    dialog(view, label, modal => {
      const code = input('', 'password', 80);
      code.required = true;
      code.autocomplete = 'off';
      code.autofocus = true;
      const output = alert();
      const codeField = field(de ? 'Verbindungscode' : 'Connection code', code);
      let connected = false;
      const confirm = button(view.copy.connect, async () => {
        if (connected) {
          modal.close();
          await view.reload();
          return;
        }
        const parsed = connectionCode.safeParse(code.value);
        if (!parsed.success) { view.report({ state: 'mcp_invalid_code' }, output); return; }
        confirm.disabled = true;
        code.readOnly = true;
        try {
          if (!await chrome.permissions.request({ permissions: ['nativeMessaging'] })) {
            view.report({ state: 'mcp_permission' }, output);
            return;
          }
          if (!modal.open) return;
          const result = await send({ action: 'mcp-connect', code: parsed.data.join(':') });
          code.value = '';
          if (view.report(result, output)) {
            if ((result.value as { restart?: boolean } | undefined)?.restart) {
              connected = true;
              codeField.replaceWith(notification(de ? 'App verbunden' : 'App connected',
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
      code.addEventListener('input', () => {
        const parsed = connectionCode.safeParse(code.value);
        confirm.textContent = parsed.success ? (de ? `${mcpClients[parsed.data[1]]} verbinden` : `Connect ${mcpClients[parsed.data[1]]}`) : view.copy.connect;
      });
      return {
        subtitle: de ? 'Füge den Verbindungscode aus dem Terminal ein.' : 'Paste the connection code from your terminal.',
        body: [codeField, output], primary: confirm,
      };
    });
  });
}

export function appApproval(view: OwnerView, item: Approval, vault?: VaultStatus) {
  const { copy } = view;
  const de = view.language === 'de';
  const title = copy.share(item.agentName);
  const shell = dialog(view, title, modal => {
    const sensitive = item.sensitiveKinds.length > 0;
    const proof = sensitive ? ownerVerification(view, vault, undefined, dialogSignal(modal)) : undefined;
    const choice = input('', 'checkbox');
    const output = alert();
    const task = element('p', item.ask.purpose, 'share-exact');
    task.dir = 'auto';
    const question = item.ask.question && item.ask.question !== item.ask.purpose
      ? element('p', item.ask.question, 'share-exact secondary') : undefined;
    question?.setAttribute('dir', 'auto');
    const pills = item.content.split('\n').map((line, index) => {
      const kind = item.releasedKinds[index];
      const pill = symbolPill(line, kind && kindSymbol(kind));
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
    const allow = button(copy.allow, () => decide(!sensitive && choice.checked ? 'always' : 'once'), true);
    choice.addEventListener('change', () => {
      allow.textContent = choice.checked ? (de ? 'Immer hinzufügen' : 'Always add') : copy.allow;
    });
    const deny = button(copy.notNow, () => decide('no'));
    deny.classList.add('plain');
    deny.autofocus = true;
    modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    return {
      body: [task, ...(question ? [question] : []), bleibCard(copy.shareDetails, cardPills(...pills)),
        ...(proof ? proof.controls : [field(de ? 'Diese Kategorien immer hinzufügen' : 'Always add these kinds', choice)]),
        element('p', copy.providerMayKeep, 'secondary'), output],
      cancel: deny, primary: allow,
    };
  });
  shell.classList.add('mcp-approval');
  shell.addEventListener('close', () => {
    if (location.hash === '#approvals/' + item.id) history.replaceState(null, '', '#approvals');
  }, { once: true });
}
