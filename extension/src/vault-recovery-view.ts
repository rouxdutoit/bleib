import { sentenceCase } from './copy-case';
import { button, element, setLines } from './ui/elements';
import { doneAction, type OwnerView } from './owner-controls';
import { alert } from './ui/forms';
import { isKit, readKit } from './owner-proof-view';
import { ownerMessage } from './owner-transport';
import { vaultCopy } from './vault-copy';
import { filePicker } from './ui/file-picker';
import { setupActions } from './ui/setup';

// Recovery replaces the lock panel's contents, as the Mac login window does, with Back to return. It lives in the bleib
// window only: a file chooser would close the toolbar popup, so the popup hands off to here.
export function showRecovery(view: OwnerView, panel: HTMLElement, back: () => void, recovered: () => Promise<void>) {
  const copy = vaultCopy(view.language);
  const output = alert();
  output.classList.add('file-notice');
  const kit = filePicker(copy.chooseKit, '.txt', () => {
    open.disabled = !kit.file;
    setLines(output, kit.refused ? copy.recovery_kit_format : '');
  }, undefined, isKit);
  const open = doneAction(view, view.copy.unlock, copy.unlocked, async () => {
    kit.choose.disabled = true;
    try {
      const text = await readKit(kit.file);
      if (!kit.root.isConnected) return { state: 'cancelled' };
      const result = text ? await ownerMessage({ action: 'vault-recovery-unlock', kit: text }) : { state: 'recovery_kit_format' };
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
  panel.replaceChildren(root);
  panel.setAttribute('aria-labelledby', heading.id);
  kit.choose.focus({ preventScroll: true });
}
