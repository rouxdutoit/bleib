import { ownerMessage } from './owner-transport';

const files = {
  'export-all': ['bleib.md', 'text/markdown'],
  'export-receipts': ['bleib-receipts.json', 'application/json'],
  backup: ['bleib-backup.age', 'application/octet-stream'],
} as const;
export type FileAction = keyof typeof files;

export function download(name: string, content: BlobPart, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const saveKit = (kit: string) => download('bleib-recovery.txt', kit, 'text/plain');

export async function downloadFile(file: FileAction, language: 'en' | 'de', passphrase?: string, confirm = true) {
  const result = await ownerMessage({ action: 'owner-file', file, language, passphrase });
  if (result.state !== 'owner_ok') return result;
  const { data, ticket } = result.value as { data: string; ticket?: string };
  const [name, mime] = files[file];
  download(name, file === 'backup' ? Uint8Array.from(atob(data), character => character.charCodeAt(0)) : data, mime);
  return ticket && confirm ? ownerMessage({ action: 'vault-backup-confirm', ticket }) : result;
}

export async function fileBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let result = '';
  for (let index = 0; index < bytes.length; index += 8192) result += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(result);
}
