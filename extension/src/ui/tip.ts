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

export function protectionTitle(language: 'en' | 'de') {
  return language === 'de' ? 'Dein bleib schützen' : 'Protect your bleib';
}

export function protectionTip(language: 'en' | 'de', passphrase: boolean, open: () => void | Promise<void>) {
  const de = language === 'de';
  const detail = passphrase
    ? de ? 'Mit dem Paket kommst du wieder rein, falls du deine Passphrase vergisst.' : 'The recovery kit gets you back in if you forget your passphrase.'
    : de ? 'Mit dem Paket kommst du wieder rein, falls du deinen Passkey verlierst.' : 'The recovery kit gets you back in if you lose your passkey.';
  return tip('protect-wallet', protectionTitle(language), detail,
    de ? 'Schutz einrichten' : 'Set up protection', open, de ? 'Tipp ausblenden' : 'Dismiss tip', true);
}
