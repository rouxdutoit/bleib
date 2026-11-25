import { actions, button, element } from './elements';
import { alert, doneAction, field, type OwnerView } from './owner-controls';
import { newPassphrase, ownerVerification, readKit } from './owner-proof-view';
import { registerAndUse } from './passkey';
import { ownerMessage } from './owner-transport';
import { downloadFile, fileBase64, saveKit } from './vault-files';
import { vaultCopy } from './vault-copy';
import { filePicker } from './vault-file-picker';
import { mark } from './card-icons';
import { iconTile, ownerIcon, textPair } from './owner-layout';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export type VaultStatus = { phase: 'new' | 'recovery' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  backupAt?: number; passphrase?: boolean; viaRecovery?: boolean; passkey?: import('./vault-crypto').RegisteredPasskey };

function withPhrase(title: string, body: (passphrase: HTMLInputElement) => HTMLElement[], run: (passphrase: string) => Promise<void>,
  canSubmit?: () => boolean) {
  const passwordInput = newPassphrase();
  const form = element('form', '', 'stack');
  const submit = element('button', title, 'primary full-width');
  submit.type = 'submit';
  form.append(...body(passwordInput), actions(submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled || canSubmit?.() === false) return;
    submit.disabled = true;
    try { await run(passwordInput.value); }
    finally { passwordInput.value = ''; submit.disabled = false; }
  });
  return form;
}

export function restoreCard(view: OwnerView, open = false) {
  const copy = vaultCopy(view.language);
  const output = alert();
  output.classList.add('file-notice');
  const clearError = () => { output.textContent = ''; };
  const archive = filePicker(copy.chooseBackup, '.age', clearError);
  const kit = filePicker(copy.chooseKit, '.txt', clearError);
  const panel = element('details', '', 'restore-link');
  panel.open = open;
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
  const form = withPhrase(copy.restore, proof => [archive.root, kit.root, output, field(view.copy.passphrase, proof)], restore, () => {
    const missing = [archive, kit].find(picker => !picker.file);
    missing?.choose.focus();
    return !missing;
  });
  panel.append(element('summary', copy.restore), element('p', copy.restoreHelp), form);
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

function setupHeading(title: string, large = false) {
  const header = element('div', '', 'setup-title');
  if (large) header.classList.add('setup-title-large');
  const heading = element('h1', title);
  heading.tabIndex = -1;
  header.append(mark(), heading);
  return header;
}

function setupPanel(title: string, ...items: HTMLElement[]) {
  const panel = element('section', '', 'card setup-flow');
  panel.append(setupHeading(title, true), ...items);
  return panel;
}

export function welcome(view: OwnerView, lost: boolean, passkeyOffered: boolean, onCreate: (kit: string) => void) {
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
  const links = element('div', '', 'setup-secondary');
  links.append(sample(view), restoreCard(view));
  const back = button(copy.back, () => open());
  back.classList.add('plain');
  const form = withPhrase(copy.create, proof => [field(view.copy.passphrase, proof)], async passphrase => {
    await requestVaultPersistence();
    const reply = await ownerMessage({ action: 'vault-create', passphrase });
    if (view.report(reply, output)) onCreate((reply.value as { kit: string }).kit);
  });
  const choosePhrase = (failed = false) => {
    switchTo(setupHeading(copy.proofTitle), output, element('p', copy.firstProof, 'secondary'), form, back);
    output.textContent = failed ? copy.passkeySetupFailed : '';
  };
  const phrase = button(copy.usePassphrase, () => choosePhrase());
  phrase.classList.add('plain');
  const passkey = doneAction(view, copy.continuePasskey, copy.passkeyReady, async () => {
    phrase.disabled = true;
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
      else choosePhrase(true);
      return { state: 'cancelled' };
    } finally { phrase.disabled = false; }
  }, output, result => { onCreate((result.value as { kit: string }).kit); });
  passkey.classList.add('full-width');
  const continueSetup = () => choosePhrase();
  const next = button(copy.continue, continueSetup, true);
  // Firefox automation cannot send native input to an extension document.
  if (FIREFOX && FIXTURE_ORIGIN) next.addEventListener('bleib-fixture-continue', continueSetup);
  next.classList.add('full-width');
  const open = () => {
    output.textContent = '';
    if (passkeyOffered) {
      switchTo(setupHeading(copy.setupPasskey), element('p', copy.passkeyHelp),
        element('p', copy.passkeyRecovery, 'secondary'), passkey, phrase, output, links);
    } else switchTo(setupHeading(copy.welcome, true), list, next, links);
  };
  open();
  return panel;
}

export function establishRecovery(view: OwnerView, vault: VaultStatus, kit?: string) {
  const copy = vaultCopy(view.language);
  const output = alert();
  const panel = setupPanel(copy.firstBackup);
  let savedBackup: { ticket: string; downloadId: number } | undefined;
  let kitDownloadId: number | undefined;
  const advance = (title: string, text: string, control: HTMLElement) => {
    control.classList.add('full-width');
    panel.replaceChildren(setupHeading(title), element('p', text), control, output);
    panel.querySelector<HTMLElement>('h1')?.focus();
  };
  const start = button(copy.start, () => view.reload(), true);
  const retry = button(copy.retryBackup, () => view.reload(), true);
  const acknowledge = button(copy.finish, async () => {
    if (!savedBackup || kitDownloadId === undefined) return;
    const response = await ownerMessage({ action: 'vault-backup-confirm', ...savedBackup, kitDownloadId });
    if (response.state === 'invalid') {
      await Promise.all([savedBackup.downloadId, kitDownloadId].map(id => chrome.downloads.erase({ id }).catch(() => {})));
      advance(copy.firstBackup, copy.backupExpired, retry);
    } else if (view.report(response, output)) {
      advance(copy.ready, copy.readyHelp, start);
    }
  }, true);
  const confirm = () => advance(copy.confirmBackup, copy.backupFirst, acknowledge);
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
  recovery.append(save);
  const backup = doneAction(view, copy.saveBackup, copy.archiveSaved, async () => {
    const result = await downloadFile('backup', view.language, undefined, false);
    if (result.state === 'owner_ok') savedBackup = result.value as NonNullable<typeof savedBackup>;
    return result;
  }, output, () => advance(copy.recoveryTitle, copy.backupHelp, recovery));
  backup.classList.add('full-width');
  const storage = element('div', '', 'owner-cell');
  storage.append(iconTile('lock'), textPair(copy.storageTitle, copy.storage[vault.storagePersistence]));
  panel.append(element('p', copy.backupHelp), storage, backup, output);
  return panel;
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return element('p', copy.noBackup, 'secondary');
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return element('p', copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : ''), 'secondary');
}
