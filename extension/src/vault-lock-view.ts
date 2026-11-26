import { actions, button, element, submitButton } from './ui/elements';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { alert, field, password } from './ui/forms';
import { readKit } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { menuButton } from './ui/menu';
import type { VaultStatus } from './vault-onboarding';

function phraseUnlock(view: OwnerView) {
  const { copy } = view;
  const proof = password();
  proof.autofocus = true;
  const output = alert();
  output.id = 'unlock-feedback';
  proof.setAttribute('aria-describedby', output.id);
  const form = element('form', '', 'stack');
  const submit = submitButton(copy.unlock);
  form.append(field(copy.passphrase, proof), output, actions(submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled) return;
    submit.disabled = true;
    try {
      const pending = ownerCall({ action: 'unlock', passphrase: proof.value });
      proof.value = '';
      const result = await pending;
      if (view.report(result, output)) await view.reload();
      else if (proof.isConnected) proof.focus();
    } finally { submit.disabled = false; }
  });
  return form;
}

function recoveryUnlock(view: OwnerView, recovered: () => Promise<void>) {
  const copy = vaultCopy(view.language);
  return dialog(view, copy.withRecovery, shell => {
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
  }, view.copy.cancel);
}

export function vaultUnlockControls(view: OwnerView, recovered: () => Promise<void>, vault?: VaultStatus) {
  const copy = vaultCopy(view.language);
  const root = element('div', '', 'unlock-methods');
  const passkey = vault?.passkey;
  const de = view.language === 'de';
  let method: 'key' | 'phrase' = canUsePasskey && passkey ? 'key' : 'phrase';
  function render(focus = false) {
    const output = alert();
    const unlock = button(copy.withPasskey, async () => {
      if (!passkey) return;
      unlock.disabled = true;
      try {
        const result = await passkeyAction(passkey, { action: 'vault-passkey-unlock' });
        if (view.report(result, output)) await view.reload();
        else if (unlock.isConnected) unlock.focus();
      } finally { unlock.disabled = false; }
    }, true);
    unlock.autofocus = true;
    const alternatives = [
      ...(method === 'key' && vault?.passphrase ? [{ label: view.copy.passphrase, run: () => { method = 'phrase' as const; render(true); } }] : []),
      ...(method === 'phrase' && canUsePasskey && passkey ? [{ label: copy.withPasskey, run: () => { method = 'key' as const; render(true); } }] : []),
      ...(vault ? [{ label: copy.withRecovery, run: () => { const sheet = recoveryUnlock(view, recovered); sheet.classList.add('recovery-unlock-sheet'); } }] : []),
    ];
    const other = de ? 'Weitere Möglichkeiten' : 'Other ways to unlock';
    root.replaceChildren(...(method === 'key' ? [actions(unlock), output] : vault?.passphrase !== false ? [phraseUnlock(view)] : []),
      ...(alternatives.length ? [menuButton(other, alternatives, other, 'form').root] : []));
    if (focus) root.querySelector<HTMLElement>('[autofocus]')?.focus({ preventScroll: true });
  }
  render();
  return [root];
}
