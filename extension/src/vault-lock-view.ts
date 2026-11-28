import { sentenceCase } from './copy-case';
import { button, element, submitButton } from './ui/elements';
import { doneAction, type OwnerView } from './owner-controls';
import { alert, field, password } from './ui/forms';
import { readKit } from './owner-proof-view';
import { ownerCall, ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { focusQuietly } from './ui/focus';
import { menuButton } from './ui/menu';
import { setupActions, type VaultStatus } from './vault-onboarding';

function phraseUnlock(view: OwnerView, other?: HTMLElement) {
  const { copy } = view;
  const proof = password();
  proof.autofocus = true;
  const output = alert();
  output.id = 'unlock-feedback';
  proof.setAttribute('aria-describedby', output.id);
  const form = element('form', '', 'unlock-form');
  const submit = submitButton(copy.unlock);
  form.append(field(copy.passphrase, proof), output, setupActions(submit, other));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled) return;
    submit.disabled = true;
    try {
      const pending = ownerCall({ action: 'unlock', passphrase: proof.value });
      proof.value = '';
      const result = await pending;
      if (view.report(result, output)) await view.reload();
      else if (proof.isConnected) {
        // The field says it holds the mistake while the error shows, and stops once the person types again (P2-19).
        proof.setAttribute('aria-invalid', 'true');
        proof.addEventListener('input', () => proof.removeAttribute('aria-invalid'), { once: true });
        proof.focus();
      }
    } finally { submit.disabled = false; }
  });
  return form;
}

// Recovery replaces the lock panel's contents, as the Mac login window does, with Back to return.
function recoveryUnlock(view: OwnerView, back: () => void, recovered: () => Promise<void>) {
  const copy = vaultCopy(view.language);
  const output = alert();
  output.classList.add('file-notice');
  const kit = filePicker(copy.chooseKit, '.txt', () => {
    open.disabled = !kit.file;
    output.textContent = '';
  });
  const open = doneAction(view, view.copy.unlock, copy.unlocked, async () => {
    kit.choose.disabled = true;
    try {
      const text = await readKit(kit.file);
      if (!kit.root.isConnected) return { state: 'cancelled' };
      const result = text ? await ownerMessage({ action: 'vault-recovery-unlock', kit: text }) : { state: 'recovery_proof_failed' };
      if (kit.root.isConnected && result.state !== 'owner_ok') {
        kit.choose.disabled = false;
        kit.choose.focus();
        kit.clear();
      }
      return result;
    } finally {
      kit.choose.disabled = false;
    }
  }, output, recovered);
  open.disabled = true;
  const leave = button(copy.back, back);
  leave.classList.add('plain');
  const heading = element('h1', sentenceCase(view.language, copy.withRecovery));
  heading.id = `lock-recovery-${crypto.randomUUID()}`;
  const root = element('div', '', 'lock-recovery');
  root.append(heading, element('p', copy.recoveryUnlockHelp, 'recovery-explanation'), kit.root, output, setupActions(open, leave));
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    back();
  });
  return { root, heading, choose: kit.choose };
}

// The lock panel uses the Setup Assistant footer: other ways leading, the unlock action trailing, on one line.
// `atOnce` starts the passkey request as the panel opens, as AutoFill asks for Touch ID at the field: the window was
// opened by pressing Unlock, so one touch is all that is left.
export function vaultUnlockControls(view: OwnerView, panel: HTMLElement, recovered: () => Promise<void>, vault?: VaultStatus, atOnce = false) {
  const copy = vaultCopy(view.language);
  const intro = [...panel.children] as HTMLElement[];
  const passkey = vault?.passkey;
  const labelledBy = panel.getAttribute('aria-labelledby');
  let method: 'key' | 'phrase' = canUsePasskey && passkey ? 'key' : 'phrase';
  let unlockWithKey: (() => Promise<void>) | undefined;
  function render(focus = false) {
    const output = alert();
    unlockWithKey = async () => {
      if (!passkey || unlock.disabled) return;
      unlock.disabled = true;
      try {
        const result = await passkeyAction(passkey, { action: 'vault-passkey-unlock' });
        if (view.report(result, output)) await view.reload();
        else if (unlock.isConnected) unlock.focus();
      } finally { unlock.disabled = false; }
    };
    const unlock = button(copy.withPasskey, unlockWithKey, true);
    unlock.autofocus = true;
    const alternatives = [
      ...(method === 'key' && vault?.passphrase ? [{ label: view.copy.passphrase, run: () => { method = 'phrase' as const; render(true); } }] : []),
      ...(method === 'phrase' && canUsePasskey && passkey ? [{ label: copy.withPasskey, run: () => { method = 'key' as const; render(true); } }] : []),
      ...(vault ? [{ label: copy.withRecovery, run: recover }] : []),
    ];
    // Named as on Setup Assistant's footer, so the alternative reads the same in both places (founder item 3).
    const more = alternatives.length ? menuButton(copy.otherOptions, alternatives).root : undefined;
    const methods = element('div', '', 'unlock-methods');
    if (method === 'key') methods.append(output, setupActions(unlock, more));
    else if (vault?.passphrase !== false) methods.append(phraseUnlock(view, more));
    else if (more) methods.append(setupActions(more));
    panel.replaceChildren(...intro, methods);
    if (labelledBy) panel.setAttribute('aria-labelledby', labelledBy);
    if (focus) panel.querySelector<HTMLElement>('[autofocus]')?.focus({ preventScroll: true });
  }
  function recover() {
    const recovery = recoveryUnlock(view, () => {
      render();
      panel.querySelector<HTMLElement>('.menu-trigger')?.focus({ preventScroll: true });
    }, recovered);
    panel.replaceChildren(recovery.root);
    panel.setAttribute('aria-labelledby', recovery.heading.id);
    recovery.choose.focus({ preventScroll: true });
  }
  render();
  if (atOnce && method === 'key') void unlockWithKey?.();
}

// Focus bleib moves on load stays quiet: the default button answers Return without a ring (founder item 6).
export function focusLockDefault(panel: HTMLElement) {
  const target = panel.querySelector<HTMLElement>('[autofocus]');
  if (!target) return;
  if (target.matches('input')) target.focus({ preventScroll: true });
  else focusQuietly(target);
}
