import { ownerMessage } from './owner-transport';
import { reply, type Reply } from './messages';
import { waitForDownload } from './vault-download';

const files = {
  'export-all': ['bleib.md', 'text/markdown'],
  'export-receipts': ['bleib-receipts.json', 'application/json'],
  backup: ['bleib-backup.age', 'application/octet-stream'],
} as const;
export type FileAction = keyof typeof files;

async function download(name: string, content: BlobPart, mime: string, ticket?: string, kind: 'backup' | 'recovery' = 'backup'): Promise<Reply> {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  try {
    if (ticket) {
      const binding = await ownerMessage({ action: kind === 'backup' ? 'vault-backup-bind' : 'vault-recovery-bind', ticket, url });
      if (binding.state !== 'owner_ok') return binding;
    }
    const id = await chrome.downloads.download({ url, filename: name, saveAs: true });
    const state = await waitForDownload(id);
    if (state !== 'complete') return reply(state);
    if (ticket) return { state: 'owner_ok', value: { ticket, downloadId: id } };
    await chrome.downloads.erase({ id });
    return reply('owner_ok');
  } catch {
    return reply('request_failed');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const saveKit = (kit: string, ticket?: string) => download('bleib-recovery.txt', kit, 'text/plain', ticket, 'recovery');

export async function finishRecovery(kit: string) {
  const start = await ownerMessage({ action: 'vault-recovery-start', kit });
  if (start.state !== 'owner_ok') return start;
  const saved = await saveKit(kit, (start.value as { ticket: string }).ticket);
  return saved.state === 'owner_ok'
    ? ownerMessage({ action: 'vault-recovery-confirm', ...saved.value as { ticket: string; downloadId: number } }) : saved;
}

export async function downloadFile(file: FileAction, language: 'en' | 'de', verify = ownerMessage, confirm = true) {
  const result = await verify({ action: 'owner-file', file, language });
  if (result.state !== 'owner_ok') return result;
  const { data, ticket } = result.value as { data: string; ticket?: string };
  const [name, mime] = files[file];
  const saved = await download(name, file === 'backup' ? Uint8Array.from(atob(data), character => character.charCodeAt(0)) : data, mime, ticket);
  return ticket && confirm && saved.state === 'owner_ok'
    ? ownerMessage({ action: 'vault-backup-confirm', ...saved.value as { ticket: string; downloadId: number } }) : saved;
}

export async function fileBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let result = '';
  for (let index = 0; index < bytes.length; index += 8192) result += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(result);
}
