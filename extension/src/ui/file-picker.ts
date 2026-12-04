import { drawTick } from './icons';
import { button, element } from './elements';

export function acceptFileDrop(root: HTMLElement, receive: (file: File) => void, allowed = () => true) {
  root.addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  root.addEventListener('drop', event => {
    const files = event.dataTransfer?.files;
    if (!event.isTrusted || !files?.length) return;
    event.preventDefault();
    if (allowed() && files.length === 1 && files[0]) receive(files[0]);
  });
}

// `check` reads a chosen file before it is taken: a file it refuses gets no tick, and `refused` says so until the next
// choice, so the sheet can show a format error.
export function filePicker(label: string, accept: string, changed?: () => void, dropHint?: string, check?: (file: File) => Promise<boolean>) {
  const root = element('div', '', 'file-picker');
  const input = element('input');
  input.type = 'file';
  input.accept = accept;
  input.hidden = true;
  const choose = button(label, () => input.click());
  const selection = element('div', '', 'file-selection done');
  selection.setAttribute('role', 'status');
  let dropped: File | undefined;
  let chosen: File | undefined;
  let refused = false;
  let turn = 0;
  async function update() {
    const file = dropped ?? input.files?.[0];
    const mine = ++turn;
    chosen = undefined;
    refused = false;
    selection.replaceChildren();
    if (file && check) changed?.();
    if (file && check && !await check(file).catch(() => false)) {
      if (mine !== turn) return;
      refused = true;
      dropped = undefined;
      input.value = '';
    } else if (mine !== turn) return;
    else chosen = file;
    if (chosen) selection.replaceChildren(drawTick(), element('bdi', chosen.name));
    changed?.();
  }
  input.addEventListener('change', () => { dropped = undefined; void update(); });
  acceptFileDrop(root, file => {
    dropped = file;
    input.value = '';
    void update();
  }, () => !choose.disabled);
  root.append(choose, input, ...(dropHint ? [element('p', dropHint, 'secondary')] : []), selection);
  return {
    root, choose,
    get file() { return chosen; },
    get refused() { return refused; },
    clear() { dropped = undefined; input.value = ''; void update(); },
  };
}
