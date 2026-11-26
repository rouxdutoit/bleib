import { element } from './ui/elements';
import { type OwnerView } from './owner-controls';
import { field, password } from './ui/forms';
import { ownerMessage } from './owner-transport';
import { passkeyAction } from './passkey';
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

export function ownerVerification(view: OwnerView, vault?: VaultStatus, method?: 'recovery' | 'passkey', signal?: AbortSignal,
  output?: HTMLElement) {
  const copy = vaultCopy(view.language);
  const kit = method === 'recovery' ? filePicker(copy.chooseKit, '.txt', () => {
    if (output) output.textContent = '';
  }) : undefined;
  if (kit) output?.classList.add('file-notice');
  const passkey = !kit && (method === 'passkey' || vault?.passphrase === false) ? vault?.passkey : undefined;
  const passphrase = kit || passkey ? undefined : password();
  signal?.addEventListener('abort', () => {
    if (passphrase) passphrase.value = '';
    kit?.clear();
  }, { once: true });
  const controls = kit ? [kit.root] : passphrase ? [field(view.copy.passphrase, passphrase)]
    : [element('p', copy.confirmPasskey, 'secondary')];

  function ready() {
    return kit ? Boolean(kit.file) : passphrase?.checkValidity() ?? Boolean(passkey);
  }

  function valid() {
    if (!kit) return passphrase?.reportValidity() ?? true;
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
    if (passkey) return passkeyAction(passkey, message, signal);
    if (!passphrase) return { state: 'cancelled' };
    const value = passphrase.value;
    passphrase.value = '';
    if (message.action === 'owner') return ownerMessage({ ...message, command: { ...message.command as object, passphrase: value } });
    return ownerMessage({ ...message, passphrase: value });
  }
  return { controls, run, valid, ready };
}

export function dialogSignal(dialog: HTMLDialogElement) {
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  return controller.signal;
}
