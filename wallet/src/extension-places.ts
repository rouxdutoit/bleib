// The extension's own names for the places the CLI points to, so the terminal and bleib use the same words.
// settings and ais come from extension/src/owner-copy.ts, connectApp from the group in extension/src/mcp-view.ts.
// test/extension-places.test.ts fails when one of them is no longer in the extension copy.
export const extensionPlaces = {
  en: { settings: 'Settings', ais: 'AIs and Tools', connectApp: 'Connect an app' },
  de: { settings: 'Einstellungen', ais: 'KIs und Programme', connectApp: 'App verbinden' },
} as const;

export type Language = keyof typeof extensionPlaces;

// German when the terminal's message locale is German, as gettext picks it: LC_ALL, then LC_MESSAGES, then LANG.
export function terminalLanguage(env: NodeJS.ProcessEnv = process.env): Language {
  const locale = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find(Boolean) ?? '';
  return locale.startsWith('de') ? 'de' : 'en';
}

// Where an app's connect sheet is: Settings → AIs and Tools → Connect an app → <App>.
export function connectSheet(language: Language, app: string) {
  const places = extensionPlaces[language];
  return [places.settings, places.ais, places.connectApp, app].join(' → ');
}
