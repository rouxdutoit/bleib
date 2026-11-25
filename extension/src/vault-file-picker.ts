import { drawTick } from './card-icons';
import { button, element } from './elements';

export function filePicker(label: string, accept: string, changed?: () => void) {
  const root = element('div', '', 'file-picker');
  const input = element('input');
  input.type = 'file';
  input.accept = accept;
  input.hidden = true;
  const choose = button(label, () => input.click());
  const selection = element('div', '', 'file-selection done');
  selection.setAttribute('role', 'status');
  function update() {
    const file = input.files?.[0];
    selection.replaceChildren(...(file ? [drawTick(), element('bdi', file.name)] : []));
    changed?.();
  }
  input.addEventListener('change', update);
  root.append(choose, input, selection);
  return {
    root, choose,
    get file() { return input.files?.[0]; },
    clear() { input.value = ''; update(); },
  };
}
