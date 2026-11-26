import { button, element } from './ui/elements';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { alert, field } from './ui/forms';
import { formGroup, textPair } from './ui/layout';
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
    const save = doneAction(view, title, done, async () => {
      if (!proof.valid() || passphrase && !passphrase.reportValidity()) return { state: 'cancelled' };
      if (enroll) return registerAndUse({ action }, proof.run, signal);
      if (!passphrase) return proof.run({ action });
      const pending = proof.run({ action, newPassphrase: passphrase.value });
      passphrase.value = '';
      return pending;
    }, output, () => {
      shell.addEventListener('close', () => void view.reload(), { once: true });
      for (const input of shell.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, .file-picker button')) input.disabled = true;
    });
    const body = [...(enroll ? [element('p', vaultCopy(view.language).passkeyDomainHelp)] : []),
      ...(passphrase ? [field(vaultCopy(view.language).newPassphrase, passphrase)] : []), ...proof.controls, output];
    return { body, primary: save };
  }); };
}

export function offerPasskeyMove(view: OwnerView, vault: VaultStatus) {
  const copy = vaultCopy(view.language);
  changeMethod(view, vault, 'vault-passkey-migrate', copy.movePasskey, copy.enrolled)();
}

export function unlockMethods(view: OwnerView, vault: VaultStatus) {
  const copy = vaultCopy(view.language);
  const label = vault.passkey ? vault.passphrase ? copy.bothMethods : copy.passkeyOnly : copy.passphraseOnly;
  const change = (action: Change, title: string, done: string) => button(title, changeMethod(view, vault, action, title, done));
  const rows: [HTMLElement, HTMLElement][] = [
    [textPair(view.language === 'de' ? 'Aktuell' : 'Current method'), element('span', label, 'secondary')],
  ];
  if (canRegisterPasskey) {
    const legacy = vault.passkey?.publicKey && !vault.passkey.rpId;
    rows.push([textPair('Passkey'), legacy
      ? button(copy.movePasskey, () => offerPasskeyMove(view, vault))
      : change('vault-passkey-enroll', vault.passkey ? copy.replacePasskey : copy.enroll, copy.enrolled)]);
  }
  if (!vault.passphrase) rows.push([textPair(view.copy.passphrase), change('vault-set-passphrase', copy.addPassphrase, copy.passphraseAdded)]);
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
