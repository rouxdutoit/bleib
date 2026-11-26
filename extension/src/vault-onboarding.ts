import { actions, button, element, submitButton } from './ui/elements';
import { menuButton } from './ui/menu';
import { doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { newPassphrase, ownerVerification, readKit } from './owner-proof-view';
import { registerAndUse } from './passkey';
import { ownerMessage } from './owner-transport';
import { fileBase64, finishRecovery } from './vault-files';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { mark, drawTick } from './ui/icons';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export type VaultStatus = { phase: 'new' | 'recovery' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  backupAt?: number; passphrase?: boolean; viaRecovery?: boolean; passkey?: import('./vault-crypto').RegisteredPasskey };

function withPhrase(title: string, body: (passphrase: HTMLInputElement) => HTMLElement[], run: (passphrase: string) => Promise<void>,
  canSubmit?: () => boolean, other?: HTMLElement) {
  const passwordInput = newPassphrase();
  const form = element('form', '', 'setup-form');
  const submit = submitButton(title);
  form.append(...body(passwordInput), setupActions(submit, other));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled || canSubmit?.() === false) return;
    submit.disabled = true;
    try { await run(passwordInput.value); }
    finally { passwordInput.value = ''; submit.disabled = Boolean(canSubmit); }
  });
  return form;
}

function restoreForm(view: OwnerView, back?: HTMLElement) {
  const copy = vaultCopy(view.language);
  const output = alert();
  output.classList.add('file-notice');
  const clearError = () => { output.textContent = ''; refresh(); };
  const archive = filePicker(copy.chooseBackup, '.age', clearError);
  const kit = filePicker(copy.chooseKit, '.txt', clearError);
  async function restore(passphrase: string) {
    const file = archive.file;
    const recovery = kit.file;
    if (!file || !recovery || file.size > 32 * 1024 ** 2 || recovery.size > 8192) {
      view.report({ state: 'restore_failed' }, output);
      return;
    }
    await requestVaultPersistence();
    const [backup, text] = await Promise.all([fileBase64(file).catch(() => undefined), readKit(recovery)]);
    const reply = backup && text ? await ownerMessage({ action: 'owner-restore', backup, kit: text, passphrase }) : { state: 'restore_failed' };
    if (view.report(reply, output)) await view.reload();
  }
  const filesChosen = () => Boolean(archive.file && kit.file);
  const form = withPhrase(copy.restore, proof => [archive.root, kit.root, field(view.copy.passphrase, proof), output], restore, filesChosen, back);
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const proof = form.querySelector<HTMLInputElement>('input[type=password]')!;
  function refresh() { submit.disabled = !filesChosen() || proof.value.length < proof.minLength; }
  proof.addEventListener('input', refresh);
  refresh();
  form.classList.add('restore-form');
  return form;
}

function setupHeading(title: string) {
  const header = element('div', '', 'setup-title');
  const heading = element('h1', title);
  heading.tabIndex = -1;
  header.append(mark(), heading);
  return header;
}

export function setupPanel(title: string, ...items: HTMLElement[]) {
  const panel = element('section', '', 'card setup-flow');
  panel.append(setupHeading(title), ...items);
  return panel;
}

function setupActions(primary: HTMLElement, secondary?: HTMLElement) {
  const row = actions(...(secondary ? [secondary, primary] : [primary]));
  row.classList.add('setup-actions');
  return row;
}

export function welcome(view: OwnerView, lost: boolean, passkeyOffered: boolean, onCreate: (kit: string) => void) {
  const copy = vaultCopy(view.language);
  if (lost) return setupPanel(view.copy.your, element('p', copy.lost), restoreForm(view));
  const output = alert();
  const panel = setupPanel(copy.proofTitle);
  const display = (title: string, description: string, ...items: HTMLElement[]) => {
    panel.replaceChildren(setupHeading(title), element('p', description), ...items);
  };
  const back = button(copy.back, () => open());
  back.classList.add('plain');
  const restore = () => display(copy.restore, copy.restoreHelp, restoreForm(view, back));
  const alternatives = menuButton(copy.otherOptions, [
    ...(passkeyOffered ? [{ label: copy.usePassphrase, symbol: 'key' as const, run: () => choosePhrase() }] : []),
    { label: copy.restore, symbol: 'settings_backup_restore', run: restore },
  ]);
  function choosePhrase(failed = false) {
    const form = withPhrase(copy.create, proof => [field(view.copy.passphrase, proof)], async passphrase => {
      await requestVaultPersistence();
      const reply = await ownerMessage({ action: 'vault-create', passphrase });
      if (view.report(reply, output)) onCreate((reply.value as { kit: string }).kit);
    }, undefined, passkeyOffered ? back : alternatives.root);
    output.textContent = failed ? copy.passkeySetupFailed : '';
    display(copy.proofTitle, copy.firstProof, output, form);
  }
  const passkey = doneAction(view, copy.continuePasskey, copy.passkeyReady, async () => {
    alternatives.trigger.disabled = true;
    try {
      const persistence = requestVaultPersistence();
      const result = await registerAndUse({ action: 'vault-passkey-create' }, async message => {
        await persistence;
        return ownerMessage(message);
      });
      if (result.state === 'owner_ok') return result;
      // A lost reply can follow a committed setup. Resume it before offering the passphrase.
      const status = await ownerMessage({ action: 'vault-status' });
      if ((status.value as VaultStatus | undefined)?.phase === 'recovery') await view.reload();
      else if (result.state !== 'cancelled') choosePhrase(true);
      return { state: 'cancelled' };
    } finally { alternatives.trigger.disabled = false; }
  }, output, result => { onCreate((result.value as { kit: string }).kit); });
  const open = () => {
    output.textContent = '';
    if (passkeyOffered) display(copy.setupPasskey, copy.passkeyHelp, element('p', copy.passkeyDomainHelp), output, setupActions(passkey, alternatives.root));
    else choosePhrase();
  };
  open();
  return panel;
}

export function establishRecovery(view: OwnerView, vault: VaultStatus, kit?: string, ready = view.reload) {
  const copy = vaultCopy(view.language);
  const output = alert();
  const verification = kit ? undefined : ownerVerification(view, vault, vault.viaRecovery ? 'recovery' : undefined, undefined, output);
  const save = doneAction(view, copy.saveRecovery, copy.kitSaved, async () => {
    if (!kit && verification) {
      const result = await verification.run({ action: 'vault-recovery-kit' });
      if (result.state !== 'owner_ok') return result;
      kit = (result.value as { kit: string }).kit;
    }
    return kit ? finishRecovery(kit) : { state: 'invalid' };
  }, output, ready);
  const success = element('p', '', 'setup-success done');
  if (kit) {
    success.append(drawTick(), element('span', vault.passkey ? copy.passkeyReady : copy.created));
  }
  return setupPanel(copy.recoveryTitle, element('p', copy.kitHelp), ...(kit ? [success] : []),
    ...(verification?.controls ?? []), output, setupActions(save));
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return element('p', copy.noBackup, 'secondary');
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return element('p', copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : ''), 'secondary');
}
