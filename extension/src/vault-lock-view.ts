import { actions, button, element, submitButton } from './ui/elements';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { alert, field, password } from './ui/forms';
import { readKit } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import type { VaultStatus } from './vault-onboarding';

function phraseUnlock(view: OwnerView) {
  const { copy } = view;
  const proof = password();
  const form = element('form', '', 'stack');
  const submit = submitButton(copy.unlock);
  form.append(field(copy.passphrase, proof), actions(submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled) return;
    submit.disabled = true;
    try {
      const pending = ownerCall({ action: 'unlock', passphrase: proof.value });
      proof.value = '';
      if (view.report(await pending)) await view.reload();
    } finally { submit.disabled = false; }
  });
  return form;
}

function recoveryUnlock(view: OwnerView, recovered: () => Promise<void>) {
  const copy = vaultCopy(view.language);
  const recovery = button(copy.withRecovery, () => {
    dialog(view, copy.withRecovery, shell => {
      const output = alert();
      output.classList.add('file-notice');
      const kit = filePicker(copy.chooseKit, '.txt', () => {
        open.disabled = !kit.file;
        output.textContent = '';
      });
      kit.choose.autofocus = true;
      const open = doneAction(view, view.copy.unlock, copy.unlocked, async () => {
        kit.choose.disabled = true;
        try {
          const text = await readKit(kit.file);
          if (!shell.open) return { state: 'cancelled' };
          const result = text ? await ownerMessage({ action: 'vault-recovery-unlock', kit: text }) : { state: 'recovery_proof_failed' };
          if (shell.open && result.state !== 'owner_ok') {
            kit.choose.disabled = false;
            kit.choose.focus();
            kit.clear();
          }
          return result;
        } finally {
          kit.choose.disabled = false;
        }
      }, output, async () => {
        if (shell.open) shell.close();
        await recovered();
      });
      open.disabled = true;
      return { body: [element('p', copy.recoveryUnlockHelp, 'recovery-explanation'), kit.root, output], primary: open };
    });
  });
  recovery.classList.add('plain');
  recovery.setAttribute('aria-haspopup', 'dialog');
  return actions(recovery);
}

export function vaultUnlockControls(view: OwnerView, recovered: () => Promise<void>, vault?: VaultStatus) {
  const copy = vaultCopy(view.language);
  const controls: HTMLElement[] = [];
  const passkey = vault?.passkey;
  if (canUsePasskey && passkey) {
    const unlock = button(copy.withPasskey, async () => {
      unlock.disabled = true;
      try {
        const result = await passkeyAction(passkey, { action: 'vault-passkey-unlock' });
        if (view.report(result)) await view.reload();
      } finally { unlock.disabled = false; }
    }, !vault?.passphrase);
    controls.push(actions(unlock));
  }
  if (vault?.passphrase !== false) controls.push(phraseUnlock(view));
  if (vault) controls.push(recoveryUnlock(view, recovered));
  return controls;
}
