import { button, element, iconButton } from './elements';
import { closeGlyph, materialSymbol } from './icons';

export function tip(id: string, title: string, detail: string, action: string,
  run: () => void | Promise<void>, dismiss: string, remind = false) {
  const store = remind ? sessionStorage : localStorage;
  const key = 'bleib-tip:' + id;
  if (store.getItem(key)) return;
  const root = element('aside', '', 'guidance-tip');
  root.dataset.ui = 'tip';
  root.setAttribute('aria-label', title);
  const close = iconButton(dismiss, closeGlyph(), () => {
    store.setItem(key, 'dismissed');
    root.remove();
  });
  close.classList.add('plain', 'tip-dismiss');
  const control = button(action, async () => {
    if (!remind) store.setItem(key, 'used');
    await run();
    if (!remind) root.remove();
  });
  control.classList.add('plain', 'quiet-action');
  root.append(materialSymbol('lightbulb'), element('h2', title), close, element('p', detail), control);
  return root;
}

export function backupTip(language: 'en' | 'de', open: () => void | Promise<void>) {
  const de = language === 'de';
  return tip('first-backup', de ? 'Dein bleib sichern' : 'Back up your bleib',
    de ? 'Deine Erinnerungen sind bisher nur auf diesem Gerät.' : 'Your memories are on this device only.',
    de ? 'Sicherung öffnen' : 'Open Backup', open, de ? 'Tipp ausblenden' : 'Dismiss tip', true);
}
