export const accents = ['neutral', 'graphite', 'slate'] as const;
export type Accent = typeof accents[number];

const accentKey = 'appearanceAccent';
const defaultAccent: Accent = 'neutral';
const desktopChanges = new EventTarget();

export function accentValue(value: unknown): Accent {
  return accents.find(accent => accent === value) ?? defaultAccent;
}

function extensionStorage() {
  return typeof chrome === 'undefined' ? undefined : chrome.storage;
}

export async function saveAccent(accent: Accent) {
  const storage = extensionStorage();
  if (storage) await storage.local.set({ [accentKey]: accent });
  else {
    localStorage.setItem(accentKey, accent);
    desktopChanges.dispatchEvent(new CustomEvent<Accent>('change', { detail: accent }));
  }
}

// Every extension view follows the same local preference, including already open chat surfaces.
export function watchAccent(apply: (accent: Accent) => void): () => void {
  let current = defaultAccent;
  const update = (value: unknown) => {
    const accent = accentValue(value);
    if (accent === current) return;
    current = accent;
    apply(accent);
  };
  apply(current);
  const storage = extensionStorage();
  if (!storage) return watchDesktopAccent(update);

  // An event received during the initial read is newer than the starting value.
  let receivedChange = false;
  let stopped = false;
  const changed: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local' || !changes[accentKey]) return;
    receivedChange = true;
    update(changes[accentKey].newValue);
  };
  storage.onChanged.addListener(changed);
  void (async () => {
    try {
      const saved = await storage.local.get(accentKey);
      if (!receivedChange && !stopped) update(saved[accentKey]);
    } catch { /* Use the default if extension storage is temporarily unavailable. */ }
  })();
  return () => {
    stopped = true;
    storage.onChanged.removeListener(changed);
  };
}

function watchDesktopAccent(update: (value: unknown) => void) {
  try { update(localStorage.getItem(accentKey)); }
  catch { /* The standalone owner can open when local storage is unavailable. */ }
  const localChange = (event: Event) => update((event as CustomEvent<Accent>).detail);
  const otherWindow = (event: StorageEvent) => {
    if (event.key === accentKey || event.key === null) update(event.newValue);
  };
  desktopChanges.addEventListener('change', localChange);
  window.addEventListener('storage', otherWindow);
  return () => {
    desktopChanges.removeEventListener('change', localChange);
    window.removeEventListener('storage', otherWindow);
  };
}
