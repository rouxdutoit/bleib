import { element, quietButton } from './ui/elements';
import { type OwnerView } from './owner-controls';
import { field, password } from './ui/forms';
import { ownerMessage } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { rejected } from './vault-lock-view';
import type { VaultStatus } from './vault-onboarding';

export async function readKit(file?: File) {
  if (!file || file.size > 8192) return;
  return file.text().catch(() => undefined);
}

// A recovery kit carries its age key on a line of its own; an encrypted backup starts with age's header. Checked before
// a file gets its tick, so a wrong file is named at once rather than as a pair that doesn't belong together.
const kitKey = /AGE-SECRET-KEY-1[A-Z0-9]{58}/u;
export async function isKit(file: File) {
  const text = await readKit(file);
  return Boolean(text && kitKey.test(text));
}
export async function isBackup(file: File) {
  if (file.size > 32 * 1024 ** 2) return false;
  const head = new TextDecoder().decode(await file.slice(0, 64).arrayBuffer());
  return head.startsWith('age-encryption.org/v1\n') || head.startsWith('-----BEGIN AGE ENCRYPTED FILE-----');
}

export function newPassphrase() {
  const input = password();
  input.autocomplete = 'new-password';
  input.minLength = 12;
  return input;
}

// Proof for an owner action. With a passkey on this vault it comes first, as Passwords asks for Touch ID before the
// password; the passphrase stays one click away. `method` pins one way.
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
    // An empty field is valid to the browser (nothing here is `required`), so emptiness is checked by itself.
    return kit ? Boolean(kit.file) : passkey ? true : Boolean(passphrase?.value) && (passphrase?.checkValidity() ?? false);
  }

  function valid() {
    // No browser bubble: an empty or short passphrase keeps focus in the field, whose primary stays dimmed (ready()).
    if (!kit) {
      if (passkey || !passphrase || passphrase.value.length >= passphrase.minLength && passphrase.value) return true;
      passphrase.focus();
      return false;
    }
    if (kit.file) return true;
    kit.choose.focus();
    return false;
  }

  async function run(message: Record<string, unknown>) {
    if (signal?.aborted) return { state: 'cancelled' };
    // An empty passphrase is never sent and never silent: the field shakes and says to check it.
    if (passphrase && !passkey && !kit && !passphrase.value && passphrase.isConnected) {
      rejected(passphrase);
      return { state: 'proof_failed' };
    }
    if (!valid()) return { state: 'cancelled' };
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
    const reply = message.action === 'owner' ? await ownerMessage({ ...message, command: { ...message.command as object, passphrase: value } })
      : await ownerMessage({ ...message, passphrase: value });
    // A wrong passphrase shakes and selects the field (the macOS login); a right one leaves nothing behind.
    if (reply.state === 'owner_ok') passphrase.value = '';
    else if (reply.state !== 'cancelled' && passphrase.isConnected && !signal?.aborted) rejected(passphrase);
    return reply;
  }
  // The primary stays dimmed until the proof can go: a passphrase typed, a kit chosen (no browser bubble).
  function watch(primary: HTMLButtonElement) {
    const update = () => { primary.disabled = !ready(); };
    slot.addEventListener('input', update);
    slot.addEventListener('change', update);
    slot.addEventListener('click', () => queueMicrotask(update));
    update();
  }
  // Which way this proof asks now: the device's passkey, or a field (passphrase or recovery kit) to fill in.
  const usesPasskey = () => Boolean(passkey);
  const passphraseField = () => passphrase?.isConnected ? passphrase : undefined;
  return { controls, run, valid, ready, usesPasskey, passphraseField, watch };
}

export function dialogSignal(dialog: HTMLDialogElement) {
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  return controller.signal;
}
