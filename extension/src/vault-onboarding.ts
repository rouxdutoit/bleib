import { actions, button, element, submitButton } from './ui/elements';
import { menuButton } from './ui/menu';
import { doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { newPassphrase, readKit } from './owner-proof-view';
import { registerAndUse } from './passkey';
import { ownerMessage } from './owner-transport';
import { fileBase64 } from './vault-files';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { mark } from './ui/icons';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

// Set when a new bleib is created, so the first unlocked view goes straight to bringing memories in.
export const firstImportKey = 'bleib-first-import';

export type VaultStatus = { phase: 'new' | 'ready' | 'storage_lost'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  kitSaved?: boolean; backupAt?: number; passphrase?: boolean; viaRecovery?: boolean; passkey?: import('./vault-crypto').RegisteredPasskey };

// One Setup Assistant page: the mark and title, a body that scrolls on short screens,
// and the footer with the trailing primary in the same place on every step (blueprint 07).
export function setupStep(panel: HTMLElement, title: string, body: HTMLElement[], footer: HTMLElement, form?: HTMLFormElement) {
  const content = element('div', '', 'setup-body');
  content.append(...body);
  const header = setupHeading(title);
  panel.setAttribute('aria-labelledby', header.querySelector('h1')!.id);
  if (form) form.replaceChildren(content, footer);
  panel.replaceChildren(header, form ?? content, ...(form ? [] : [footer]));
}

function phraseForm(title: string, run: (passphrase: string) => Promise<void>, canSubmit?: () => boolean) {
  const passphrase = newPassphrase();
  const form = element('form', '', 'setup-form');
  const submit = submitButton(title);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled || canSubmit?.() === false) return;
    submit.disabled = true;
    try { await run(passphrase.value); }
    finally { passphrase.value = ''; submit.disabled = Boolean(canSubmit); }
  });
  return { form, submit, passphrase };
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
  const { form, submit, passphrase } = phraseForm(copy.restore, restore, filesChosen);
  function refresh() { submit.disabled = !filesChosen() || passphrase.value.length < passphrase.minLength; }
  passphrase.addEventListener('input', refresh);
  refresh();
  form.classList.add('restore-form');
  // Restore sets this browser's passphrase, so it is the one step besides creation that asks for one.
  const files = element('div', '', 'restore-files');
  files.append(archive.root, kit.root);
  return { form, body: [files, field(view.copy.passphrase, passphrase), output], footer: setupActions(submit, back) };
}

let headingCount = 0;
function setupHeading(title: string) {
  const header = element('div', '', 'setup-title');
  const heading = element('h1', title);
  heading.id = `setup-title-${++headingCount}`;
  heading.tabIndex = -1;
  header.append(mark(), heading);
  return header;
}

export function setupPanel() {
  return element('section', '', 'card setup-flow');
}

export function setupActions(primary: HTMLElement, secondary?: HTMLElement) {
  const row = actions(...(secondary ? [secondary, primary] : [primary]));
  row.classList.add('setup-actions');
  return row;
}

export function welcome(view: OwnerView, lost: boolean, passkeyOffered: boolean) {
  const copy = vaultCopy(view.language);
  const panel = setupPanel();
  if (lost) {
    const restore = restoreForm(view);
    setupStep(panel, view.copy.your, [element('p', copy.lost), ...restore.body], restore.footer, restore.form);
    return panel;
  }
  const output = alert();
  const back = button(copy.back, () => open());
  back.classList.add('plain');
  const restore = () => {
    const form = restoreForm(view, back);
    setupStep(panel, copy.restore, [element('p', copy.restoreHelp), ...form.body], form.footer, form.form);
  };
  const alternatives = menuButton(copy.otherOptions, [
    ...(passkeyOffered ? [{ label: copy.usePassphrase, symbol: 'key' as const, run: () => choosePhrase() }] : []),
    { label: copy.restore, symbol: 'settings_backup_restore', run: restore },
  ]);
  function choosePhrase(failed = false) {
    const { form, submit, passphrase } = phraseForm(copy.create, async value => {
      await requestVaultPersistence();
      const reply = await ownerMessage({ action: 'vault-create', passphrase: value });
      if (!view.report(reply, output)) return;
      sessionStorage.setItem(firstImportKey, '1');
      await view.reload();
    });
    output.textContent = failed ? copy.passkeySetupFailed : '';
    setupStep(panel, copy.proofTitle, [element('p', copy.firstProof), output, field(view.copy.passphrase, passphrase)],
      setupActions(submit, passkeyOffered ? back : alternatives.root), form);
  }
  const passkey = doneAction(view, copy.continuePasskey, copy.passkeyReady, async () => {
    alternatives.trigger.disabled = true;
    try {
      const result = await registerAndUse({ action: 'vault-passkey-create' }, async message => {
        await requestVaultPersistence();
        return ownerMessage(message);
      });
      if (result.state === 'owner_ok') {
        sessionStorage.setItem(firstImportKey, '1');
        return result;
      }
      // A lost reply can follow a committed setup. Resume it before offering the passphrase.
      const status = await ownerMessage({ action: 'vault-status' });
      if ((status.value as VaultStatus | undefined)?.phase === 'ready') await view.reload();
      else if (result.state !== 'cancelled') choosePhrase(true);
      return { state: 'cancelled' };
    } finally { alternatives.trigger.disabled = false; }
  }, output, view.reload);
  const open = () => {
    output.textContent = '';
    if (passkeyOffered) setupStep(panel, copy.setupPasskey, [element('p', copy.passkeyHelp), output], setupActions(passkey, alternatives.root));
    else choosePhrase();
  };
  open();
  return panel;
}

export function backupReminder(view: OwnerView, at: number | undefined) {
  const copy = vaultCopy(view.language);
  if (!at) return copy.noBackup;
  const days = Math.max(0, Math.floor((Date.now() - at) / 86_400_000));
  return copy.backupAgo(days) + (days >= 7 ? '. ' + copy.backupDue : '');
}
