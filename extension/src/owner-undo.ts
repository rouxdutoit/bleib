import { button } from './ui/elements';
import type { OwnerView } from './owner-controls';

type Undo = { apply: (view: OwnerView) => Promise<boolean>; source: OwnerView; expires: number };
let pending: Undo[] = [];
let activeView: OwnerView | undefined;
let control: HTMLButtonElement | undefined;
let deadline: ReturnType<typeof setTimeout>;
let running = false;

function syncControl() {
  const now = Date.now();
  pending = pending.filter(item => item.expires > now);
  clearTimeout(deadline);
  if (pending[0]) deadline = setTimeout(syncControl, pending[0].expires - now);
  if (control) {
    control.hidden = !pending.length;
    control.disabled = running;
  }
}

export function clearOwnerUndo() {
  pending = [];
  syncControl();
}

export function offerOwnerUndo(source: OwnerView, apply: Undo['apply']) {
  pending = [...pending.slice(-31), { source, apply, expires: Date.now() + 10 * 60_000 }];
  syncControl();
}

async function undoLatest() {
  const undo = pending.at(-1);
  if (!undo || running) return;
  running = true;
  syncControl();
  try {
    if (!await undo.apply(activeView ?? undo.source)) return;
    pending = pending.filter(item => item !== undo);
    // Closing a sheet or a change from another window can redraw the owner during an Undo.
    if (!undo.source.stage.isConnected && activeView?.stage.isConnected) await activeView.reload();
  } finally {
    running = false;
    syncControl();
  }
}

export function ownerUndoControl(view: OwnerView) {
  activeView = view;
  control = button(view.copy.undo, undoLatest);
  control.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
  control.dataset.ownerUndo = '';
  syncControl();
  return control;
}

export function ownerUndoShortcut(event: KeyboardEvent) {
  if (!pending.length || !event.isTrusted || event.repeat || event.isComposing || event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey ||
      event.key.toLowerCase() !== 'z' || event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog')) return;
  event.preventDefault();
  void undoLatest();
}
