import { button, element, setLines } from './ui/elements';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { formGroup, successMoment, textPair } from './ui/layout';
import { requestDialogClose } from './ui/dialog';
import { words } from './memory-library-copy';
import { dialogSignal, newPassphrase, ownerVerification } from './owner-proof-view';
import { canRegisterPasskey, canUsePasskey, registerAndUse } from './passkey';
import { vaultCopy } from './vault-copy';
import type { VaultStatus } from './vault-onboarding';
import { menuButton } from './ui/menu';

type Change = 'vault-passkey-enroll' | 'vault-passkey-migrate' | 'vault-set-passphrase' | 'vault-remove-passkey' | 'vault-remove-passphrase';

function changeMethod(view: OwnerView, vault: VaultStatus, action: Change, title: string, done: string) {
  return () => { dialog(view, title, shell => {
    const signal = dialogSignal(shell);
    const migration = action === 'vault-passkey-migrate';
    const enroll = migration || action === 'vault-passkey-enroll';
    const method = migration || action === 'vault-remove-passphrase' ? 'passkey' : vault.viaRecovery ? 'recovery' : undefined;
    const output = alert();
    const proof = ownerVerification(view, vault, method, signal, output);
    const passphrase = action === 'vault-set-passphrase' ? newPassphrase() : undefined;
    // A new passphrase is typed twice, as Users & Groups asks for New and Verify; a typo here would lock you out later.
    const confirmation = passphrase ? newPassphrase() : undefined;
    const mismatch = alert();
    const matches = () => !passphrase || passphrase.checkValidity() && confirmation!.value === passphrase.value;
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
    steps.append(...(enroll ? [element('p', vaultCopy(view.language).passkeyDomainHelp)] : []),
      ...(passphrase ? [field(vaultCopy(view.language).newPassphrase, passphrase),
        field(words(view.language, 'Confirm', 'Bestätigen'), confirmation!), mismatch] : []), ...proof.controls, output);
    if (passphrase) {
      // The mismatch shows under Confirm once it is fully typed or left; the primary waits until both agree.
      const check = (left = false) => {
        const typed = confirmation!.value;
        const wrong = Boolean(typed) && typed !== passphrase.value && (left || typed.length >= passphrase.value.length);
        setLines(mismatch, wrong ? words(view.language, 'The passphrases don’t match.', 'Die Passphrasen stimmen nicht überein.') : '');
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
  rows.push([textPair(view.copy.passphrase, inUse(vault.passphrase)), vault.passphrase ? element('span')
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
