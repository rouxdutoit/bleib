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

export function filePicker(label: string, accept: string, changed?: () => void, dropHint?: string) {
  const root = element('div', '', 'file-picker');
  const input = element('input');
  input.type = 'file';
  input.accept = accept;
  input.hidden = true;
  const choose = button(label, () => input.click());
  const selection = element('div', '', 'file-selection done');
  selection.setAttribute('role', 'status');
  let dropped: File | undefined;
  function update() {
    const file = dropped ?? input.files?.[0];
    selection.replaceChildren(...(file ? [drawTick(), element('bdi', file.name)] : []));
    changed?.();
  }
  input.addEventListener('change', () => { dropped = undefined; update(); });
  acceptFileDrop(root, file => {
    dropped = file;
    input.value = '';
    update();
  }, () => !choose.disabled);
  root.append(choose, input, ...(dropHint ? [element('p', dropHint, 'secondary')] : []), selection);
  return {
    root, choose,
    get file() { return dropped ?? input.files?.[0]; },
    clear() { dropped = undefined; input.value = ''; update(); },
  };
}
