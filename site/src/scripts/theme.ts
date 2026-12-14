const root = document.documentElement;
const media = window.matchMedia('(prefers-color-scheme: dark)');
const storageKey = 'bleib-theme';

function sync(): void {
  const preference = root.dataset.themePreference;
  const theme = preference ?? (media.matches ? 'dark' : 'light');
  root.dataset.theme = theme;
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', (theme === 'dark' ? btn.dataset.labelLight : btn.dataset.labelDark) ?? '');
  });
}

function applyPreference(preference: string | null): void {
  if (preference === 'dark' || preference === 'light') root.dataset.themePreference = preference;
  else delete root.dataset.themePreference;
  sync();
}

document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
    applyPreference(next);
  });
});

media.addEventListener('change', sync);
window.addEventListener('storage', ({ key, newValue }) => {
  if (key === storageKey || key === null) applyPreference(newValue);
});
window.addEventListener('pageshow', ({ persisted }) => {
  if (!persisted) return;
  try {
    applyPreference(localStorage.getItem(storageKey));
  } catch {
    sync();
  }
});
sync();
