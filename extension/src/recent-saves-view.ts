import { send } from './messages';
import { button, element } from './ui/elements';
import { rowContent, textPair } from './ui/layout';

export async function showRecentSaves(root: HTMLElement, language: 'en' | 'de') {
  root.hidden = true;
  const de = language === 'de';
  const saves = await send({ action: 'recent-chat-saves' });
  if (!root.isConnected || saves.state !== 'owner_ok') return;
  const items = saves.value as { id: string; text: string }[];
  if (!items.length) return;
  const rows = element('div', '', 'module-list');
  const group = element('section', '', 'recent-chat-saves');
  const heading = element('h2', de ? 'Kürzlich gespeichert' : 'Recently Saved', 'widget-heading');
  const status = element('p', '', 'secondary');
  status.setAttribute('role', 'status');
  group.append(heading, rows, status);
  for (const { id, text } of items) {
    const undo = button(de ? 'Rückgängig' : 'Undo', async () => {
      const result = await send({ action: 'undo-recent-chat-save', id });
      if (result.state === 'undone' || result.state === 'stale') {
        const focused = document.activeElement === undo;
        row.remove();
        if (focused) (rows.querySelector('button') ?? status).focus();
      }
      status.textContent = result.state === 'undone' ? (de ? 'Speichern rückgängig gemacht.' : 'Save undone.')
        : (de ? 'Das Speichern lässt sich nicht mehr rückgängig machen.' : 'This save can no longer be undone.');
    });
    undo.setAttribute('aria-label', de ? `Rückgängig: ${text}` : `Undo: ${text}`);
    const row = rowContent(element('div'), null, textPair(text), undo);
    rows.append(row);
  }
  status.tabIndex = -1;
  root.replaceChildren(group);
  root.hidden = false;
}
