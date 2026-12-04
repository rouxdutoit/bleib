import { send } from './messages';
import { button, element } from './ui/elements';
import { rowContent, textPair } from './ui/layout';

// `place` names where the person can still change a save Undo can no longer take back: bleib's window from the toolbar
// popup, or the memory itself from Activity in that window.
export async function showRecentSaves(root: HTMLElement, language: 'en' | 'de', place: 'popup' | 'window' = 'popup') {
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
        : place === 'popup' ? (de ? 'Rückgängig geht hier nicht mehr. Im bleib-Fenster kannst du es bearbeiten oder löschen.'
          : 'Undo is no longer available here. You can edit or delete it in bleib’s window.')
        : (de ? 'Rückgängig geht nicht mehr. Öffne es in bleib, um es zu bearbeiten oder zu löschen.'
          : 'Undo is no longer available. Open it in bleib to edit or delete it.');
    });
    undo.setAttribute('aria-label', de ? `Rückgängig: ${text}` : `Undo: ${text}`);
    const row = rowContent(element('div'), null, textPair(text), undo);
    rows.append(row);
  }
  status.tabIndex = -1;
  root.replaceChildren(group);
  root.hidden = false;
}
