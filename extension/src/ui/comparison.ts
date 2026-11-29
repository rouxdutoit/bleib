import { element } from './elements';

export function comparison(entries: readonly { label: string; text: string }[]) {
  const group = element('div', '', 'memory-comparison');
  for (const entry of entries) {
    const text = element('p', entry.text, 'comparison-text');
    text.dir = 'auto';
    const column = element('section');
    column.append(element('h3', entry.label), text);
    group.append(column);
  }
  return group;
}
