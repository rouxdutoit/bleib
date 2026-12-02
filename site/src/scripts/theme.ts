const root = document.documentElement;
const media = window.matchMedia('(prefers-color-scheme: dark)');

function sync(): void {
  const preference = root.dataset.themePreference;
  const theme = preference ?? (media.matches ? 'dark' : 'light');
  root.dataset.theme = theme;
  if (preference) {
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.media = meta.dataset.colorScheme === preference ? 'all' : 'not all';
    });
  }
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', (theme === 'dark' ? btn.dataset.labelLight : btn.dataset.labelDark) ?? '');
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.themePreference = next;
    try {
      localStorage.setItem('bleib-theme', next);
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
    sync();
  });
});

media.addEventListener('change', sync);
sync();
