import { importPrompt, parseProviderReply } from '../../wallet/src/provider-reply';
import { revealImport } from './import-review-reveal';
import { keepMemoryOn, switchOffMemory } from './import-reveal-copy';
import { providerTextAccess } from './provider-consent';
import { importDialog } from './owner-import';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { autoReadReply, providers, sites, type Site } from './providers';
import { absorbRun, begin, clearChecklist, emptyMemoryKey, imported, pendingSite, readChecklist as readStored, returned, startChecklist,
  storeChecklist as storeStored, tourKey, type Checklist, type MemoryChoices } from './import-checklist';
import { copyAnswerLine, importStatus, rowState, running, type EmptyState, type LiveRun } from './import-progress';
import { importInterruption, type ImportInterruption } from './import-interruption';
import { recordImported } from './tip-catalog';
import { actions, button, element, link, quietButton, setLines } from './ui/elements';
import { alert, fieldError, input } from './ui/forms';
import { confirmDiscard, requestDialogClose } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, textPair } from './ui/layout';
import { drawTick } from './ui/icons';
import { clipboardImportAccess, copiedImportList, releaseImportClipboard } from './import-clipboard';


const translate = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
// The paste keys as this keyboard labels them: ⌘V on a Mac, Ctrl+V elsewhere (Strg+V in German).
const pasteKeys = (language: 'en' | 'de') => /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘V' : language === 'de' ? 'Strg+V' : 'Ctrl+V';
export const tourMessage = (action: string, values: Record<string, unknown> = {}) => ownerMessage({ action: 'tour-' + action, ...values });
const importedKey = 'importedProvidersV1';

const readChecklist = () => readStored(localStorage, sites);
const storeChecklist = (checklist: Checklist) => { storeStored(localStorage, checklist); };


// The same picker lives in the empty library and in Review → Import.
export function emptyImport(view: OwnerView, root: HTMLElement, add: HTMLButtonElement) {
  const title = translate(view)('Bring your memories', 'Erinnerungen mitnehmen');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', title);
  const picker = choiceSheet(view, () => {}, true);
  root.replaceChildren(element('h2', title), ...picker.body, actions(add, picker.primary));
}

export function importPicker(view: OwnerView, next = false) {
  if (view.stage.querySelector('dialog.import-checklist-dialog[open]')) return;
  const t = translate(view);
  const title = t('Bring your memories', 'Erinnerungen mitnehmen');
  let existing = readChecklist();
  if (existing?.active && next) {
    existing = returned(existing);
    storeChecklist(existing);
  }
  dialog(view, title, shell => {
    shell.classList.add('import-checklist-dialog');
    const close = () => shell.close();
    const picker = existing ? progressSheet(view, existing, close) : choiceSheet(view, close);
    return { body: picker.body, primary: picker.primary, cancel: picker.after, initialFocus: 'title' };
  }, view.copy.close);
}

type Sheet = { body: HTMLElement[]; primary: HTMLButtonElement; after: HTMLButtonElement; };

// Only the optional copy-only fixture can need clipboard permission. AI origins are granted at install.
async function startRun(view: OwnerView, checklist: Checklist, close: () => void, output: HTMLElement) {
  const site = pendingSite(checklist);
  if (!site) return;
  if (!FIREFOX && checklist.selected.some(item => !autoReadReply[item])) {
    await chrome.permissions.request(clipboardImportAccess).catch(() => false);
  }
  // The AIs still to come after this one, in the order chosen, so the run goes straight on to each.
  const queue = checklist.selected.filter(item => item !== site && checklist.done[item] === undefined && !checklist.skipped.includes(item));
  const result = await tourMessage('start', { site, language: view.language, checklist: true, queue });
  if (result.state !== 'opened') void releaseImportClipboard();
  if (result.state !== 'opened') { view.report(result, output); return; }
  // The checklist starts once the worker opens the first draft.
  storeChecklist(begin(checklist, site));
  history.replaceState(null, '', '#import-run');
  close();
  importPicker(view);
}

// Screen 1: a selectable tile per AI, as Setup Assistant offers its choices side by side: the AI's mark, its name and its
// account line ("Signed In" or Sign In…), with a check badge while chosen. A tap anywhere on the tile toggles it.
function choiceSheet(view: OwnerView, close: () => void, inline = false): Sheet {
  const t = translate(view);
  const rows = listRows();
  rows.classList.add('import-checklist', 'import-tiles');
  const output = alert();
  const intro = element('p', inline ? t('Choose the AIs you use.', 'Wähle die KIs, die du nutzt.') :
    t('Choose the AIs you use. bleib asks each one what it remembers about you.',
      'Wähle die KIs, die du nutzt. bleib fragt jede, was sie über dich weiß.'));
  const selection = new Map<Site, HTMLInputElement>();
  const statuses = new Map<Site, HTMLElement>();
  const after = button(t('Not Now', 'Nicht jetzt'), async () => {
    clearChecklist(localStorage);
    close();
  });
  after.classList.add('plain');
  const ready = () => [...selection.values()].some(box => box.checked && !box.disabled);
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
  const selected = () => sites.filter(site => {
    const box = selection.get(site);
    return box?.checked && !box.disabled;
  });
  const primary = button(t('Continue', 'Weiter'), () => startRun(view, startChecklist(selected()), close, output), true);
  const paint = () => {
    void paintAccounts(view, statuses).then(() => { primary.disabled = !ready(); });
  };
  primary.disabled = true;
  watchAccounts(rows, paint);
  paint();
  return { body: [intro, rows, privacyNotice(view, selected), output], primary, after };
}

// Each AI's account as this browser last saw it: "Signed In", or "Sign In…", which opens that AI's own sign-in page in
// its tab; the row turns to Signed In by itself once bleib sees the chat box there.
async function paintAccounts(view: OwnerView, statuses: Map<Site, HTMLElement>) {
  const t = translate(view);
  const stored: Record<string, unknown> = await chrome.storage.session.get(signedInKey).catch(() => ({}));
  const seen = stored[signedInKey] as Partial<Record<Site, boolean>> | undefined;
  for (const [site, status] of statuses) {
    const box = status.parentElement?.querySelector<HTMLInputElement>('.import-tile-box');
    if (box) {
      box.disabled = await providerTextAccess(site) !== 'allowed';
      if (box.disabled) {
        box.checked = false;
        status.parentElement?.classList.add('unchosen');
        status.replaceChildren(element('span', t('Off', 'Aus'), 'secondary'));
        continue;
      }
    }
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

// Progress stays in the wallet until the combined review or the final counts.
function progressSheet(view: OwnerView, checklist: Checklist, close: () => void): Sheet {
  const t = translate(view);
  const rows = listRows();
  rows.classList.add('import-checklist');
  const output = alert();
  const intro = element('p', '');
  const notice = element('p', '');
  notice.setAttribute('role', 'status');
  const cells = new Map<Site, { row: HTMLElement; state: HTMLElement; copy: HTMLElement; trailing: HTMLElement }>();
  const statuses = new Map<Site, HTMLElement>();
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
  let paintedRunning = false;
  let continuing = false;
  const primary = button(t('Continue', 'Weiter'), async () => {
    const interruption = importInterruption(run, Date.now());
    if (interruption) await continueRun(interruption);
    else if (!running(run, Date.now())) await startRun(view, checklist, close, output);
  }, true);
  async function continueRun(interruption: ImportInterruption) {
    if (continuing || !run) return;
    continuing = true;
    primary.disabled = true;
    output.replaceChildren();
    try {
      await tourMessage('owner');
      const result = await tourMessage(interruption === 'locked' ? 'resume' : 'retry');
      if (result.state === 'opened') {
        carryOnTo(result.value);
        if (result.value === 'next-reveal' || result.value === 'import-done') close();
      } else if (result.state !== 'owner_ok') view.report(result, output);
      await refresh();
    } finally { continuing = false; primary.disabled = false; }
  }
  primary.hidden = true;
  const after = button(view.copy.close, close);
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
    primary.textContent = status.action ?? t('Continue', 'Weiter');
    primary.hidden = live || !waiting && !status.action;
    intro.textContent = t('bleib asks each AI in turn.', 'bleib fragt jede KI der Reihe nach.');
  };
  const paint = () => {
    const now = Date.now();
    paintedRunning = running(run, now);
    for (const [site, cell] of cells) {
      const state = rowState(view.language, site, checklist, run, now, choices, empty);
      cell.state.replaceChildren(...(state.done ? [drawTick()] : []));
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
        cell.trailing.replaceChildren(...(active ? [skipCurrent] : []));
      }
    }
    if (statuses.size) void paintAccounts(view, statuses);
    paintFooter();
  };
  const refresh = async () => {
    run = await readRun();
    const stored: Record<string, unknown> = await chrome.storage.local.get(emptyMemoryKey).catch(() => ({}));
    empty = (stored[emptyMemoryKey] ?? {}) as Partial<Record<Site, EmptyState>>;
    const result = await tourMessage('memory-choices');
    // Finishing removes the run and triggers this watcher; its old sheet must not restore the cleared checklist.
    if (!rows.isConnected) return;
    choices = (result.state === 'owner_ok' ? result.value : {}) as MemoryChoices;
    checklist = absorbRun(readChecklist() ?? checklist, run?.steps);
    storeChecklist(checklist);
    if (rows.isConnected || !cells.size) paint();
  };
  watchAccounts(rows, () => void refresh(), [tourKey, signedInKey]);
  // Expiry changes no storage: repaint once after the last live frame as well, so Reading and Close cannot linger.
  const clock = setInterval(() => { if (!rows.isConnected) clearInterval(clock); else if (running(run, Date.now()) || paintedRunning) paint(); }, 1000);
  void refresh();
  return { body: [intro, notice, rows, output], primary, after };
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
  const line = element('p', t('bleib sends one question to each selected AI and saves memories on this device. Nothing goes to bleib.',
    'bleib stellt jeder ausgewählten KI eine Frage und speichert Erinnerungen auf diesem Gerät. Nichts geht an bleib.'), 'secondary');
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
      [t('What is kept, and where', 'Was gespeichert wird und wo'), t(`bleib saves memories in this browser on ${place}. You can remove them from your bleib.`,
        `bleib speichert Erinnerungen in diesem Browser auf ${place}. Du kannst sie aus deinem bleib entfernen.`)],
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

type Arrival = { site: Site; answer?: string; pasted?: boolean; saved?: number; added?: number[]; unread?: boolean };

async function combinedReveal(view: OwnerView, steps: Arrival[]) {
  const t = translate(view);
  const sources = steps.flatMap(step => {
    if (!step.answer || step.saved === undefined) return [];
    const site = step.site;
    const name = providers[site].name;
    const { facts, unread } = parseProviderReply(step.answer, view.language, { jsonOnly: !step.pasted });
    const saved = (extra: number) => {
      const count = (step.saved ?? 0) + extra;
      if (count) localStorage.setItem(importedKey + ':' + site, 'yes');
      const checklist = readChecklist();
      if (checklist) storeChecklist(imported(checklist, site, count));
    };
    saved(0);
    if (step.saved) void recordImported(name);
    return [{ site, name, facts: facts.map(item => item.content), groups: facts.map(item => item.group), unread, saved, arrived: true, added: step.added }];
  });
  const first = sources[0];
  if (!first) return;
  const names = new Intl.ListFormat(view.language).format(sources.map(source => source.name));
  let output: HTMLElement = alert();
  const sheet = dialog(view, t('Your memories', 'Deine Erinnerungen'), () => [output], view.copy.close);
  sheet.classList.add('import-review-sheet');
  let busy = false;
  sheet.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  const footer = (settle: () => Promise<boolean>): [HTMLButtonElement, HTMLButtonElement] => {
    const move = (later: boolean) => async () => {
      if (busy) return;
      busy = true;
      try {
        if (!await settle() || !sheet.open || !sheet.isConnected) return;
        const result = await tourMessage('memory', { later, sites: sources.map(source => source.site) });
        if (result.state !== 'opened') { view.report(result, output); return; }
        sheet.close();
        carryOnTo(result.value);
      } finally { busy = false; }
    };
    const keep = sources.length === 1 ? keepMemoryOn(view.language, names) : t('Leave On', 'Anlassen');
    const off = sources.length === 1 ? switchOffMemory(view.language, names)
      : t(`Switch Off Memory in ${names}`, `Gedächtnis von ${names} ausschalten`);
    return [button(keep, move(true)), button(off, move(false), true)];
  };
  const shown = await revealImport(view, sheet, output, { ...first, footer }, sources);
  if (shown) output = shown;
}

// Reloads reopen the same reveal. A failed automatic read first goes through the paste fallback.
export async function importAnswer(view: OwnerView, leave: () => void, resume = false) {
  const state = await tourMessage('owner');
  const value = state.value as { site: Site; stage: string; steps?: Arrival[]; interruption?: ImportInterruption } | undefined;
  if (state.state === 'owner_ok' && value?.interruption && view.stage.isConnected) { importPicker(view); return; }
  if (state.state !== 'owner_ok' || value?.stage !== 'review') { if (!resume) leave(); return; }
  // A newer drawing of the window has replaced this one, and opens the reveal itself; one reveal shows at a time.
  if (!view.stage.isConnected || document.querySelector('dialog.import-review-sheet[open]')) return;
  const { site } = value;
  const copyOnly = !autoReadReply[site];
  const steps = value.steps ?? [];
  if (!steps.find(item => item.site === site)?.unread) return combinedReveal(view, steps);
  const t = translate(view);
  const name = providers[site].name;
  const sheet = dialog(view, t(`From ${name}`, `Von ${name}`), shell => {
    const output = alert();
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
    async function review(text: string, jsonOnly = false) {
      if (!parseProviderReply(text, view.language, { jsonOnly }).facts.length) throw new Error('Empty reply');
      saving = revealing = true;
      try {
        const result = await tourMessage('paste', { text });
        if (result.state !== 'opened') { view.report(result, output); return; }
        continueTour = true;
        shell.addEventListener('close', () => carryOnTo(result.value), { once: true });
        shell.close();
      } finally { saving = revealing = false; }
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
      if (!continueTour) void tourMessage('skip').then(result => carryOnTo(result.value));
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
    if (copyOnly) queueMicrotask(returned);
    return { body: [output, step], primary: check, cancel,
      subtitle: t('bleib saves memories when you paste the answer.', 'bleib speichert Erinnerungen, sobald du die Antwort einfügst.') };
  });
  sheet.classList.add('import-review-sheet');
}

export async function importDone(view: OwnerView) {
  const run = await readRun();
  const t = translate(view);
  if (!run || run.stage !== 'done') return;
  const checklist = readChecklist();
  const lines = run.steps?.map(step => {
    const count = checklist?.done[step.site] ?? step.saved ?? 0;
    const message = step.signedOut ? t('Not signed in', 'Nicht angemeldet') : step.skipped ? t('Skipped', 'Übersprungen')
      : t(`${count} saved`, `${count} gespeichert`);
    return providers[step.site].name + ' · ' + message;
  });
  clearChecklist(localStorage);
  await chrome.storage.local.remove(emptyMemoryKey).catch(() => {});
  await tourMessage('finish');
  if (lines?.length) view.banner(lines.join('  ·  '));
}

export async function exportReminder(view: OwnerView) {
  const t = translate(view);
  const result = await tourMessage('exports');
  const waiting = result.value as Partial<Record<Site, { arrived?: true }>> | undefined;
  const site = waiting && (sites.find(key => waiting[key]?.arrived) ?? sites.find(key => waiting[key]));
  if (!site) return [];
  const name = providers[site].name;
  const label = waiting[site]?.arrived ? t(`Choose your downloaded ${name} export.`, `Wähle deinen heruntergeladenen Export von ${name}.`) :
    t(`Waiting for your ${name} export`, `Dein Export von ${name} steht noch aus`);
  const add = button(t('Choose Export…', 'Export auswählen …'), () => {
    importDialog(view, site, true, true);
    document.querySelector<HTMLInputElement>('dialog[open] input[type=file]')?.click();
  });
  return [notification(label, actions(add))];
}
