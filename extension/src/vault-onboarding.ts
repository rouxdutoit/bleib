import { sentenceCase } from './copy-case';
import { button, element, quietButton, submitButton, setLines } from './ui/elements';
import { setupActions, setupPanel, setupStep } from './ui/setup';
import { menuButton } from './ui/menu';
import { doneAction, type OwnerView } from './owner-controls';
import { alert, field, input, revealToggle } from './ui/forms';
import { copyForAWhile, suggestPassphrase } from './passphrase-suggest';
import { strongPassphrase } from './passphrase-strength';
import { isBackup, isKit, newPassphrase, readKit } from './owner-proof-view';
import { registerAndUse } from './passkey';
import { ownerMessage } from './owner-transport';
import { fileBase64 } from './vault-files';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { requestVaultPersistence, type vaultPersistence } from './vault-db';

export { setupActions, setupPanel, setupStep };

// Set when a new bleib is created, so the first unlocked view goes straight to bringing memories in.
export const firstImportKey = 'bleib-first-import';

export type VaultStatus = { phase: 'new' | 'ready' | 'storage_lost' | 'erasing'; unlocked: boolean;
  storagePersistence: Awaited<ReturnType<typeof vaultPersistence>>;
  kitSaved?: boolean; backupAt?: number; passphrase?: boolean; viaRecovery?: boolean; passkey?: import('./vault-crypto').RegisteredPasskey };

function phraseForm(title: string, run: (passphrase: string) => Promise<void>, canSubmit?: () => boolean) {
  const passphrase = newPassphrase();
  const form = element('form', '', 'setup-form');
  const submit = submitButton(title);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled || canSubmit?.() === false) return;
    submit.disabled = true;
    try { await run(passphrase.value); }
    finally { passphrase.value = ''; submit.disabled = canSubmit?.() === false; }
  });
  return { form, submit, passphrase };
}

function restoreForm(view: OwnerView, passkeyOffered: boolean, back: HTMLButtonElement) {
  const copy = vaultCopy(view.language);
  const output = alert();
  output.classList.add('file-notice');
  const changed = () => {
    setLines(output, archive.refused ? copy.backup_format : kit.refused ? copy.recovery_kit_format : '');
    refresh();
  };
  const archive = filePicker(copy.chooseBackup, '.age', changed, undefined, isBackup);
  const kit = filePicker(copy.chooseKit, '.txt', changed, undefined, isKit);
  let useKey = passkeyOffered;
  async function restore(passphrase: string) {
    const file = archive.file;
    const recovery = kit.file;
    if (!file || !recovery) {
      view.report({ state: 'restore_failed' }, output);
      return;
    }
    await requestVaultPersistence();
    const [backup, text] = await Promise.all([fileBase64(file).catch(() => undefined), readKit(recovery)]);
    if (!backup || !text) { view.report({ state: text ? 'backup_format' : 'recovery_kit_format' }, output); return; }
    const message = { action: 'owner-restore', backup, kit: text };
    const reply = useKey ? await registerAndUse(message) : await ownerMessage({ ...message, passphrase });
    if (reply.state === 'cancelled') { setLines(output, copy.passkeyCancelled); return; }
    if (view.report(reply, output)) await view.reload();
  }
  const filesChosen = () => Boolean(archive.file && kit.file);
  const { form, submit, passphrase } = phraseForm(copy.restore, async value => {
    method.disabled = archive.choose.disabled = kit.choose.disabled = back.disabled = true;
    try { await restore(value); }
    finally {
      method.disabled = archive.choose.disabled = kit.choose.disabled = false;
      back.disabled = false;
    }
  }, () => filesChosen() && (useKey || passphrase.value.length >= passphrase.minLength));
  const phrase = field(view.copy.passphrase, passphrase);
  const method = quietButton('', () => {
    useKey = !useKey;
    passphrase.value = '';
    refresh();
    if (!useKey) passphrase.focus();
  });
  function refresh() {
    phrase.hidden = useKey;
    passphrase.disabled = useKey;
    method.hidden = !passkeyOffered;
    method.textContent = useKey ? copy.usePassphrase : copy.continuePasskey;
    submit.textContent = useKey ? copy.continuePasskey : copy.restore;
    submit.disabled = !filesChosen() || (!useKey && passphrase.value.length < passphrase.minLength);
  }
  passphrase.addEventListener('input', refresh);
  refresh();
  form.classList.add('restore-form');
  const files = element('div', '', 'restore-files');
  files.append(archive.root, kit.root);
  return { form, body: [files, phrase, method, output], footer: setupActions(submit, back) };
}

export function welcome(view: OwnerView, lost: boolean, passkeyOffered: boolean, erase: () => void) {
  const copy = vaultCopy(view.language);
  const panel = setupPanel();
  if (lost) {
    const restore = restoreForm(view, passkeyOffered, button(copy.eraseButton, erase));
    setupStep(panel, view.copy.your, [element('p', copy.lost), ...restore.body], restore.footer, restore.form);
    return panel;
  }
  const output = alert();
  // A step the person chose takes focus to its first field, or to its title, as Setup Assistant does.
  const back = button(copy.back, () => { open(); panel.querySelector<HTMLElement>('h1')?.focus(); });
  back.classList.add('plain');
  const restore = () => {
    const form = restoreForm(view, passkeyOffered, back);
    setupStep(panel, sentenceCase(view.language, copy.restore), [element('p', copy.restoreHelp), ...form.body], form.footer, form.form);
    panel.querySelector<HTMLElement>('.file-picker button')?.focus();
  };
  const alternatives = menuButton(copy.otherOptions, [
    ...(passkeyOffered ? [{ label: copy.usePassphrase, run: () => choosePhrase(false, true) }] : []),
    { label: copy.restore, run: restore },
  ]);
  // Choose a passphrase: bleib suggests a strong one first, as Safari's Strong Password does, because a password manager
  // can't fill bleib's own page (founder). Use This Passphrase creates the bleib with it; Choose My Own opens
  // the two fields, each with a show/hide eye.
  function create(value: string) {
    return async () => {
      await requestVaultPersistence();
      const reply = await ownerMessage({ action: 'vault-create', passphrase: value });
      if (!view.report(reply, output)) return false;
      sessionStorage.setItem(firstImportKey, '1');
      await view.reload();
      return true;
    };
  }
  const leading = () => passkeyOffered ? back : alternatives.root;
  function choosePhrase(failed = false, chosen = false) {
    const suggestion = suggestPassphrase(view.language === 'de' ? 'de' : 'en');
    setLines(output, failed ? copy.passkeySetupFailed : '');
    // A text view, not a one-line field: six words wrap between words instead of hiding their end at 360 px.
    const shown = element('textarea', suggestion, 'suggested-passphrase');
    shown.readOnly = true;
    shown.spellcheck = false;
    shown.autocomplete = 'off';
    shown.dir = 'ltr';
    const copied = alert();
    copied.setAttribute('role', 'status');
    const copyButton = button(copy.copyPhrase, async () => {
      try {
        await copyForAWhile(suggestion);
        copyButton.textContent = copy.copiedPhrase;
        setTimeout(() => { copyButton.textContent = copy.copyPhrase; }, 1500);
        setLines(copied, '');
      } catch {
        shown.select();
        setLines(copied, copy.copyPhraseFailed);
      }
    });
    copyButton.classList.add('small');
    const row = element('div', '', 'suggested-passphrase-row');
    row.append(field(copy.suggestedPhrase, shown), copyButton);
    // Right under the field, its words on the field's leading edge, as Apple's Passwords offers its own choice under a
    // suggested password.
    const own = quietButton(copy.chooseOwn, () => ownPhrase());
    const suggested = element('div', '', 'suggested-passphrase-group');
    suggested.append(row, own);
    const form = element('form', '', 'setup-form');
    const submit = submitButton(copy.useSuggested);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!event.isTrusted || submit.disabled) return;
      submit.disabled = true;
      try { await create(suggestion)(); } finally { submit.disabled = false; }
    });
    // Password managers offer to save what a sign-up form submits: an account name and a new password. bleib's form
    // carries both, unseen, so Use This Passphrase can bring up that offer where the manager works on this page.
    const account = input('bleib', 'text');
    account.autocomplete = 'username';
    const secret = input(suggestion, 'password');
    secret.autocomplete = 'new-password';
    const saved = element('div', '', 'visually-hidden');
    saved.setAttribute('aria-hidden', 'true');
    for (const hidden of [account, secret]) { hidden.tabIndex = -1; hidden.readOnly = true; saved.append(hidden); }
    setupStep(panel, copy.proofTitle, [output, suggested, element('p', copy.saveInManager, 'secondary'), copied, saved],
      setupActions(submit, leading()), form);
    if (chosen || failed) submit.focus();
  }
  function ownPhrase() {
    const { form, submit, passphrase } = phraseForm(copy.create, async value => { await create(value)(); });
    setLines(output, '');
    // The rule, once, under the field it is about (LOOPFIX 8): a strength bar, not a length; Create stays dimmed until the
    // passphrase meets it, as macOS dims Continue, and Suggest One goes back to bleib's own suggestion.
    const rule = element('p', copy.strengthRule, 'secondary passphrase-rule');
    rule.id = 'passphrase-rule';
    passphrase.setAttribute('aria-describedby', rule.id);
    const suggest = quietButton(copy.suggestOne, () => choosePhrase(false, true));
    const hint = element('div', '', 'passphrase-hint');
    hint.append(rule, suggest);
    // Typed twice, as Users & Groups asks for New and Verify: before the first import there is no kit, so a typo here
    // would lock the person out. Create waits until both agree; a mismatch shows inline.
    const confirmation = newPassphrase();
    const mismatch = alert();
    const de = view.language === 'de';
    const check = (left = false) => {
      const typed = confirmation.value;
      const wrong = Boolean(typed) && typed !== passphrase.value && (left || typed.length >= passphrase.value.length);
      setLines(mismatch, wrong ? de ? 'Die Passphrasen stimmen nicht überein.' : 'The passphrases don’t match.' : '');
      if (wrong) confirmation.setAttribute('aria-invalid', 'true');
      else confirmation.removeAttribute('aria-invalid');
      const strong = strongPassphrase(passphrase.value);
      rule.dataset.state = !passphrase.value ? '' : strong ? 'strong' : 'weak';
      submit.disabled = !passphrase.checkValidity() || !strong || confirmation.value !== passphrase.value;
    };
    form.addEventListener('input', () => check());
    confirmation.addEventListener('blur', () => check(true));
    form.addEventListener('submit', () => { confirmation.value = ''; });
    const eyes = { show: copy.showPhrase, hide: copy.hidePhrase };
    const first = field(view.copy.passphrase, passphrase);
    first.append(revealToggle(passphrase, eyes));
    const second = field(de ? 'Bestätigen' : 'Confirm', confirmation);
    second.append(revealToggle(confirmation, eyes));
    first.classList.add('reveal-field');
    second.classList.add('reveal-field');
    setupStep(panel, copy.proofTitle, [output, first, hint, second, mismatch], setupActions(submit, leading()), form);
    check();
    passphrase.focus();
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
      else {
        // A cancelled or timed-out passkey sheet leaves Try Again and the passphrase, never a stuck step (founder).
        setLines(output, copy.passkeyCancelled);
        const label = passkey.querySelector('.action-label');
        if (label) label.textContent = copy.tryAgain;
      }
      return { state: 'cancelled' };
    } finally { alternatives.trigger.disabled = false; }
  }, output, view.reload);
  const open = () => {
    output.textContent = '';
    if (passkeyOffered) setupStep(panel, copy.setupPasskey, [element('p', copy.passkeyHelp), output], setupActions(passkey, alternatives.root), undefined, true);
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
