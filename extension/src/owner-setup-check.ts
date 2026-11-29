import { ownerMessage } from './owner-transport';
import type { SettingsPane } from './bleib-places';
import { formatDate, words } from './memory-library-copy';
import { send } from './messages';
import { reportCopy } from './page-report';
import type { OwnerView } from './owner-controls';
import { protectWallet } from './owner-protection';
import { requestSite } from './provider-consent';
import { providers, type Site } from './providers';
import type { SetupRow } from './setup-check';
import { button } from './ui/elements';
import { formGroup, groupFooter, listRows, rowList, textPair } from './ui/layout';
import { checkRow } from './ui/settings-rows';
import type { VaultStatus } from './vault-onboarding';
import { lockSummary, lockWarning } from './lock-settings-view';

// L7, Settings → Setup Check: one grouped list of checks, as System Settings' Privacy & Security checks and Passwords'
// Security Recommendations show them. A row that needs something names the button that does it.
type Open = (pane: SettingsPane) => void | Promise<void>;
type T = (en: string, de: string) => string;

export async function readSetupCheck() {
  const reply = await send({ action: 'setup-check' });
  return reply.state === 'ready' ? reply.value as SetupRow[] : undefined;
}

// The overview row's value: how many checks need something, as Passwords counts its recommendations. Suggestions
// are never counted, and while any is open nothing claims All set (design loop 4 P2-9).
export function setupCheckValue(language: 'en' | 'de', rows?: readonly SetupRow[]) {
  if (!rows) return undefined;
  const open = rows.filter(row => row.state === 'warn').length;
  if (!open) return rows.some(row => row.state === 'suggest') ? undefined : words(language, 'All set', 'Alles eingerichtet');
  return words(language, `${open} to fix`, `${open} zu beheben`);
}

function names(sites: readonly Site[] | undefined, language: 'en' | 'de') {
  return new Intl.ListFormat(language).format((sites ?? []).map(site => providers[site].name));
}

// A row's title names the thing checked, as Passwords' Security Recommendations name the account; its state is the
// secondary line, so a title never states what isn't true ("Recovery kit · Not saved yet", loop 2 P2-9).
function title(row: SetupRow, t: T) {
  switch (row.id) {
    case 'ai-access': return t('AI access', 'KI-Zugriff');
    case 'page-recognised': return t('Chat pages', 'Chatseiten');
    case 'recovery-kit': return t('Recovery kit', 'Wiederherstellungspaket');
    case 'backup-recent': return t('Backup', 'Sicherung');
    case 'lock-timer': return t('Automatic lock', 'Automatische Sperre');
    default: return providers[row.site!].name;
  }
}

function detail(row: SetupRow, view: OwnerView, vault: VaultStatus | undefined, t: T) {
  const ok = row.state === 'ok';
  switch (row.id) {
    case 'ai-access': return t('No AI is allowed yet.', 'Noch ist keine KI erlaubt.');
    case 'page-recognised': return ok ? t('Recognised', 'Erkannt')
      : t(`bleib couldn’t find the message box in ${names(row.sites, view.language)}.`,
        `bleib hat das Eingabefeld in ${names(row.sites, view.language)} nicht gefunden.`);
    case 'recovery-kit': return ok ? t('Saved', 'Gesichert') : t('Not saved yet', 'Noch nicht gesichert');
    case 'backup-recent': {
      if (row.fix === 'fix-backup-folder') return t('Backup paused. Choose the folder again.', 'Sicherung pausiert. Wähle den Ordner noch einmal.');
      const last = vault?.backupAt ? formatDate(vault.backupAt, view.language) : undefined;
      return last ? t(`Last backup ${last}`, `Letzte Sicherung ${last}`) : t('No backup yet', 'Noch keine Sicherung');
    }
    // What locks bleib today, and on a warning what that leaves open.
    case 'lock-timer': return row.lock && (ok ? lockSummary(row.lock, t) : `${lockSummary(row.lock, t)}. ${lockWarning(row.lock, t)}`);
    default: return ok ? t('Allowed', 'Erlaubt') : row.fix === 'reconnect-ai' ? t('Disconnected', 'Getrennt') : t('Paused', 'Pausiert');
  }
}

// Each warn row's button does the fix itself where it can, and otherwise opens the pane or sheet where it is done.
function fixControl(row: SetupRow, view: OwnerView, vault: VaultStatus | undefined, open: Open, t: T) {
  const fix = row.state === 'suggest' ? t('Set Up…', 'Einrichten …') : t('Fix…', 'Beheben …');
  const done = () => view.reload();
  switch (row.fix) {
    case 'allow-ai': {
      const site = row.site;
      if (!site) return button(fix, () => open('chatAccess'));
      // The permission prompt needs the click itself, so it is requested before anything else is awaited.
      return button(fix, async () => {
        if (await requestSite(site)) await send({ action: 'consent-accept', site });
        await done();
      });
    }
    // Reconnect is the fix itself, named as the AIs list names it.
    case 'reconnect-ai': return button(t('Reconnect', 'Erneut verbinden'), async () => {
      const result = await send({ action: 'consent-accept', site: row.site });
      if (result.state === 'consent_granted') await done();
      else view.report(result);
    });
    case 'resume-ai': return button(fix, async () => {
      const result = await send({ action: 'consent-accept', site: row.site });
      if (result.state === 'consent_granted') await done();
      else view.report(result);
    });
    // Journey loop 4 P2-17: a report anyone can email, copied on the device, never a GitHub page.
    case 'report-page': return button(reportCopy(view.language).open, async () => {
      const opened = await ownerMessage({ action: 'open-report', sites: row.sites ?? [] });
      if (opened.state !== 'opened') view.report(opened);
    });
    case 'save-recovery-kit': return vault ? button(fix, () => protectWallet(view, vault)) : undefined;
    case 'back-up-now': return vault && (!vault.backupAt || !vault.kitSaved)
      ? button(fix, () => protectWallet(view, vault)) : button(fix, () => open('backup'));
    case 'fix-backup-folder': return button(fix, () => open('backup'));
    // Lock Automatically and the device switch live in Passkey & Passphrase; a browser without an idle signal has no fix.
    case 'lock-settings': return row.lock?.deviceSignal === false && row.lock.after !== 'never' ? undefined : button(fix, () => open('unlockMethods'));
  }
}

export async function setupCheckPane(view: OwnerView, vault: VaultStatus | undefined, open: Open): Promise<HTMLElement[]> {
  const t: T = (en, de) => words(view.language, en, de);
  const rows = await readSetupCheck();
  if (!rows) {
    return [formGroup('', [[textPair(t('This setting didn’t load. Try again.', 'Diese Einstellung wurde nicht geladen. Versuch es noch einmal.')),
      button(t('Try Again', 'Erneut versuchen'), () => view.reload())]])];
  }
  const states = { ok: t('Done', 'Erledigt'), warn: t('Needs attention', 'Braucht Aufmerksamkeit'), suggest: t('Suggested', 'Empfohlen') };
  const groups = [
    { title: t('AIs', 'KIs'), ids: (row: SetupRow) => row.id.startsWith('ai') || row.id === 'page-recognised' },
    { title: t('Backup and recovery', 'Sicherung und Wiederherstellung'), ids: (row: SetupRow) => row.id === 'recovery-kit' || row.id === 'backup-recent' },
    { title: t('Locking', 'Sperren'), ids: (row: SetupRow) => row.id === 'lock-timer' },
  ];
  const lists = groups.flatMap(group => {
    const members = rows.filter(group.ids);
    if (!members.length) return [];
    const list = listRows();
    for (const row of members) {
      const ok = row.state === 'ok';
      // The lock row names a setting, so even when it passes it opens Lock Automatically (rule 9).
      const change = row.id === 'lock-timer' ? button(t('Change…', 'Ändern …'), () => open('unlockMethods')) : undefined;
      const item = checkRow(row.state === 'suggest' ? 'suggest' : ok, states[row.state], title(row, t), detail(row, view, vault, t),
        ok ? change : fixControl(row, view, vault, open, t));
      item.dataset.checkId = row.id;
      list.append(item);
    }
    return [rowList(group.title, list)];
  });
  // Claims only with evidence (decision 11): the one summary line appears only when every check passed.
  const summary = rows.every(row => row.state === 'ok')
    ? [groupFooter(t('Everything’s set up.', 'Alles ist eingerichtet.'))] : [];
  return [...summary, ...lists];
}
