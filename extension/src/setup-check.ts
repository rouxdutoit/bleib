import { reply, reportUrl, type Reply } from './messages';
import type { Site } from './providers';
import { lockIsSafe, type LockSettings } from './lock-settings';

// L7: one Settings screen of ticks, like System Settings' checks. Each row is ok or warn and names the action that
// fixes it, so a warn row links straight to its fix.
export type SetupFix = 'allow-ai' | 'resume-ai' | 'reconnect-ai' | 'report-page' | 'save-recovery-kit' | 'back-up-now' | 'fix-backup-folder' | 'lock-settings';
export type SetupRowId = `ai:${Site}` | 'ai-access' | 'page-recognised' | 'recovery-kit' | 'backup-recent' | 'lock-timer';
// warn needs the person; suggest is a calm recommendation that no badge counts (design loop 4 P2-9).
export type SetupRow = { id: SetupRowId; state: 'ok' | 'warn' | 'suggest'; fix: SetupFix; site?: Site; sites?: Site[]; lock?: LockSettings & { deviceSignal: boolean } };

export type SetupInput = {
  // providerTextAccess per AI: 'allowed', 'quiet' (paused by the person) or 'consent_required'.
  access: Record<Site, string>;
  // AIs the person disconnected in Settings → AIs and Tools (every account of that AI), known while unlocked.
  disconnected?: readonly Site[];
  // The last time bleib looked at each AI's chat page, whether it found the composer.
  recognition: Partial<Record<Site, { recognised: boolean }>>;
  kitSaved: boolean;
  // Whether bleib has offered Protect yet. Until then a new bleib's missing kit and backup are suggestions, not
  // problems: System Settings badges only what needs action.
  protectionOffered: boolean;
  backupAt?: number;
  folder?: { issue?: string };
  // The person's Lock Automatically choice, and whether the browser reports the device locking at all.
  lock: LockSettings;
  deviceSignal: boolean;
  now: number;
};

const day = 24 * 60 * 60_000;
// A week, like Time Machine's "no backup for N days" warning, matched to the weekly protection reminder.
export const backupFreshFor = 7 * day;

export function setupRows(input: SetupInput): SetupRow[] {
  const sites = Object.keys(input.access) as Site[];
  // Only AIs the person has allowed or paused get a row; an AI they never chose is not a problem to fix.
  const chosen = sites.filter(site => input.access[site] === 'allowed' || input.access[site] === 'quiet');
  const ais: SetupRow[] = chosen.length
    ? chosen.map(site => input.disconnected?.includes(site) ? { id: `ai:${site}`, state: 'warn', fix: 'reconnect-ai', site }
      : input.access[site] === 'allowed' ? { id: `ai:${site}`, state: 'ok', fix: 'allow-ai', site }
        : { id: `ai:${site}`, state: 'warn', fix: 'resume-ai', site })
    : [{ id: 'ai-access', state: 'warn', fix: 'allow-ai' }];
  const changed = chosen.filter(site => input.recognition[site]?.recognised === false);
  const backupFresh = input.backupAt !== undefined && input.now - input.backupAt < backupFreshFor;
  const missing = input.protectionOffered ? 'warn' : 'suggest';
  // A check that depends on another shows once its parent passes: pages are recognised only in an AI you allowed.
  return [
    ...ais,
    ...chosen.length ? [{ id: 'page-recognised', state: changed.length ? 'warn' : 'ok', fix: 'report-page', ...(changed.length && { sites: changed }) } as const] : [],
    { id: 'recovery-kit', state: input.kitSaved ? 'ok' : missing, fix: 'save-recovery-kit' },
    input.folder?.issue ? { id: 'backup-recent', state: 'warn', fix: 'fix-backup-folder' }
      : { id: 'backup-recent', state: backupFresh ? 'ok' : input.backupAt === undefined ? missing : 'warn', fix: 'back-up-now' },
    { id: 'lock-timer', state: lockIsSafe(input.lock, input.deviceSignal) ? 'ok' : 'warn', fix: 'lock-settings',
      lock: { ...input.lock, deviceSignal: input.deviceSignal } },
  ];
}

// Where each fix lives in the owner window; report-page opens the public report form instead.
export const setupFixSection: Record<Exclude<SetupFix, 'report-page'>, string> = {
  'allow-ai': 'settings/chatAccess', 'resume-ai': 'settings/chatAccess', 'reconnect-ai': 'settings/ais', 'save-recovery-kit': 'protect', 'back-up-now': 'protect',
  'fix-backup-folder': 'protect', 'lock-settings': 'settings/unlockMethods',
};

const fixes: readonly string[] = ['allow-ai', 'resume-ai', 'reconnect-ai', 'report-page', 'save-recovery-kit', 'back-up-now', 'fix-backup-folder', 'lock-settings'];

// From the popup, a fix opens its place in the owner window, or the report form for a changed page.
export async function runSetupFix(fix: unknown, open: (section: string) => Promise<Reply>,
  openUrl: (url: string) => Promise<unknown>): Promise<Reply> {
  if (!fixes.includes(fix as string)) return reply('invalid');
  if (fix === 'report-page') {
    await openUrl(reportUrl);
    return reply('opened');
  }
  return open(setupFixSection[fix as Exclude<SetupFix, 'report-page'>]);
}
