import { button, element, quietButton, setLines } from './ui/elements';
import { strongPassphrase } from './passphrase-strength';
import { suggestPassphrase } from './passphrase-suggest';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { formGroup, successMoment, textPair } from './ui/layout';
import { requestDialogClose, showAlert } from './ui/dialog';
import { words } from './memory-library-copy';
import { dialogSignal, newPassphrase, ownerVerification } from './owner-proof-view';
import { canRegisterPasskey, canUsePasskey, registerAndUse } from './passkey';
import { vaultCopy } from './vault-copy';
import type { VaultStatus } from './vault-onboarding';
import { menuButton } from './ui/menu';

type Change = 'vault-passkey-enroll' | 'vault-passkey-migrate' | 'vault-set-passphrase' | 'vault-change-passphrase' | 'vault-remove-passkey' |
  'vault-remove-passphrase';

function changeMethod(view: OwnerView, vault: VaultStatus, action: Change, title: string, done: string) {
  return () => { dialog(view, title, shell => {
    const signal = dialogSignal(shell);
    const migration = action === 'vault-passkey-migrate';
    const enroll = migration || action === 'vault-passkey-enroll';
    const method = migration || action === 'vault-remove-passphrase' ? 'passkey' : vault.viaRecovery ? 'recovery' : undefined;
    const output = alert();
    const proof = ownerVerification(view, vault, method, signal, output);
    const changing = action === 'vault-change-passphrase';
    const passphrase = action === 'vault-set-passphrase' || changing ? newPassphrase() : undefined;
    // A new passphrase is typed twice, as Users & Groups asks for New and Verify; a typo here would lock you out later.
    const confirmation = passphrase ? newPassphrase() : undefined;
    const mismatch = alert();
    // The same bar as Create (LOOPFIX 8), with bleib's own suggestion one tap away.
    const vcopy = vaultCopy(view.language);
    const rule = element('p', vcopy.strengthRule, 'secondary passphrase-rule');
    rule.id = 'new-passphrase-rule';
    passphrase?.setAttribute('aria-describedby', rule.id);
    const saveSuggested = element('p', '', 'secondary');
    const suggest = quietButton(vcopy.suggestOne, () => {
      if (!passphrase || !confirmation) return;
      const suggestion = suggestPassphrase(view.language === 'de' ? 'de' : 'en');
      passphrase.value = suggestion;
      confirmation.value = suggestion;
      passphrase.type = 'text';
      setLines(saveSuggested, vcopy.suggestedSave);
      passphrase.dispatchEvent(new Event('input', { bubbles: true }));
      passphrase.select();
    });
    const hint = element('div', '', 'passphrase-hint');
    hint.append(rule, suggest);
    const matches = () => !passphrase || passphrase.checkValidity() && strongPassphrase(passphrase.value) && confirmation!.value === passphrase.value;
    const save = doneAction(view, title, done, async () => {
      if (!matches() || !proof.valid()) return { state: 'cancelled' };
      if (enroll) return registerAndUse({ action }, proof.run, signal);
      if (!passphrase) return proof.run({ action });
      const pending = proof.run({ action, newPassphrase: passphrase.value });
      passphrase.value = '';
      confirmation!.value = '';
      return pending;
    }, output, () => {
      shell.addEventListener('close', () => void view.reload(), { once: true });
      for (const input of shell.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, .file-picker button')) input.disabled = true;
      // A new passkey ends on the founder's success moment and one Done (decision 4); nothing is left to cancel.
      if (!enroll) return;
      const finished = button(words(view.language, 'Done', 'Fertig'), () => shell.close(), true);
      steps.replaceChildren(successMoment(words(view.language, 'Passkey ready.', 'Passkey bereit.'),
        vaultCopy(view.language).passkeyWelcome));
      footer.replaceChildren(finished);
      finished.focus();
    });
    const steps = element('div', '', 'stack');
    const fresh = passphrase ? [field(vcopy.newPassphrase, passphrase), hint,
      field(words(view.language, 'Confirm', 'Bestätigen'), confirmation!), mismatch, saveSuggested] : [];
    // Changing it asks for the current passphrase (or passkey, or the kit that opened bleib) first, then the new one; the
    // kit stays valid because it never held the passphrase.
    steps.append(...(enroll ? [element('p', vcopy.passkeyDomainHelp)] : []),
      ...changing ? [...proof.controls, ...fresh, element('p', vcopy.kitStillWorks, 'secondary')] : [...fresh, ...proof.controls], output);
    if (passphrase) {
      // The mismatch shows under Confirm once it is fully typed or left; the primary waits until both agree.
      const check = (left = false) => {
        const typed = confirmation!.value;
        const wrong = Boolean(typed) && typed !== passphrase.value && (left || typed.length >= passphrase.value.length);
        setLines(mismatch, wrong ? words(view.language, 'The passphrases don’t match.', 'Die Passphrasen stimmen nicht überein.') : '');
        rule.dataset.state = !passphrase.value ? '' : strongPassphrase(passphrase.value) ? 'strong' : 'weak';
        if (wrong) confirmation!.setAttribute('aria-invalid', 'true');
        else confirmation!.removeAttribute('aria-invalid');
        save.disabled = !matches() || !proof.ready();
      };
      steps.addEventListener('input', () => check());
      confirmation!.addEventListener('blur', () => check(true));
      check();
    } else proof.watch(save);
    const cancel = button(view.copy.cancel, () => requestDialogClose(shell));
    cancel.classList.add('plain');
    const footer = element('div');
    footer.append(cancel, save);
    return { body: [steps], footer };
  }); };
}

export function offerPasskeyMove(view: OwnerView, vault: VaultStatus) {
  const copy = vaultCopy(view.language);
  changeMethod(view, vault, 'vault-passkey-migrate', copy.movePasskey, copy.enrolled)();
}

// "Choose a new passphrase?" after the kit opened bleib: Not Now, or the Change Passphrase sheet at once.
export function offerNewPassphrase(view: OwnerView, vault: VaultStatus) {
  const copy = vaultCopy(view.language);
  showAlert(view.stage, copy.newAfterKitTitle, shell => {
    const choose = button(copy.chooseNew, () => {
      shell.close();
      changeMethod(view, vault, 'vault-change-passphrase', copy.changeTitle, copy.passphraseChanged)();
    });
    return { message: copy.newAfterKitMessage, cancel: button(view.copy.notNow, () => shell.close()), actions: [choose] };
  });
}

export function unlockMethods(view: OwnerView, vault: VaultStatus) {
  const copy = vaultCopy(view.language);
  const change = (action: Change, title: string, done: string) => button(title, changeMethod(view, vault, action, title, done));
  // Each method is listed once; the ones that open your bleib today say "In use" (Touch ID & Password).
  const inUse = (active: unknown) => active ? (view.language === 'de' ? 'Wird verwendet' : 'In use') : undefined;
  const rows: [HTMLElement, HTMLElement][] = [];
  if (canRegisterPasskey || vault.passkey) {
    const legacy = vault.passkey?.publicKey && !vault.passkey.rpId;
    rows.push([textPair('Passkey', inUse(vault.passkey)), !canRegisterPasskey ? element('span') : legacy
      ? button(copy.movePasskey, () => offerPasskeyMove(view, vault))
      : change('vault-passkey-enroll', vault.passkey ? copy.replacePasskey : copy.enroll, copy.enrolled)]);
  }
  rows.push([textPair(view.copy.passphrase, inUse(vault.passphrase)), vault.passphrase
    ? button(copy.changePassphrase, changeMethod(view, vault, 'vault-change-passphrase', copy.changeTitle, copy.passphraseChanged))
    : change('vault-set-passphrase', copy.addPassphrase, copy.passphraseAdded)]);
  if (vault.passkey && vault.passphrase) {
    const more = view.language === 'de' ? 'Mehr' : 'More';
    const other = menuButton(more, [
      { label: copy.removePasskey, run: changeMethod(view, vault, 'vault-remove-passkey', copy.removePasskey, copy.passkeyRemoved) },
      ...(canUsePasskey && vault.passkey.publicKey ? [{ label: copy.removePassphrase,
        run: changeMethod(view, vault, 'vault-remove-passphrase', copy.removePassphrase, copy.passphraseRemoved) }] : []),
    ], more, 'form');
    rows.push([textPair(view.language === 'de' ? 'Zugriffsoptionen' : 'Unlock options'), other.root]);
  }
  return formGroup(view.language === 'de' ? 'Zugriff' : 'Unlock methods', rows);
}
