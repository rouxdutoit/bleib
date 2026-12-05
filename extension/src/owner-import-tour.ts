import { permissionExplanation, requestSite } from './provider-consent';
import { providerCopy } from './copy';
import { importPrompt, parseProviderReply } from '../../wallet/src/provider-reply';
import { revealImport } from './import-review-reveal';
import { keepMemoryOn, possessive, switchingOffMemory, switchOffMemory } from './import-reveal-copy';
import { importDialog } from './owner-import';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { autoReadReply, providers, sites, type Site } from './providers';
import { absorbRun, begin, clearChecklist, emptyMemoryKey, imported, memoryOffers, nothingAnywhere, pendingSite, readChecklist as readStored, returned, startChecklist,
  storeChecklist as storeStored, tourKey, type Checklist, type MemoryChoices } from './import-checklist';
import { copyAnswerLine, importStatus, rowState, running, stalled, type EmptyState, type LiveRun } from './import-progress';
import { importInterruption, type ImportInterruption } from './import-interruption';
import { memoryOffLine, pauseAdvice } from './memory-guide';
import { practiceTask } from './practice-task';
import { setupActions, setupStep, type VaultStatus } from './vault-onboarding';
import { feedbackPreviewLabel, openFeedbackPreview } from './owner-chat-feedback';
import { protectWallet } from './owner-protection';
import { actions, button, element, link, quietButton, setLines } from './ui/elements';
import { alert, fieldError, input } from './ui/forms';
import { confirmDiscard, requestDialogClose } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, textPair } from './ui/layout';
import { drawTick } from './ui/icons';
import { complete, completeButton } from './ui/button-state';
import { allowedSites, askAccess } from './import-access';
import { clipboardImportAccess, copiedImportList, releaseImportClipboard } from './import-clipboard';


const translate = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
// The paste keys as this keyboard labels them: ⌘V on a Mac, Ctrl+V elsewhere (Strg+V in German).
const pasteKeys = (language: 'en' | 'de') => /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘V' : language === 'de' ? 'Strg+V' : 'Ctrl+V';
export const tourMessage = (action: string, values: Record<string, unknown> = {}) => ownerMessage({ action: 'tour-' + action, ...values });
const importedKey = 'importedProvidersV1';
const pinnedKey = 'pinCoachSeenV1';

const readChecklist = () => readStored(localStorage, sites);
const storeChecklist = (checklist: Checklist) => { storeStored(localStorage, checklist); };


// "Bring your memories", as System Settings → Internet Accounts lists accounts and Setup Assistant ends a privacy step
// (founder). Screen 1 chooses and signs in: one tile per AI with its mark, its name and its account line ("Signed
// In" or "Sign In…"); unticking dims the tile. The privacy line sits above the buttons with "How bleib handles your
// data…". Continue asks every AI chosen by itself. Screen 2 (the same sheet once the run starts) shows each AI's progress
// live while bleib asks, and becomes the summary that waits once the run is over (findings 1, 6, 24).
export function importPicker(view: OwnerView, mount?: HTMLElement, skip?: (opened: boolean) => void | Promise<void>, next = false) {
  if (!mount && view.stage.querySelector('dialog.import-checklist-dialog[open]')) return;
  const t = translate(view);
  const title = t('Bring your memories', 'Erinnerungen mitnehmen');
  let existing = readChecklist();
  if (existing?.active && next) {
    existing = returned(existing);
    storeChecklist(existing);
  }
  const body = (close: () => void) => existing ? progressSheet(view, existing, close) : choiceSheet(view, close, mount, skip);
  if (mount) {
    const picker = body(() => {});
    // In Setup Assistant the privacy line sits with the buttons, so the list keeps the step's room.
    const footer = element('div', '', 'setup-footer-stack');
    footer.append(...(picker.notice ? [picker.notice] : []), setupActions(picker.primary, picker.after));
    setupStep(mount, title, picker.body, footer);
  } else dialog(view, title, shell => {
    shell.classList.add('import-checklist-dialog');
    const picker = body(() => shell.close());
    return { body: picker.body, primary: picker.primary, cancel: picker.after, initialFocus: 'title' };
  }, view.copy.close);
}

type Sheet = { body: HTMLElement[]; primary: HTMLButtonElement; after: HTMLButtonElement; notice?: HTMLElement };

// How long Continue may wait for the run to start before it says why (a browser prompt left unanswered, or an AI that
// didn't open), with Try Again in its place. Never a silent wait.
const startPatience = 10_000;
type Attempt = { current(): boolean; stage: 'access' | 'start' };

// Continue: the tap is the consent for every AI chosen (the sheet says bleib sends one question to each), so the
// background turns Chat Access on for each and asks the first one; the sheet becomes the run's progress.
// A newer tap (Try Again) replaces this one: once it isn't `current`, it starts nothing.
async function startRun(view: OwnerView, checklist: Checklist, granted: Promise<boolean>, close: () => void,
  consent: (site: Site) => void, output: HTMLElement, skip?: (opened: boolean) => void | Promise<void>, attempt?: Attempt) {
  const site = pendingSite(checklist);
  if (!site) return;
  await granted;
  if (attempt && !attempt.current()) return;
  if (attempt) attempt.stage = 'start';
  // The AIs still to come after this one, in the order chosen, so the run goes straight on to each.
  const queue = checklist.selected.filter(item => item !== site && checklist.done[item] === undefined && !checklist.skipped.includes(item));
  const result = await tourMessage('start', { site, language: view.language, checklist: true, queue });
  if (attempt && !attempt.current()) return;
  if (result.state !== 'opened') void releaseImportClipboard();
  if (result.state === 'consent_required') { consent(site); return; }
  if (result.state !== 'opened') { view.report(result, output); return; }
  // The checklist starts once the worker opens the first draft.
  storeChecklist(begin(checklist, site));
  history.replaceState(null, '', '#import-run');
  close();
  if (skip) await skip(true);
  else importPicker(view);
}

// Runs one Continue and, when the run hasn't started after `startPatience`, says why on the sheet and turns the primary
// into Try Again, which starts a fresh attempt (and a fresh browser prompt where one is needed).
function watchedStart(view: OwnerView, primary: HTMLButtonElement, output: HTMLElement) {
  const t = translate(view);
  let latest = 0;
  // `missing`: the AIs the browser is asked to allow; `first`: the AI the run opens first.
  return async (missing: readonly Site[], first: Site, begin: (attempt: Attempt) => Promise<void>, label: string) => {
    const mine = ++latest;
    const attempt: Attempt = { current: () => mine === latest, stage: 'access' };
    output.replaceChildren();
    const started = begin(attempt).then(() => true);
    const waited = new Promise<false>(resolve => setTimeout(() => resolve(false), startPatience));
    if (await Promise.race([started, waited]) || !attempt.current() || !primary.isConnected) {
      if (attempt.current()) primary.textContent = label;
      return;
    }
    const names = new Intl.ListFormat(view.language).format(missing.map(site => providers[site].name));
    const name = providers[first].name;
    setLines(output, attempt.stage === 'access'
      ? t(`Your browser hasn’t allowed bleib in ${names} yet.`, `Dein Browser hat bleib in ${names} noch nicht erlaubt.`)
      : t(`${name} didn’t open.`, `${name} hat sich nicht geöffnet.`));
    primary.textContent = t('Try Again', 'Noch einmal versuchen');
  };
}

// Screen 1: a selectable tile per AI, as Setup Assistant offers its choices side by side: the AI's mark, its name and its
// account line ("Signed In" or Sign In…), with a check badge while chosen. A tap anywhere on the tile toggles it.
function choiceSheet(view: OwnerView, close: () => void, mount?: HTMLElement, skip?: (opened: boolean) => void | Promise<void>): Sheet {
  const t = translate(view);
  const rows = listRows();
  rows.classList.add('import-checklist', 'import-tiles');
  const output = alert();
  const intro = element('p', mount ? t('Choose the AIs you use.', 'Wähle die KIs, die du nutzt.') :
    t('Choose the AIs you use. bleib asks each one what it remembers about you.',
      'Wähle die KIs, die du nutzt. bleib fragt jede, was sie über dich weiß.'));
  const selection = new Map<Site, HTMLInputElement>();
  const signedIn: Partial<Record<Site, boolean>> = {};
  const statuses = new Map<Site, HTMLElement>();
  const after = button(t('Not Now', 'Nicht jetzt'), async () => {
    clearChecklist(localStorage);
    close();
    if (mount) await skip?.(false);
  });
  after.classList.add('plain');
  // Continue goes once at least one ticked AI can be asked: signed in, or not seen signed out in this browser.
  const ready = () => [...selection].some(([site, box]) => box.checked && signedIn[site] !== false);
  for (const site of sites) {
    const row = element('li', '', 'import-checklist-row import-tile');
    const control = input('', 'checkbox');
    control.checked = true;
    control.classList.add('import-tile-box');
    selection.set(site, control);
    const choice = element('label', '', 'import-tile-choice');
    const badge = element('span', '', 'import-tile-badge done');
    badge.setAttribute('aria-hidden', 'true');
    badge.append(drawTick());
    const logo = providerIcon(site);
    logo.classList.add('import-tile-logo');
    choice.append(control, badge, logo, element('strong', providers[site].name, 'import-tile-name'));
    const status = element('span', '', 'import-account');
    statuses.set(site, status);
    row.append(choice, status);
    control.addEventListener('change', () => {
      row.classList.toggle('unchosen', !control.checked);
      primary.disabled = !ready();
    });
    rows.append(row);
  }
  const consent = (site: Site) => {
    intro.textContent = FIXTURE_ORIGIN
      ? [providerCopy(view.language).consentRead, providerCopy(view.language).consentLocal].join(' ')
      : permissionExplanation(site, view.language);
    const allowAccess = button(t('Allow Chat Access', 'Zugriff auf Chats erlauben'), async () => {
      const granted = requestSite(site);
      await startRun(view, startChecklist(sites.filter(item => selection.get(item)?.checked && signedIn[item] !== false)), granted, close, consent, output, mount ? skip : undefined);
    }, true);
    primary.replaceWith(allowAccess);
  };
  const allowed = new Set<Site>();
  const primary = button(t('Continue', 'Weiter'), async () => {
    const checklist = startChecklist(sites.filter(site => selection.get(site)?.checked && signedIn[site] !== false));
    const granted = askAccess(checklist.selected, allowed);
    await start(checklist.selected.filter(site => !allowed.has(site)), pendingSite(checklist) ?? checklist.selected[0] ?? 'chatgpt', attempt =>
      startRun(view, checklist, granted, close, consent, output, mount ? skip : undefined, attempt), t('Continue', 'Weiter'));
  }, true);
  const start = watchedStart(view, primary, output);
  const paint = () => {
    void Promise.all([paintAccounts(view, statuses, signedIn), allowedSites(allowed)]).then(() => { primary.disabled = !ready(); });
  };
  watchAccounts(rows, paint);
  paint();
  const notice = privacyNotice(view, () => sites.filter(site => selection.get(site)?.checked && signedIn[site] !== false));
  const extra = mount ? quietButton(feedbackPreviewLabel(view.language), () => openFeedbackPreview(view)) : notice;
  if (mount) {
    extra.classList.add('setup-notification-preview');
    extra.setAttribute('aria-haspopup', 'dialog');
  }
  return { body: [intro, rows, extra, output], primary, after, notice };
}

// Each AI's account as this browser last saw it: "Signed In", or "Sign In…", which opens that AI's own sign-in page in
// its tab; the row turns to Signed In by itself once bleib sees the chat box there.
async function paintAccounts(view: OwnerView, statuses: Map<Site, HTMLElement>, signedIn: Partial<Record<Site, boolean>>) {
  const t = translate(view);
  const stored: Record<string, unknown> = await chrome.storage.session.get(signedInKey).catch(() => ({}));
  const seen = stored[signedInKey] as Partial<Record<Site, boolean>> | undefined;
  for (const [site, status] of statuses) {
    signedIn[site] = seen?.[site];
    if (seen?.[site] === true) { status.replaceChildren(element('span', t('Signed In', 'Angemeldet'), 'secondary')); continue; }
    // Not seen in this browser yet: no line, since bleib doesn't know (real-site run, 0.9.11: a fresh install showed
    // Sign In… for AIs the person was signed in to). The run itself says so if that AI turns out signed out.
    if (seen?.[site] !== false) { status.replaceChildren(); continue; }
    const signIn = button(t('Sign In…', 'Anmelden …'), async () => { await tourMessage('sign-in', { site }); });
    signIn.classList.add('small');
    signIn.setAttribute('aria-label', t(`Sign in to ${providers[site].name}`, `Bei ${providers[site].name} anmelden`));
    status.replaceChildren(signIn);
  }
}

// Repaints while the sheet is open: the accounts this browser sees, and the run the background keeps.
function watchAccounts(root: HTMLElement, paint: () => void, keys = [signedInKey]) {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (!root.isConnected) { chrome.storage.onChanged.removeListener(listener); return; }
    if (area === 'session' && keys.some(key => changes[key])) paint();
  };
  chrome.storage.onChanged.addListener(listener);
}

async function readRun(): Promise<LiveRun | undefined> {
  const stored: Record<string, unknown> = await chrome.storage.session.get(tourKey).catch(() => ({}));
  return stored[tourKey] as LiveRun | undefined;
}

// Screen 2: each AI's row says what is happening, live (findings 1, 6): its account line before anything runs, "Opening…"
// and "Reading…" only while bleib does that, then what it found. A step that hasn't started within 10 s says so with
// Try Again. Once the run is over it is the summary, which waits for Done: what each AI kept,
// whose memory is off, Switch Off where it is still on, and Try It where practice waits.
function progressSheet(view: OwnerView, checklist: Checklist, close: () => void): Sheet {
  const t = translate(view);
  const rows = listRows();
  rows.classList.add('import-checklist');
  const output = alert();
  const problem = alert();
  const intro = element('p', '');
  const notice = element('p', '');
  notice.setAttribute('role', 'status');
  const cells = new Map<Site, { row: HTMLElement; state: HTMLElement; copy: HTMLElement; trailing: HTMLElement }>();
  const statuses = new Map<Site, HTMLElement>();
  const signedIn: Partial<Record<Site, boolean>> = {};
  for (const site of sites) {
    const row = element('li', '', 'import-checklist-row');
    const cell = { row, state: element('span', '', 'import-checklist-state done'), copy: textPair(providers[site].name), trailing: element('span', '', 'import-checklist-trailing') };
    row.append(cell.state, providerIcon(site), cell.copy, cell.trailing);
    cells.set(site, cell);
    rows.append(row);
  }
  let run: LiveRun | undefined;
  let choices: MemoryChoices = {};
  let empty: Partial<Record<Site, EmptyState>> = {};
  let finished = false;
  let paintedRunning = false;
  let continuing = false;
  const practice = () => Boolean(run && ['example', 'practice'].includes(run.stage) && (run.expires ?? Infinity) > Date.now());
  const finish = async () => {
    finished = true;
    clearChecklist(localStorage);
    await chrome.storage.local.remove(emptyMemoryKey).catch(() => {});
    if (run && ['example', 'practice', 'done'].includes(run.stage)) await tourMessage('finish');
    close();
    if (nothingAnywhere(checklist) && !sites.some(site => empty[site] === 'on') &&
      (await ownerMessage({ action: 'protection-after-import' })).state === 'tip') {
      const status = await ownerMessage({ action: 'vault-status' });
      if (status.state === 'owner_ok') protectWallet(view, status.value as VaultStatus);
    } else await finishTour(view);
  };
  const primary = button('', async () => {
    const now = Date.now();
    const interruption = importInterruption(run, now);
    if (interruption) { await continueRun(interruption); return; }
    if (stalled(run, now)) { view.report(await tourMessage('retry'), output); return; }
    if (pendingSite(checklist) && !running(run, now)) {
      const site = pendingSite(checklist)!;
      const granted = askAccess([site], allowed);
      await start([site], site, attempt => startRun(view, checklist, granted, close, () => void tourMessage('sign-in', { site }), output, undefined, attempt),
        t('Continue', 'Weiter'));
      return;
    }
    // Try It brings the practice forward; after it the same button is Done and ends the run (0.9.11 click budget: Done
    // used to bring the practice forward again, so the summary never closed while practice waited).
    if (practice() && !after.hidden) { await tourMessage('practice'); after.hidden = true; paintFooter(); return; }
    await finish();
  }, true);
  async function continueRun(interruption: ImportInterruption) {
    if (continuing || !run) return;
    continuing = true;
    primary.disabled = true;
    output.replaceChildren();
    try {
      if (interruption !== 'locked') await askAccess([run.site], allowed);
      await tourMessage('owner');
      const result = await tourMessage(interruption === 'locked' ? 'resume' : 'retry');
      if (result.state === 'opened') {
        carryOnTo(result.value);
        if (result.value === 'next-reveal' || result.value === 'import-done') close();
      } else if (result.state !== 'owner_ok') view.report(result, output);
      await refresh();
    } finally { continuing = false; primary.disabled = false; }
  }
  // Its words (Continue, Try It in …, Done) come from the run, which the sheet reads after it opens. Until then the
  // button waits hidden, so the sheet never shows a default button without a name, or one Return could press before
  // bleib knows what it does (axe caught the summary's primary empty as the last reveal handed over).
  primary.hidden = true;
  const after = button(t('Not Now', 'Nicht jetzt'), async () => {
    if (running(run, Date.now()) || importInterruption(run, Date.now())) { close(); return; }
    await finish();
  });
  const allowed = new Set<Site>();
  const start = watchedStart(view, primary, output);
  after.classList.add('plain');
  const switchOff = (site: Site) => {
    const report = alert();
    // One tap: bleib switches that AI's memory off itself on its settings page and confirms it there.
    const control = button(switchOffMemory(view.language, providers[site].name), async () => {
      const result = await ownerMessage({ action: 'memory-switch-off', site });
      if (result.state !== 'opened') view.report(result, report);
    });
    control.classList.add('small');
    return [control, report];
  };
  const skipCurrent = button(t('Skip This AI', 'Diese KI überspringen'), async () => {
    const result = await tourMessage('skip', { next: true });
    if (result.state === 'opened') await refresh();
    else view.report(result, output);
  });
  skipCurrent.classList.add('small');
  const paintFooter = () => {
    const now = Date.now();
    const live = running(run, now);
    const waiting = pendingSite(checklist);
    const status = importStatus(view.language, run, now);
    if (notice.textContent !== (status.notice ?? '')) notice.textContent = status.notice ?? '';
    notice.hidden = !status.notice;
    intro.hidden = Boolean(status.notice);
    const name = run ? providers[run.site].name : '';
    problem.replaceChildren(...(stalled(run, now) ? [element('span', t(`${name} didn’t open.`, `${name} hat sich nicht geöffnet.`))] : []));
    primary.textContent = status.action ?? (stalled(run, now) ? t('Try Again', 'Noch einmal versuchen') : live || waiting ? t('Continue', 'Weiter')
      : practice() && !after.hidden ? t(`Try It in ${name}`, `In ${name} ausprobieren`) : t('Done', 'Fertig'));
    primary.hidden = live && !stalled(run, now);
    after.textContent = live || status.action ? view.copy.close : practice() ? t('Done', 'Fertig') : t('Not Now', 'Nicht jetzt');
    after.hidden = !status.action && !live && !waiting && !(practice() && primary.textContent !== t('Done', 'Fertig'));
    const allSkipped = checklist.selected.every(site => checklist.skipped.includes(site));
    intro.textContent = live || waiting ? t('bleib asks each AI in turn.', 'bleib fragt jede KI der Reihe nach.')
      : allSkipped ? t('No memories were imported.', 'Es wurden keine Erinnerungen importiert.')
      : nothingAnywhere(checklist) ? t('Your AIs remember nothing about you.', 'Deine KIs wissen nichts über dich.')
      : t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.');
  };
  const paint = () => {
    const now = Date.now();
    paintedRunning = running(run, now);
    for (const [site, cell] of cells) {
      const state = rowState(view.language, site, checklist, run, now, choices, empty);
      cell.state.replaceChildren(...(state.done ? [drawTick()] : []));
      const offers = memoryOffers(checklist, choices, sites).includes(site) || empty[site] === 'on' && checklist.empty?.includes(site);
      const copy = textPair(providers[site].name, state.text);
      cell.copy.replaceWith(copy);
      cell.copy = copy;
      if (state.account) {
        // Before anything runs, the row says how this browser last saw the AI's account.
        const status = element('span', '', 'import-account');
        statuses.set(site, status);
        cell.trailing.replaceChildren(status);
      } else {
        statuses.delete(site);
        const active = run?.site === site && running(run, now);
        cell.trailing.replaceChildren(...(active ? [skipCurrent] : offers && !running(run, now) ? switchOff(site) : []));
      }
    }
    if (statuses.size) void paintAccounts(view, statuses, signedIn);
    void allowedSites(allowed);
    paintFooter();
  };
  const refresh = async () => {
    run = await readRun();
    const stored: Record<string, unknown> = await chrome.storage.local.get(emptyMemoryKey).catch(() => ({}));
    empty = (stored[emptyMemoryKey] ?? {}) as Partial<Record<Site, EmptyState>>;
    const result = await tourMessage('memory-choices');
    // Finishing removes the run and triggers this watcher; its old sheet must not restore the cleared checklist.
    if (finished) return;
    choices = (result.state === 'owner_ok' ? result.value : {}) as MemoryChoices;
    checklist = absorbRun(readChecklist() ?? checklist, run?.steps);
    storeChecklist(checklist);
    if (rows.isConnected || !cells.size) paint();
  };
  watchAccounts(rows, () => void refresh(), [tourKey, signedInKey]);
  // The 10 s without a start is a moment, not a change in storage: the sheet looks again each second while bleib asks.
  // Expiry changes no storage: repaint once after the last live frame as well, so Reading and Close cannot linger.
  const clock = setInterval(() => { if (!rows.isConnected) clearInterval(clock); else if (running(run, Date.now()) || paintedRunning) paint(); }, 1000);
  void refresh();
  return { body: [intro, notice, rows, problem, output], primary, after };
}

// The AI's tab closed mid-import: the sheet shows where it stands, and Continue opens that AI again.
export function importPaused(view: OwnerView) {
  const checklist = readChecklist();
  if (checklist?.active) storeChecklist({ ...checklist, active: undefined });
  importPicker(view);
}

const signedInKey = 'aiSignedInV1';
const mac = () => /Mac/u.test(navigator.platform);

// Setup Assistant's privacy line above the buttons: what goes where, in one sentence, and the plain-words sheet.
function privacyNotice(view: OwnerView, selected: () => Site[]) {
  const t = translate(view);
  const notice = element('div', '', 'import-privacy');
  const glyph = ownerIcon('lock');
  glyph.setAttribute('aria-hidden', 'true');
  const line = element('p', mac()
    ? t('bleib sends one question to each AI you choose and keeps what you choose from the answers, encrypted on this Mac. Nothing goes to bleib.',
      'bleib stellt jeder KI, die du wählst, eine Frage und speichert, was du aus den Antworten behältst, verschlüsselt auf diesem Mac. Nichts geht an bleib.')
    : t('bleib sends one question to each AI you choose and keeps what you choose from the answers, encrypted on this computer. Nothing goes to bleib.',
      'bleib stellt jeder KI, die du wählst, eine Frage und speichert, was du aus den Antworten behältst, verschlüsselt auf diesem Computer. Nichts geht an bleib.'), 'secondary');
  // A link in the sentence's style, as Setup Assistant's "See how your data is managed…".
  const more = element('a', t('How bleib handles your data…', 'So geht bleib mit deinen Daten um …'), 'import-privacy-link');
  more.href = '#';
  more.addEventListener('click', event => { event.preventDefault(); dataSheet(view, selected()); });
  const text = element('div', '', 'import-privacy-text');
  text.append(line, more);
  notice.append(glyph, text);
  return notice;
}

// The plain-words sheet behind the privacy line: what is sent, to whom, what is kept and where, and the fallback.
function readDisclosure(view: OwnerView, selected: Site[]) {
  const t = translate(view);
  const automatic = t('bleib checks for its question in that chat and reads only the list in the reply.',
    'bleib prüft, ob seine Frage in diesem Chat steht, und liest nur die Liste in der Antwort darauf.');
  const copyOnly = selected.filter(site => !autoReadReply[site]);
  if (!copyOnly.length) return automatic;
  if (copyOnly.length === selected.length) return t('bleib reads only what you copy.', 'bleib liest nur, was du kopierst.');
  const names = new Intl.ListFormat(view.language).format(copyOnly.map(site => providers[site].name));
  return t(`For the other AIs, ${automatic} For ${names}, bleib reads only what you copy.`,
    `Bei den anderen KIs prüft bleib, ob seine Frage im Chat steht, und liest nur die Liste in der Antwort darauf. Bei ${names} liest bleib nur, was du kopierst.`);
}

function dataSheet(view: OwnerView, selected: Site[]) {
  const t = translate(view);
  const place = mac() ? t('this Mac', 'diesem Mac') : t('this computer', 'diesem Computer');
  dialog(view, t('How bleib handles your data', 'So geht bleib mit deinen Daten um'), () => {
    const items = [
      [t('What is sent', 'Was gesendet wird'), t('One question, bleib’s import prompt, in a new chat with each AI you choose. bleib sends it for you from your own account once you choose Continue.',
        'Eine Frage, die Import-Anfrage von bleib, in einem neuen Chat mit jeder KI, die du wählst. bleib sendet sie für dich aus deinem eigenen Konto, sobald du „Weiter“ wählst.')],
      [t('To whom', 'An wen'), t('Only to that AI. Nothing goes to bleib or anyone else.', 'Nur an diese KI. Nichts geht an bleib oder an andere.')],
      [t('What bleib reads', 'Was bleib liest'), readDisclosure(view, selected)],
      [t('What is kept, and where', 'Was gespeichert wird und wo'), t(`Only the lines you keep in the review, encrypted in this browser on ${place}.`,
        `Nur die Zeilen, die du in der Übersicht behältst, verschlüsselt in diesem Browser auf ${place}.`)],
      [t('If bleib can’t read the answer', 'Wenn bleib die Antwort nicht lesen kann'), t('You copy the answer and paste it into bleib; the same review follows.',
        'Du kopierst die Antwort und fügst sie in bleib ein; danach folgt dieselbe Übersicht.')],
    ];
    const list = element('dl', '', 'data-plain');
    for (const [term, detail] of items) list.append(element('dt', term), element('dd', detail));
    return [list, link(t('Privacy at bleib.dev', 'Datenschutz auf bleib.dev'), view.language === 'de' ? 'https://bleib.dev/de/datenschutz' : 'https://bleib.dev/privacy', true)];
  }, view.language === 'de' ? 'Fertig' : 'Done');
}

// The run's next sheet in this window: the next reveal, or the summary.
function carryOnTo(value: unknown) {
  if (value === 'next-reveal') location.hash = 'import-reply';
  else if (value === 'import-done' || value === 'import-run') location.hash = value;
}

// Practice happens in the last AI the run asks (the background's choice too), so its task is checked there.
function practiceSite(fallback: Site) {
  const checklist = readChecklist();
  return [...checklist?.selected ?? []].reverse().find(item => !checklist?.skipped.includes(item)) ?? fallback;
}

// What the AI's settings page reported for the reveal's Switch Off, from the run in session storage; nothing once the
// sheet is gone.
function switchOutcome(site: Site, shell: HTMLDialogElement) {
  return new Promise<string | undefined>(resolve => {
    const done = (value: string | undefined) => { chrome.storage.onChanged.removeListener(listener); resolve(value); };
    const check = (value: unknown) => {
      const switched = (value as { switched?: { site: Site; outcome: string } } | undefined)?.switched;
      if (!shell.isConnected) done(undefined);
      else if (switched?.site === site) done(switched.outcome);
    };
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes[tourKey]) check(changes[tourKey].newValue);
      else if (!shell.isConnected) done(undefined);
    };
    chrome.storage.onChanged.addListener(listener);
    void readRun().then(check);
  });
}

// The reveal of the AI whose turn it is. The run keeps its answer until the person decides there, so a window drawn
// again in the meantime (a save made elsewhere, shown as the window comes forward) or reloaded opens the same reveal:
// `resume` is that check on every drawing, which leaves the window's route alone when no reveal waits.
export async function importAnswer(view: OwnerView, leave: () => void, resume = false) {
  const state = await tourMessage('owner');
  const value = state.value as { site: Site; stage: string; answer?: string; interruption?: ImportInterruption } | undefined;
  if (state.state === 'owner_ok' && value?.interruption && view.stage.isConnected) { importPicker(view); return; }
  if (state.state !== 'owner_ok' || value?.stage !== 'review') { if (!resume) leave(); return; }
  // A newer drawing of the window has replaced this one, and opens the reveal itself; one reveal shows at a time.
  if (!view.stage.isConnected || document.querySelector('dialog.import-review-sheet[open]')) return;
  const { site } = value;
  const copyOnly = !autoReadReply[site];
  const answer = copyOnly ? undefined : value.answer;
  // The tour moves between the AIs chosen at Start by itself, so the checklist learns which one is open here.
  const started = readChecklist();
  if (started && started.active !== site) storeChecklist(begin(started, site));
  let takeAnswer: (() => void) | undefined;
  const t = translate(view);
  const name = providers[site].name;
  const providerKey = importedKey + ':' + site;
  const previouslyImported = localStorage.getItem(providerKey) !== null;
  const sheet = dialog(view, t(`From ${name}`, `Von ${name}`), shell => {
    const output = alert();
    // Where the sheet reports: its own alert, then the reveal's once the sheet has become the reveal.
    let report: HTMLElement = output;
    // The paste box is there at once, borderless, with the paste keys (the hosted app's paste step); focus waits in it.
    const reply = element('textarea', '', 'paste-field');
    reply.rows = 6;
    reply.spellcheck = false;
    reply.autofocus = true;
    reply.placeholder = t(`Paste ${name}’s answer here`, `Füge hier die Antwort von ${name} ein`);
    reply.setAttribute('aria-label', t(`${name}’s answer`, `Antwort von ${name}`));
    const keys = element('span', pasteKeys(view.language), 'paste-keys');
    keys.id = `paste-keys-${crypto.randomUUID()}`;
    reply.setAttribute('aria-describedby', keys.id);
    const box = element('div', '', 'paste-box');
    box.append(reply, keys);
    const problem = fieldError(reply);
    let continueTour = false;
    let revealing = false;
    let saving = false;
    let saved = false;
    let discardAlert: HTMLDialogElement | undefined;
    shell.addEventListener('cancel', event => {
      if (saving) { event.preventDefault(); return; }
      if (!reply.value.trim()) return;
      event.preventDefault();
      if (discardAlert?.open) return;
      discardAlert = confirmDiscard(shell, {
        title: t('Discard this import?', 'Diesen Import verwerfen?'),
        detail: t('The answer hasn’t been saved to your bleib.', 'Die Antwort wurde noch nicht in deinem bleib gespeichert.'),
        keep: t('Keep Reviewing', 'Weiter prüfen'),
        discard: t('Discard', 'Verwerfen'),
      }, () => shell.close());
    });
    // A paste, in the box or anywhere in the open sheet, reviews the answer at once, with no permission needed.
    shell.addEventListener('paste', event => {
      const text = event.clipboardData?.getData('text/plain');
      if (!event.isTrusted || revealing || !text?.trim()) return;
      event.preventDefault();
      reply.value = text;
      check.disabled = false;
      void checkAnswer();
    });
    const canReadClipboard = () => shell.open && shell.isConnected && document.hasFocus() && !revealing && !checking && !reply.value.trim();
    let triedOnReturn = false;
    const returned = () => {
      if (!document.hasFocus()) { triedOnReturn = false; return; }
      if (!shell.open || revealing) return;
      reply.focus();
      if (!copyOnly || triedOnReturn || !canReadClipboard()) return;
      triedOnReturn = true;
      void copiedImportList(site, view.language)
        .then(list => list && canReadClipboard() ? reviewCopied(list) : undefined)
        .catch(() => {});
    };
    const left = () => { triedOnReturn = false; };
    addEventListener('blur', left);
    addEventListener('focus', returned);
    document.addEventListener('visibilitychange', returned);
    shell.addEventListener('close', () => {
      removeEventListener('focus', returned);
      removeEventListener('blur', left);
      document.removeEventListener('visibilitychange', returned);
    }, { once: true });
    // The next step is switching off this AI's memory: one tap saves what is ticked, and bleib switches it off on that AI's
    // own settings page, in front, then comes back here to say what happened (findings 10, 24). Not Now saves too and carries the run on to the next
    // reveal; it never ends it.
    const footerFor = (contents: string[]) => (settle: () => Promise<boolean>): [HTMLButtonElement, HTMLButtonElement] => {
      const move = (later: boolean) => async () => {
        if (later && saved) {
          const result = await tourMessage('continue', { off: false });
          if (result.state === 'opened') carryOn(result.value);
          else view.report(result, report);
          return;
        }
        if (saving) return;
        saving = true;
        try {
          if (!await settle()) return;
          saved = true;
        } finally { saving = false; }
        // Practice uses a task from what the person kept, one bleib can add to.
        await tourMessage('example-type', { example: await practiceTask(contents, view.language, practiceSite(site)) });
        const result = await tourMessage('memory', later ? { later } : {});
        if (result.state !== 'opened') { view.report(result, report); return; }
        if (result.value === 'switching') await switching(notNow, switchOff);
        else carryOn(result.value);
      };
      const notNow = button(keepMemoryOn(view.language, name), move(true));
      notNow.classList.add('plain');
      const switchOff = button(switchOffMemory(view.language, name), move(false), true);
      return [notNow, switchOff];
    };
    // The next reveal, or the summary, once this sheet has closed (never a timer racing it, loop 3 P2-8). The window's
    // own route opens it, so it lands in the window as it is now, even if it was drawn again behind this sheet.
    const carryOn = (value: unknown) => {
      continueTour = true;
      shell.addEventListener('close', () => carryOnTo(value), { once: true });
      shell.close();
    };
    // bleib switches the memory off on that AI's settings page, brought to the front; meanwhile this sheet says "Switching
    // off ChatGPT's memory…", and once the page has read it off and this window is back, "ChatGPT's memory is off" with a
    // tick, then the next reveal. Where the page didn't let bleib, that page keeps the guide, and this sheet says where to
    // finish.
    async function switching(notNow: HTMLButtonElement, primary: HTMLButtonElement) {
      notNow.disabled = true;
      primary.disabled = true;
      primary.textContent = switchingOffMemory(view.language, name);
      setLines(report, t(`Switching off ${possessive(name)} memory…`, `bleib schaltet das Gedächtnis von ${name} aus …`));
      report.setAttribute('role', 'status');
      const outcome = await switchOutcome(site, shell);
      if (outcome === 'off') {
        report.replaceChildren(memoryOffLine(site, view.language));
        primary.textContent = t('Switched Off', 'Ausgeschaltet');
        await new Promise(resolve => setTimeout(resolve, 1200));
        const result = await tourMessage('next');
        if (result.state === 'opened') carryOn(result.value);
        else view.report(result, report);
        return;
      }
      if (!outcome) return;
      setLines(report, outcome === 'unsafe' && site === 'claude' ? pauseAdvice[view.language]
        : t(`bleib couldn’t switch off ${possessive(name)} memory. Finish it in ${name}.`, `bleib konnte das Gedächtnis von ${name} nicht ausschalten. Mach es in ${name} fertig.`));
      notNow.disabled = false;
    }
    async function review(text: string, jsonOnly = text === answer) {
      // What bleib read from the AI's page is its bleib-import JSON alone; a paste is read in full.
      const { facts, unread } = parseProviderReply(text, view.language, { jsonOnly });
      if (!facts.length) throw new Error('Empty reply');
      reply.value = '';
      problem.clear();
      step.hidden = true;
      output.textContent = '';
      revealing = true;
      const contents = facts.map(item => item.content);
      // The library behind the sheet shows each change at once; when the tour carries on, the background has already sent
      // this window to its next step, which renders the library itself.
      shell.addEventListener('close', () => { if (!continueTour && saved) void view.reload(); }, { once: true });
      const footer = footerFor(contents);
      const shown = await revealImport(view, shell, output, { name, site, facts: contents, groups: facts.map(item => item.group), unread, footer,
        saved(count) {
          if (count) localStorage.setItem(providerKey, 'yes');
          else if (!previouslyImported) localStorage.removeItem(providerKey);
          const checklist = readChecklist();
          // This AI is done either way: what is in bleib from it now, or nothing new (it still offers Switch Off Memory).
          if (checklist) storeChecklist(imported(checklist, site, count));
        } });
      if (shown) report = shown;
      else if (!shell.classList.contains('import-reveal')) { revealing = false; step.hidden = false; }
    }
    // Nothing bleib can read: say what to do, on the field, with the prompt one tap away.
    const copyPrompt = button(t('Copy Prompt', 'Prompt kopieren'), async () => {
      await navigator.clipboard.writeText(importPrompt(site, view.language));
      copyPrompt.textContent = t('Copied', 'Kopiert');
      setTimeout(() => { copyPrompt.textContent = t('Copy Prompt', 'Prompt kopieren'); }, 1500);
    });
    // One review at a time: a paste and Return can land together.
    let checking: Promise<void> | undefined;
    function checkAnswer() {
      checking ??= reviewAnswer().finally(() => { checking = undefined; });
      return checking;
    }
    function reviewCopied(list: string) {
      checking ??= review(list, true).finally(() => { checking = undefined; });
      return checking;
    }
    async function reviewAnswer() {
      try { await review(reply.value); }
      catch (error) {
        const tooLong = error instanceof Error && error.message === 'Import is too large';
        problem.show(tooLong
          ? t(`This answer is too long for bleib. Ask ${name} again with the bleib prompt.`, `Diese Antwort ist zu lang für bleib. Frag ${name} noch einmal mit dem bleib-Prompt.`)
          : t(`This answer isn’t a list bleib can read. Ask ${name} again with the bleib prompt.`, `Diese Antwort ist keine Liste, die bleib lesen kann. Frag ${name} noch einmal mit dem bleib-Prompt.`), copyPrompt);
        reply.focus();
      }
    }
    const check = button(t('Review Memories and Preferences', 'Erinnerungen und Vorlieben prüfen'), checkAnswer, true);
    reply.addEventListener('keydown', event => {
      if (event.isTrusted && !event.isComposing && (event.metaKey || event.ctrlKey) && event.key === 'Enter' && reply.value.trim()) {
        event.preventDefault();
        void checkAnswer();
      }
    });
    // The primary stays dimmed until there is an answer to review, as macOS does.
    check.disabled = true;
    reply.addEventListener('input', () => {
      problem.clear();
      check.disabled = !reply.value.trim();
    });
    const cancel = button(view.copy.cancel, () => requestDialogClose(shell));
    cancel.classList.add('plain');
    shell.addEventListener('close', () => {
      reply.value = '';
      leave();
      // Dismissing an unsaved review leaves this AI's memory setting alone and continues the tour.
      if (!continueTour && !saved) void tourMessage('skip').then(result => carryOnTo(result.value));
    }, { once: true });
    const step = element('div', '', 'paste-step');
    if (copyOnly) {
      const paste = quietButton(t('Paste Answer', 'Antwort einfügen'), async () => {
        try {
          if (!FIREFOX && !await chrome.permissions.request(clipboardImportAccess)) throw new Error('Clipboard access declined');
          if (!canReadClipboard()) return;
          const text = await navigator.clipboard.readText();
          if (!canReadClipboard()) return;
          reply.value = text;
          await checkAnswer();
        } catch {
          if (!shell.open || !shell.isConnected) return;
          setLines(output, t(`Press ${pasteKeys(view.language)} to paste ${name}’s answer.`, `Drück ${pasteKeys(view.language)}, um die Antwort von ${name} einzufügen.`));
          reply.focus();
        }
      });
      step.append(element('p', copyAnswerLine(view.language, site)), paste);
    }
    step.append(box, problem.root);
    // bleib read the answer from the AI's page: it goes straight to the reveal, with no paste step shown.
    if (answer) {
      step.hidden = true;
      takeAnswer = () => { reply.value = answer; void checkAnswer(); };
    }
    if (copyOnly) queueMicrotask(returned);
    return { body: [output, step], primary: check, cancel,
      subtitle: t('Keep what’s right.', 'Behalte, was stimmt.') };
  });
  sheet.classList.add('import-review-sheet');
  takeAnswer?.();
}

// The run is over: the summary sheet says what each AI kept and whose memory is off, and waits for Done;
// where practice waits in the last AI, its primary is Try It.
export async function importDone(view: OwnerView) {
  if (readChecklist()) importPicker(view);
  else await finishTour(view);
}

async function finishTour(view: OwnerView) {
  const t = translate(view);
  const next = () => {};
  if (localStorage.getItem(pinnedKey) || typeof chrome.action.getUserSettings !== 'function') {
    next();
    return;
  }
  const settings = await chrome.action.getUserSettings().catch(() => undefined);
  if (settings?.isOnToolbar !== false) {
    if (settings?.isOnToolbar === true) localStorage.setItem(pinnedKey, 'yes');
    next();
    return;
  }
  dialog(view, t('Pin bleib so it’s one click away', 'Pinne bleib an, damit es nur einen Klick entfernt ist'), shell => {
    const open = () => { localStorage.setItem(pinnedKey, 'yes'); shell.close(); next(); };
    const report = alert();
    const done = completeButton(t('Done', 'Fertig'), t('Pinned', 'Angepinnt'), async () => {
      const result = await chrome.action.getUserSettings().catch(() => undefined);
      if (!result?.isOnToolbar) {
        setLines(report, t('Open Extensions and pin bleib.', 'Öffne „Erweiterungen“ und pinne bleib an.'));
        return;
      }
      localStorage.setItem(pinnedKey, 'yes');
      complete(done);
      actionsNext.hidden = false;
    });
    const glyphs = element('div', '', 'actions');
    glyphs.setAttribute('aria-hidden', 'true');
    glyphs.append(ownerIcon('extension'), ownerIcon('push_pin'));
    const actionsNext = actions(button(t('Continue', 'Weiter'), open));
    actionsNext.hidden = true;
    return [glyphs, element('p', t('Open Extensions in the toolbar and pin bleib.', 'Öffne „Erweiterungen“ in der Symbolleiste und pinne bleib an.')),
      actions(done, button(t('Not Now', 'Nicht jetzt'), open)), report, actionsNext];
  }, view.copy.close);
}

export async function exportReminder(view: OwnerView) {
  const t = translate(view);
  const result = await tourMessage('exports');
  const waiting = result.value as Partial<Record<Site, { arrived?: true }>> | undefined;
  const site = waiting && sites.find(key => waiting[key]);
  if (!site) return [];
  const name = providers[site].name;
  const label = waiting[site]?.arrived ? t(`Your ${name} export is here. Import it?`, `Dein Export von ${name} ist da. Möchtest du ihn importieren?`) :
    t(`Waiting for your ${name} export`, `Dein Export von ${name} steht noch aus`);
  const dismiss = quietButton(t('Dismiss', 'Ausblenden'), async () => {
    await tourMessage('export-dismiss', { site });
    await view.reload();
  });
  const add = button(t('Add Your Export', 'Export hinzufügen'), () => importDialog(view, site, true), Boolean(waiting[site]?.arrived));
  return [notification(label, actions(dismiss, add))];
}
