import { actions, button, element } from './elements';
import { alert, doneAction, field, password, type OwnerView } from './owner-controls';
import { ownerMessage } from './owner-transport';
import { downloadFile, fileBase64, saveKit } from './vault-files';
import { vaultCopy } from './vault-copy';
import { mark, type SymbolName } from './card-icons';
import { iconTile, ownerIcon, textPair } from './owner-layout';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export type VaultStatus = { phase: 'new' | 'recovery' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  backupAt?: number; passkey?: import('./passkey').RegisteredPasskey };

function withPhrase(title: string, body: (passphrase: HTMLInputElement) => HTMLElement[], run: (passphrase: string) => Promise<void>) {
  const passwordInput = password();
  passwordInput.autocomplete = 'new-password';
  passwordInput.minLength = 12;
  const form = element('form', '', 'stack');
  const submit = element('button', title, 'primary full-width');
  submit.type = 'submit';
  form.append(...body(passwordInput), actions(submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled) return;
    submit.disabled = true;
    try { await run(passwordInput.value); }
    finally { passwordInput.value = ''; submit.disabled = false; }
  });
  return form;
}

export function restoreCard(view: OwnerView, open = false) {
  const copy = vaultCopy(view.language);
  const selector = (accept: string) => {
    const input = element('input');
    input.type = 'file';
    input.required = true;
    input.accept = accept;
    return input;
  };
  const archive = selector('.age');
  const kit = selector('.txt');
  const output = alert();
  const panel = element('details', '', 'restore-link');
  panel.open = open;
  panel.append(element('summary', copy.restore), element('p', copy.restoreHelp),
    withPhrase(copy.restore, proof => [field(copy.archiveFile, archive), field(copy.kitFile, kit), field(view.copy.passphrase, proof)], async passphrase => {
      const file = archive.files?.[0];
      const recovery = kit.files?.[0];
      if (!file || !recovery || file.size > 32 * 1024 ** 2 || recovery.size > 8192) {
        view.report({ state: 'restore_failed' }, output);
        return;
      }
      await requestVaultPersistence();
      const reply = await ownerMessage({ action: 'owner-restore', backup: await fileBase64(file), kit: await recovery.text(), passphrase });
      if (view.report(reply, output)) await view.reload();
    }), output);
  return panel;
}

function sample(view: OwnerView) {
  const copy = vaultCopy(view.language);
  const details = element('details', '', 'restore-link');
  const draft = element('p', copy.sampleDraft);
  const result = element('p');
  result.setAttribute('role', 'status');
  const add = doneAction(view, copy.sampleAdd, copy.sampleAdded, async () => ({ state: 'owner_ok' }), undefined, () => {
    result.textContent = copy.sampleDetail;
  });
  details.append(element('summary', copy.sample), draft, actions(add), result);
  return details;
}

function setupHeading(title: string, symbol?: SymbolName) {
  const header = element('div', '', 'setup-title');
  const logo = element('span', '', 'brand-mark');
  logo.append(symbol ? ownerIcon(symbol) : mark());
  const heading = element('h1', title);
  heading.tabIndex = -1;
  header.append(logo, heading);
  return header;
}

function setupPanel(title: string, ...items: HTMLElement[]) {
  const panel = element('section', '', 'card setup-flow');
  panel.append(setupHeading(title), ...items);
  return panel;
}

export function welcome(view: OwnerView, lost: boolean, onCreate: (kit: string) => void) {
  const { language } = view;
  const copy = vaultCopy(language);
  if (lost) return setupPanel(view.copy.your, element('p', copy.lost), restoreCard(view, true));
  const output = alert();
  const list = element('ul', '', 'feature-list');
  list.setAttribute('role', 'list');
  const symbols = ['lock', 'person', 'schedule'] as const;
  for (const [index, [title, detail]] of copy.features.entries()) {
    const item = element('li');
    item.append(ownerIcon(symbols[index]!), textPair(title!, detail));
    list.append(item);
  }
  const panel = setupPanel(copy.welcome);
  const switchTo = (...items: HTMLElement[]) => {
    panel.replaceChildren(...items);
    panel.querySelector<HTMLElement>('h1')?.focus();
  };
  const next = button(copy.continue, () => switchTo(setupHeading(copy.proofTitle, 'lock'),
    element('p', copy.firstProof, 'secondary'), form, output, back), true);
  next.classList.add('full-width');
  const links = element('div', '', 'setup-secondary');
  links.append(sample(view), restoreCard(view));
  const open = () => switchTo(setupHeading(copy.welcome), list, next, links);
  const back = button(copy.back, open);
  back.classList.add('plain');
  const form = withPhrase(copy.create, proof => [field(view.copy.passphrase, proof)], async passphrase => {
    await requestVaultPersistence();
    const reply = await ownerMessage({ action: 'vault-create', passphrase });
    if (view.report(reply, output)) onCreate((reply.value as { kit: string }).kit);
  });
  panel.append(list, next, links);
  return panel;
}

export function establishRecovery(view: OwnerView, persistence: VaultStatus['storagePersistence'], kit?: string) {
  const copy = vaultCopy(view.language);
  const output = alert();
  const panel = setupPanel(copy.firstBackup);
  let savedBackup: { ticket: string; downloadId: number } | undefined;
  const advance = (title: string, symbol: SymbolName, text: string, control: HTMLElement) => {
    control.classList.add('full-width');
    panel.replaceChildren(setupHeading(title, symbol), element('p', text), control, output);
    panel.querySelector<HTMLElement>('h1')?.focus();
  };
  const start = button(copy.start, () => view.reload(), true);
  const retry = button(copy.retryBackup, () => view.reload(), true);
  const acknowledge = button(copy.finish, async () => {
    if (!savedBackup) return;
    const response = await ownerMessage({ action: 'vault-backup-confirm', ...savedBackup });
    if (response.state === 'invalid') {
      await chrome.downloads.erase({ id: savedBackup.downloadId }).catch(() => {});
      advance(copy.firstBackup, 'lock', copy.backupExpired, retry);
    } else if (view.report(response, output)) {
      advance(copy.ready, 'badge', copy.readyHelp, start);
    }
  }, true);
  const confirm = () => advance(copy.confirmBackup, 'lock', copy.backupFirst, acknowledge);
  const saveRecovery = () => {
    if (!kit) return Promise.resolve({ state: 'owner_locked' });
    return saveKit(kit);
  };
  const recovery = kit ? doneAction(view, copy.saveRecovery, copy.kitSaved, saveRecovery, output, confirm)
    : withPhrase(copy.saveRecovery, proof => [field(view.copy.passphrase, proof)], async passphrase => {
      const result = await ownerMessage({ action: 'vault-recovery-kit', passphrase });
      if (!view.report(result, output)) return;
      kit = (result.value as { kit: string }).kit;
      if (view.report(await saveRecovery(), output)) confirm();
    });
  const backup = doneAction(view, copy.saveBackup, copy.archiveSaved, async () => {
    const result = await downloadFile('backup', view.language, undefined, false);
    if (result.state === 'owner_ok') savedBackup = result.value as NonNullable<typeof savedBackup>;
    return result;
  }, output, () => advance(copy.recoveryTitle, 'lock', copy.backupHelp, recovery));
  backup.classList.add('full-width');
  const storage = element('div', '', 'owner-cell');
  storage.append(iconTile('lock'), textPair(copy.storageTitle, copy.storage[persistence]));
  panel.append(element('p', copy.backupHelp), storage, backup, output);
  return panel;
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return element('p', copy.noBackup, 'secondary');
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return element('p', copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : ''), 'secondary');
}
