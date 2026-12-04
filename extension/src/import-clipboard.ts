import { importLimit, parseProviderReply } from '../../wallet/src/provider-reply';
import { answerJson } from './import-answer';
import { autoReadReply, type Site } from './providers';

export const clipboardImportAccess: chrome.permissions.Permissions = { permissions: ['clipboardRead'] };

const clipboardImportEnabled = () => !FIREFOX && Object.values(autoReadReply).includes(false);

export async function releaseImportClipboard() {
  if (!clipboardImportEnabled()) return;
  await chrome.permissions.remove(clipboardImportAccess).catch(() => false);
}

// Only a valid, nonempty import list for this AI qualifies for passive review.
export async function copiedImportList(site: Site, language: 'en' | 'de') {
  if (FIREFOX || autoReadReply[site] || !document.hasFocus() || !await chrome.permissions.contains(clipboardImportAccess)) return;
  if (!document.hasFocus()) return;
  const text = await navigator.clipboard.readText();
  if (text.length > importLimit) return;
  const list = answerJson(text, site, false);
  if (list && parseProviderReply(list, language, { jsonOnly: true }).facts.length) return list;
}
