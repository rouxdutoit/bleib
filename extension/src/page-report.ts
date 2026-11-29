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

// Which AI, which part bleib lost, bleib's version, the browser and the day. Never the page's content, its address or
// anything about the person.
export function pageReport(sites: readonly Site[], language: 'en' | 'de', version: string, userAgent: string, date = new Date()) {
  const ais = sites.map(site => `${providers[site].name} (${new URL(providers[site].origin).host})`).join(', ');
  const day = date.toISOString().slice(0, 10);
  const lines = language === 'de'
    ? ['bleib: Seitenänderung', `KI: ${ais}`, 'Was sich geändert hat: bleib findet das Eingabefeld nicht.',
      `bleib-Version: ${version}`, `Browser: ${browserName(userAgent)}`, `Datum: ${day}`]
    : ['bleib: page change', `AI: ${ais}`, 'What changed: bleib can’t find the message box.',
      `bleib version: ${version}`, `Browser: ${browserName(userAgent)}`, `Date: ${day}`];
  return lines.join('\n');
}

export function reportCopy(language: 'en' | 'de') {
  return language === 'de'
    ? { copy: 'Bericht kopieren', copied: `Bericht kopiert. Füg ihn in eine E-Mail an ${reportAddress} ein.`,
      failed: `bleib konnte den Bericht nicht kopieren. Schreib an ${reportAddress}.` }
    : { copy: 'Copy Report', copied: `Report copied. Paste it into an email to ${reportAddress}.`,
      failed: `bleib couldn’t copy the report. Write to ${reportAddress}.` };
}

// Copies the report from a click; the one sentence to show afterwards says where to send it, or what to do instead.
export async function copyPageReport(sites: readonly Site[], language: 'en' | 'de') {
  try {
    await navigator.clipboard.writeText(pageReport(sites, language, chrome.runtime.getManifest().version, navigator.userAgent));
    return reportCopy(language).copied;
  } catch {
    return reportCopy(language).failed;
  }
}
