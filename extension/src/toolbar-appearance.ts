import { send } from './messages';

export function watchToolbarAppearance() {
  if (FIREFOX || typeof chrome === 'undefined' || !chrome.runtime?.id) return;
  const appearance = matchMedia('(prefers-color-scheme: dark)');
  const update = () => { void send({ action: 'toolbar-appearance', dark: appearance.matches }); };
  appearance.addEventListener('change', update);
  update();
}
