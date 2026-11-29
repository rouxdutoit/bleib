import { element, quietButton } from './ui/elements';
import { type OwnerView } from './owner-controls';
import { field, password } from './ui/forms';
import { ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import type { VaultStatus } from './vault-onboarding';

export async function readKit(file?: File) {
  if (!file || file.size > 8192) return;
  return file.text().catch(() => undefined);
}

export function newPassphrase() {
  const input = password();
  input.autocomplete = 'new-password';
  input.minLength = 12;
  return input;
}

// Proof for an owner action. With a passkey on this vault it comes first, as Passwords asks for Touch ID before the
// password; the passphrase stays one click away (loop 4 journey P2-11). `method` pins one way.
export function ownerVerification(view: OwnerView, vault?: VaultStatus, method?: 'recovery' | 'passkey' | 'passphrase', signal?: AbortSignal,
  output?: HTMLElement) {
  const copy = vaultCopy(view.language);
  const kit = method === 'recovery' ? filePicker(copy.chooseKit, '.txt', () => {
    if (output) output.textContent = '';
  }) : undefined;
  if (kit) output?.classList.add('file-notice');
  const firstPasskey = method === 'passkey' || vault?.passphrase === false || canUsePasskey && method !== 'passphrase';
  let passkey = !kit && firstPasskey ? vault?.passkey : undefined;
  const passphrase = kit || passkey && vault?.passphrase === false ? undefined : password();
  signal?.addEventListener('abort', () => {
    if (passphrase) passphrase.value = '';
    kit?.clear();
  }, { once: true });
  const phraseField = passphrase && field(view.copy.passphrase, passphrase);
  const slot = element('div', '', 'proof-method');
  // Choosing the passphrase withdraws a passkey request still waiting for the device, so it never reports over the field.
  let attempt = new AbortController();
  if (kit) slot.append(kit.root);
  else if (!passkey) slot.append(phraseField!);
  else {
    slot.append(element('p', copy.confirmPasskey, 'secondary'));
    if (passphrase && method !== 'passkey') slot.append(quietButton(copy.usePassphrase, () => {
      passkey = undefined;
      attempt.abort();
      slot.replaceChildren(phraseField!);
      passphrase.focus();
    }));
  }
  const controls = [slot];

  function ready() {
    return kit ? Boolean(kit.file) : passkey ? true : passphrase?.checkValidity() ?? false;
  }

  function valid() {
    if (!kit) return passkey ? true : passphrase?.reportValidity() ?? true;
    if (kit.file) return true;
    kit.choose.focus();
    return false;
  }

  async function run(message: Record<string, unknown>) {
    if (signal?.aborted || !valid()) return { state: 'cancelled' };
    if (kit) {
      const file = kit.file;
      kit.clear();
      const text = await readKit(file);
      if (signal?.aborted) return { state: 'cancelled' };
      return text ? ownerMessage({ ...message, kit: text }) : { state: 'recovery_proof_failed' };
    }
    if (passkey) {
      attempt = new AbortController();
      return passkeyAction(passkey, message, signal ? AbortSignal.any([signal, attempt.signal]) : attempt.signal);
    }
    if (!passphrase) return { state: 'cancelled' };
    const value = passphrase.value;
    passphrase.value = '';
    if (message.action === 'owner') return ownerMessage({ ...message, command: { ...message.command as object, passphrase: value } });
    return ownerMessage({ ...message, passphrase: value });
  }
  // Which way this proof asks now: the device's passkey, or a field (passphrase or recovery kit) to fill in.
  const usesPasskey = () => Boolean(passkey);
  const passphraseField = () => passphrase?.isConnected ? passphrase : undefined;
  return { controls, run, valid, ready, usesPasskey, passphraseField };
}

export function dialogSignal(dialog: HTMLDialogElement) {
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  return controller.signal;
}
