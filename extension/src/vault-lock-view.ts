import { actions, button, element } from './elements';
import { alert, dialog, field, password, type OwnerView } from './owner-controls';
import { readKit, recoveryFile } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import type { VaultStatus } from './vault-onboarding';

function phraseUnlock(view: OwnerView) {
  const { copy } = view;
  const proof = password();
  const form = element('form', '', 'stack');
  const submit = element('button', copy.unlock, 'primary');
  submit.type = 'submit';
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
      const kit = recoveryFile();
      const output = alert();
      const open = button(view.copy.unlock, async () => {
        if (!kit.reportValidity()) return;
        const text = await readKit(kit);
        kit.value = '';
        if (!shell.open) return;
        const result = text ? await ownerMessage({ action: 'vault-recovery-unlock', kit: text }) : { state: 'recovery_proof_failed' };
        if (view.report(result, output)) {
          shell.close();
          await recovered();
        }
      }, true);
      return [element('p', copy.recoveryUnlockHelp, 'recovery-explanation'), field(copy.kitFile, kit), actions(open), output];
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
