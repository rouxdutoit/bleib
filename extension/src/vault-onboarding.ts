import { actions, button, element } from './elements';
import { alert, doneAction, field, password, type OwnerView } from './owner-controls';
import { ownerMessage } from './owner-transport';
import { downloadFile, fileBase64, saveKit } from './vault-files';
import { vaultCopy } from './vault-copy';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export type VaultStatus = { phase: 'new' | 'recovery' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  backupAt?: number; passkey?: import('./passkey').RegisteredPasskey };

function withPhrase(title: string, body: (passphrase: HTMLInputElement) => HTMLElement[], run: (passphrase: string) => Promise<void>) {
  const passwordInput = password();
  passwordInput.autocomplete = 'new-password';
  passwordInput.minLength = 12;
  const form = element('form', '', 'stack');
  const submit = element('button', title, 'primary');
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

function setupPanel(title: string, ...items: HTMLElement[]) {
  const panel = element('section', '', 'card vault-setup');
  panel.append(element('h1', title), ...items);
  return panel;
}

export function welcome(view: OwnerView, lost: boolean, onCreate: (kit: string) => void) {
  const copy = vaultCopy(view.language);
  const output = alert();
  if (lost) return setupPanel(view.copy.your, element('p', copy.lost), restoreCard(view, true));
  return setupPanel(view.copy.your, element('p', copy.welcome), element('p', copy.firstProof, 'secondary'),
    withPhrase(copy.create, proof => [field(view.copy.passphrase, proof)], async passphrase => {
      await requestVaultPersistence();
      const reply = await ownerMessage({ action: 'vault-create', passphrase });
      if (view.report(reply, output)) onCreate((reply.value as { kit: string }).kit);
    }), output, sample(view), restoreCard(view));
}

export function establishRecovery(view: OwnerView, kit?: string) {
  const copy = vaultCopy(view.language);
  const output = alert();
  let savedKit = false;
  let backup: { ticket: string; downloadId: number } | undefined;
  const acknowledge = button(copy.finish, async () => {
    const response = await ownerMessage({ action: 'vault-backup-confirm', ...backup });
    if (view.report(response, output)) await view.reload();
  }, true);
  acknowledge.disabled = true;
  const saveRecovery = async () => {
    if (!kit) return { state: 'owner_locked' };
    const result = await saveKit(kit);
    if (result.state === 'owner_ok') {
      savedKit = true;
      acknowledge.disabled = !backup;
    }
    return result;
  };
  const panel = setupPanel(copy.firstBackup, element('p', copy.backupHelp), element('p', copy.backupFirst, 'secondary'));
  if (!kit) panel.append(withPhrase(copy.kit, proof => [field(view.copy.passphrase, proof)], async passphrase => {
    const result = await ownerMessage({ action: 'vault-recovery-kit', passphrase });
    if (!view.report(result, output)) return;
    kit = (result.value as { kit: string }).kit;
    view.report(await saveRecovery(), output);
  }));
  panel.append(actions(...(kit ? [doneAction(view, copy.kit, copy.kitSaved, saveRecovery, output)] : []),
    doneAction(view, copy.archive, copy.archiveSaved, async () => {
      const result = await downloadFile('backup', view.language, undefined, false);
      if (result.state === 'owner_ok') {
        backup = result.value as { ticket: string; downloadId: number };
        acknowledge.disabled = !savedKit;
      }
      return result;
    }, output)), actions(acknowledge), output);
  return panel;
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return element('p', copy.noBackup, 'secondary');
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return element('p', copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : ''), 'secondary');
}
