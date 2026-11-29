import type { Site } from './providers';

const allowedHosts = {
  chatgpt: ['chatgpt.com', 'files.oaiusercontent.com'],
  claude: ['claude.ai'],
  gemini: ['takeout.google.com', 'takeout-pa.clients6.google.com'],
};
const archives = {
  // A generic ZIP name on its own is insufficient.
  chatgpt: /^(?:chatgpt[-_. ](?:data[-_. ])?export(?:[-_. ][\da-f-]+)?|[a-f\d]{64}-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d-[\da-f]+)\.zip$/iu,
  claude: /^claude[-_. ](?:data[-_. ])?export(?:[-_. ][a-z\d-]+)?\.zip$/iu,
  gemini: /^takeout-\d{8}t\d{6}z-\d+-\d+\.zip$/iu,
};

type Download = Pick<chrome.downloads.DownloadItem, 'filename' | 'url' | 'finalUrl' | 'state' | 'incognito' | 'startTime'>;

export function downloadQuery(site: Site, id: number): chrome.downloads.DownloadQuery {
  const hosts = allowedHosts[site].map(host => host.replaceAll('.', '\\.')).join('|');
  return { id, state: 'complete', urlRegex: `^https://(?:${hosts})/`, filenameRegex: '\\.(?:[zZ][iI][pP]|[jJ][sS][oO][nN])$' };
}

export function matchesExport(site: Site, file: Download, requestedAt: number) {
  if (file.state !== 'complete' || file.incognito || !(Date.parse(file.startTime) >= requestedAt)) return false;
  let trusted = false;
  try {
    const urls = [file.url, file.finalUrl || file.url].map(value => new URL(value));
    trusted = urls.every(url => url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      allowedHosts[site].includes(url.hostname));
  } catch { return false; }
  const name = file.filename.split(/[\\/]/u).at(-1) ?? '';
  return trusted && (archives[site].test(name) || /^bleib-import(?:[-_. ][a-z\d-]{1,60})?\.json$/iu.test(name));
}
