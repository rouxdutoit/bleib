import { idbRecord } from './idb-record';
import type { Directory, Folder } from './folder-backup-files';

export type FolderChoice = { token: string; expires: number; directory: Directory };

const record = idbRecord('bleib-backup-folder', 'folder');

export const folderRecord = (value?: Folder | null) => record<Folder>('active', value);
export const folderChoice = (value?: FolderChoice | null) => record<FolderChoice>('choice', value);
