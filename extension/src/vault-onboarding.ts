import { actions, button, element, submitButton } from './ui/elements';
import { menuButton } from './ui/menu';
import { doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { newPassphrase, ownerVerification, readKit } from './owner-proof-view';
import { registerAndUse } from './passkey';
import { ownerMessage } from './owner-transport';
import { downloadFile, fileBase64, saveKit } from './vault-files';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { mark } from './ui/icons';
import { completionNotice, formGroup, ownerIcon, rowContent, textPair } from './ui/layout';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export type VaultStatus = { phase: 'new' | 'recovery' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  backupAt?: number; passphrase?: boolean; viaRecovery?: boolean; passkey?: import('./vault-crypto').RegisteredPasskey };

function withPhrase(title: string, body: (passphrase: HTMLInputElement) => HTMLElement[], run: (passphrase: string) => Promise<void>,
  canSubmit?: () => boolean, other?: HTMLElement) {
  const passwordInput = newPassphrase();
  const form = element('form', '', 'stack');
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

export function setupExample(view: OwnerView) {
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
    panel.querySelector<HTMLElement>('h1')?.focus();
  };
  const back = button(copy.back, () => open());
  back.classList.add('plain');
  const restore = () => display(copy.restore, copy.restoreHelp, restoreForm(view, back));
  const alternatives = menuButton(copy.otherOptions, [
    ...(passkeyOffered ? [{ label: copy.usePassphrase, run: () => choosePhrase() }] : []),
    { label: copy.restore, run: restore },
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
    if (passkeyOffered) display(copy.setupPasskey, copy.passkeyHelp, output, setupActions(passkey, alternatives.root));
    else choosePhrase();
  };
  open();
  return panel;
}

export function establishRecovery(view: OwnerView, vault: VaultStatus, kit?: string, ready = view.reload) {
  const copy = vaultCopy(view.language);
  const output = alert();
  const panel = setupPanel(copy.firstBackup);
  let savedBackup: { ticket: string; downloadId: number } | undefined;
  let kitDownloadId: number | undefined;
  const de = view.language === 'de';
  const advance = (title: string, text: string, control: HTMLElement, success?: HTMLElement) => {
    panel.replaceChildren(setupHeading(title), element('p', text), ...(success ? [success] : []), output, control);
    panel.querySelector<HTMLElement>('h1')?.focus();
  };
  const retry = button(copy.retryBackup, () => view.reload(), true);
  const acknowledge = doneAction(view, copy.finish, copy.filesConfirmed, async () => {
    if (!savedBackup || kitDownloadId === undefined) return { state: 'invalid' };
    const response = await ownerMessage({ action: 'vault-backup-confirm', ...savedBackup, kitDownloadId });
    if (response.state === 'invalid') {
      await Promise.all([savedBackup.downloadId, kitDownloadId].map(id => chrome.downloads.erase({ id }).catch(() => {})));
      advance(copy.firstBackup, copy.backupExpired, setupActions(retry));
      return { state: 'cancelled' };
    }
    return response;
  }, output, ready);
  async function confirm() {
    const name = async (id: number | undefined, fallback: string) => {
      if (id === undefined) return fallback;
      const [file] = await chrome.downloads.search({ id }).catch(() => []);
      return file?.filename.split(/[\\/]/u).at(-1) || fallback;
    };
    const [backupName, kitName] = await Promise.all([
      name(savedBackup?.downloadId, copy.archiveSaved), name(kitDownloadId, copy.kitSaved),
    ]);
    if (!panel.isConnected) return;
    const verified = () => {
      const icon = element('span');
      icon.append(ownerIcon('checklist'));
      return icon;
    };
    const files = formGroup(de ? 'Deine Dateien' : 'Your files', [
      [textPair(backupName, copy.archiveSaved), verified()],
      [textPair(kitName, copy.kitSaved), verified()],
    ]);
    const inner = element('div', '', 'setup-file-confirmation');
    inner.append(files, setupActions(acknowledge));
    advance(copy.confirmBackup, copy.backupFirst, inner);
  }
  const verification = ownerVerification(view, vault, vault.viaRecovery ? 'recovery' : undefined, undefined, output);
  const recovery = element('div', '', 'stack');
  const save = doneAction(view, copy.saveRecovery, copy.kitSaved, async () => {
    if (!kit) {
      const result = await verification.run({ action: 'vault-recovery-kit' });
      if (result.state !== 'owner_ok') return result;
      kit = (result.value as { kit: string }).kit;
    }
    if (!savedBackup) return { state: 'invalid' };
    const result = await saveKit(kit, savedBackup.ticket);
    if (result.state === 'owner_ok') kitDownloadId = (result.value as { downloadId: number }).downloadId;
    return result;
  }, output, confirm);
  if (!kit) recovery.append(...verification.controls);
  recovery.append(setupActions(save));
  const backup = doneAction(view, copy.saveBackup, copy.archiveSaved, async () => {
    const result = await downloadFile('backup', view.language, undefined, false);
    if (result.state === 'owner_ok') savedBackup = result.value as NonNullable<typeof savedBackup>;
    return result;
  }, output, () => advance(copy.recoveryTitle, copy.kitHelp, recovery, completionNotice(
    de ? 'Sicherung gespeichert' : 'Backed up',
    de ? 'Auch wenn dein Computer weg ist, bleiben deine Erinnerungen.' : 'If your computer is lost, your memories can come with you.')));
  const storage = rowContent(element('div'), ownerIcon('lock'), textPair(copy.storageTitle, copy.storage[vault.storagePersistence]));
  if (vault.passkey && kit) panel.append(completionNotice(de ? 'Passkey eingerichtet' : 'Passkey created',
    de ? 'Dein bleib öffnet sich mit Gesicht, Fingerabdruck oder PIN.' : 'Open your bleib with your face, fingerprint or PIN.'));
  panel.append(element('p', copy.backupHelp), storage, output, setupActions(backup));
  return panel;
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return element('p', copy.noBackup, 'secondary');
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return element('p', copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : ''), 'secondary');
}
