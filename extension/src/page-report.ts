import { providers, type Site } from './providers';

// Journey loop 4 P2-17: a changed page is reported by copying a short report the person can email, so it works without
// a GitHub account and nothing leaves the device until they send it themselves.
export const reportAddress = 'hello@bleib.dev';

// The browser and its major version, read from the user agent string (Edge and Firefox name themselves).
export function browserName(userAgent: string) {
  for (const [token, name] of [['Edg', 'Edge'], ['Firefox', 'Firefox'], ['(?:Headless)?Chrome', 'Chrome']] as const) {
    const version = new RegExp(`\\b${token}/(\\d+)`, 'u').exec(userAgent)?.[1];
    if (version) return `${name} ${version}`;
  }
  return 'Unknown browser';
}

// The operating system, named plainly from the user agent.
export function systemName(userAgent: string) {
  for (const [token, name] of [['Mac OS X|Macintosh', 'macOS'], ['Windows', 'Windows'], ['CrOS', 'ChromeOS'], ['Android', 'Android'], ['Linux', 'Linux']] as const) {
    if (new RegExp(token, 'u').test(userAgent)) return name;
  }
  return 'Unknown system';
}

// Which AI (its host only), the step, what bleib's page check found, bleib's version, the browser, the system and the
// day. Never the page's content, its address path or anything about the person (founder, loop 5).
export function pageReport(sites: readonly Site[], language: 'en' | 'de', version: string, userAgent: string, date = new Date(), step = 'chat') {
  const ais = sites.map(site => `${providers[site].name} (${new URL(providers[site].origin).host})`).join(', ');
  const day = date.toISOString().slice(0, 10);
  const lines = language === 'de'
    ? ['bleib: Seitenänderung', `KI: ${ais}`, `Schritt: ${step === 'import' ? 'Import' : 'Chat'}`, 'Seitenprüfung: Auf einer Chatseite fehlt das Eingabefeld.',
      `bleib-Version: ${version}`, `Browser: ${browserName(userAgent)}`, `System: ${systemName(userAgent)}`, `Datum: ${day}`]
    : ['bleib: page change', `AI: ${ais}`, `Step: ${step === 'import' ? 'import' : 'chat'}`, 'Page check: a chat page has no message box.',
      `bleib version: ${version}`, `Browser: ${browserName(userAgent)}`, `System: ${systemName(userAgent)}`, `Date: ${day}`];
  return lines.join('\n');
}

// The words of the Report a Page Change window. Copy can't leave the person stuck: when the clipboard refuses, the text
// stays selected in the window and the line says how to copy it.
export function reportCopy(language: 'en' | 'de') {
  const keys = /Mac/u.test(globalThis.navigator?.platform ?? '') ? '⌘C' : language === 'de' ? 'Strg+C' : 'Ctrl+C';
  return language === 'de'
    ? { open: 'Melden …', title: 'Seitenänderung melden', what: 'Was ist passiert?', details: 'Technische Angaben', copy: 'Bericht kopieren',
      copied: `Kopiert. Füg den Bericht in eine E-Mail an ${reportAddress} ein.`, select: `Der Bericht ist markiert. Drück ${keys} und füg ihn in eine E-Mail an ${reportAddress} ein.` }
    : { open: 'Report…', title: 'Report a page change', what: 'What happened?', details: 'Technical details', copy: 'Copy Report',
      copied: `Copied. Paste the report into an email to ${reportAddress}.`, select: `The report is selected. Press ${keys} and paste it into an email to ${reportAddress}.` };
}
