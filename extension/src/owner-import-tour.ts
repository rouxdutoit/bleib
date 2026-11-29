import { permissionExplanation, requestSite, sitePattern } from './provider-consent';
import { exclusiveAnswer } from '../../wallet/src/guided-answers';
import { providerCopy } from './copy';
import { bleibImportBlock, importPrompt, parseProviderReply } from '../../wallet/src/provider-reply';
import { revealImport } from './import-review-reveal';
import { possessive, switchOffMemory } from './import-reveal-copy';
import { importDialog } from './owner-import';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { providers, sites, type Site } from './providers';
import { begin, clearChecklist, emptyMemoryKey, imported, memoryOffers, nothingAnywhere, pendingSite, readChecklist as readStored, rememberedNothing, returned, startChecklist,
  storeChecklist as storeStored, type Checklist, type MemoryChoices } from './import-checklist';
import { setupActions, setupStep, type VaultStatus } from './vault-onboarding';
import { protectWallet } from './owner-protection';
import { actions, button, element, link, quietButton, setLines } from './ui/elements';
import { alert, fieldError, input } from './ui/forms';
import { confirmDiscard, requestDialogClose } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, successTell, textPair } from './ui/layout';
import { drawTick } from './ui/icons';
import { complete, completeButton } from './ui/button-state';
import { clipboard, releaseClipboard } from './clipboard-grant';


const translate = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
// The paste keys as this keyboard labels them: ⌘V on a Mac, Ctrl+V elsewhere (Strg+V in German).
const pasteKeys = (language: 'en' | 'de') => /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘V' : language === 'de' ? 'Strg+V' : 'Ctrl+V';
// Answers already reviewed in this browser session, as digests, so coming back to a later AI never re-reads the last one.
const reviewedKey = 'importReviewedV1';
async function answerDigest(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.trim())));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
const reviewedDigests = () => { try { return JSON.parse(sessionStorage.getItem(reviewedKey) ?? '[]') as string[]; } catch { return []; } };
async function reviewedBefore(text: string) { return reviewedDigests().includes(await answerDigest(text)); }
async function rememberReviewed(text: string) {
  sessionStorage.setItem(reviewedKey, JSON.stringify([...reviewedDigests(), await answerDigest(text)].slice(-12)));
}
export const tourMessage = (action: string, values: Record<string, unknown> = {}) => ownerMessage({ action: 'tour-' + action, ...values });
const importedKey = 'importedProvidersV1';
const pinnedKey = 'pinCoachSeenV1';

const readChecklist = () => readStored(localStorage, sites);
const storeChecklist = (checklist: Checklist) => { storeStored(localStorage, checklist); };


// "Bring your memories", as System Settings → Internet Accounts lists accounts and Setup Assistant ends a privacy step
// (founder, loop 5). Screen 1 chooses and signs in: one row per AI with a leading tick, its mark and name, and a
// trailing "Signed In" or "Sign In…" (the AI's own sign-in page); unticking dims the row. The privacy line sits above
// the buttons with "How bleib handles your data…". Continue runs the chosen AIs in order by itself. Screen 2 (the same
// sheet once the import runs) shows each row's progress and leads into the reveal; no step counter, no per-row Import.
export function importPicker(view: OwnerView, mount?: HTMLElement, skip?: (opened: boolean) => void | Promise<void>, next = false) {
  const t = translate(view);
  const title = t('Bring your memories', 'Erinnerungen mitnehmen');
  let existing = readChecklist();
  if (existing?.active && next) {
    existing = returned(existing);
    storeChecklist(existing);
  }
  const body = (close: () => void) => {
    const rows = listRows();
    rows.classList.add('import-checklist');
    if (!existing) rows.classList.add('import-tiles');
    const output = alert();
    const intro = element('p', t('Choose the AIs you use. bleib asks each one what it remembers about you.',
      'Wähle die KIs, die du nutzt. bleib fragt jede, was sie über dich weiß.'));
    const selection = new Map<Site, HTMLInputElement>();
    const signedIn: Partial<Record<Site, boolean>> = {};
    let checklist = existing ?? startChecklist([]);
    const finish = async () => {
      clearChecklist(localStorage);
      releaseClipboard();
      close();
      if (mount) await skip?.(false);
    };
    const after = button(t('Not Now', 'Nicht jetzt'), finish);
    after.classList.add('plain');
    const start = async (site: Site, granted: Promise<boolean>, allow = false): Promise<void> => {
      checklist = begin(checklist, site);
      storeChecklist(checklist);
      // The AIs still to come after this one, in the order chosen, so the tour goes straight on to each (journey loop 4 P1-1).
      const queue = checklist.selected.filter(item => item !== site && checklist.done[item] === undefined && !checklist.skipped.includes(item));
      const result = await tourMessage('start', { site, language: view.language, allow: allow || await granted === true, checklist: true, queue });
      if (result.state === 'opened') {
        close();
        if (mount) await skip?.(true);
      } else if (result.state === 'consent_required' && !allow) {
        intro.textContent = FIXTURE_ORIGIN
          ? [providerCopy(view.language).consentRead, providerCopy(view.language).consentLocal].join(' ')
          : permissionExplanation(site, view.language);
        const allowAccess = button(t('Allow Chat Access', 'Zugriff auf Chats erlauben'), async () => {
          if (await requestSite(site)) await start(site, Promise.resolve(true), true);
        }, true);
        primary.replaceWith(allowAccess);
      } else view.report(result, output);
    };
    // One browser prompt covers the AIs being brought in. It must start before any other await in the click.
    // Chrome asks for paste access in the same prompt, so Paste Answer later opens no second one (journey A target).
    // The offline fixtures already hold their site access and can't answer a browser prompt, so they ask for sites only.
    const ask = (chosen: readonly Site[]) => chrome.permissions.request({ origins: [...new Set(chosen.map(sitePattern))],
      ...(!FIREFOX && !FIXTURE_ORIGIN && { permissions: clipboard.permissions }) }).catch(() => false);
    const offers = new Map<Site, HTMLElement>();
    const statuses = new Map<Site, HTMLElement>();
    // Continue goes once at least one ticked AI can be asked: signed in, or not seen signed out in this browser.
    const ready = () => [...selection].some(([site, box]) => box.checked && signedIn[site] !== false);
    for (const site of sites) {
      const name = providers[site].name;
      const row = element('li', '', 'import-checklist-row');
      const count = checklist.done[site];
      if (existing) {
        // Screen 2: what is happening with each AI, as a row of progress; nothing to press per row.
        const state = element('span', '', 'import-checklist-state done');
        if (count !== undefined) state.append(drawTick());
        const empty = checklist.empty?.includes(site);
        const detail = empty ? t(`${name} remembers nothing about you`, `${name} weiß nichts über dich`)
          : count === 0 ? t('Nothing new', 'Nichts Neues') : count !== undefined ? t(`${count} found`, `${count} gefunden`)
          : checklist.skipped.includes(site) || !checklist.selected.includes(site) ? t('Not used', 'Nicht genutzt')
          : checklist.active === site ? t('Reading…', 'Wird gelesen …') : t('Waiting', 'Wartet');
        row.append(state, providerIcon(site), textPair(name, detail));
        if (!empty && count !== undefined) offers.set(site, row);
      } else {
        // Screen 1: a selectable tile per AI, as Setup Assistant offers its choices side by side: the AI's mark, its name and
        // its account line ("Signed In" or Sign In…), with a check badge while chosen. A tap anywhere on the tile toggles it.
        row.classList.add('import-tile');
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
        choice.append(control, badge, logo, element('strong', name, 'import-tile-name'));
        const status = element('span', '', 'import-account');
        statuses.set(site, status);
        row.append(choice, status);
        control.addEventListener('change', () => {
          row.classList.toggle('unchosen', !control.checked);
          primary.disabled = !ready();
        });
      }
      rows.append(row);
    }
    // Each AI's account as this browser last saw it: "Signed In", or "Sign In…", which opens that AI's own sign-in page in
    // its tab; the row turns to Signed In by itself once bleib sees the chat box there.
    const paintAccounts = async () => {
      const stored: Record<string, unknown> = await chrome.storage.session.get(signedInKey).catch(() => ({}));
      const seen = stored[signedInKey] as Partial<Record<Site, boolean>> | undefined;
      for (const [site, status] of statuses) {
        signedIn[site] = seen?.[site];
        if (seen?.[site] === true) status.replaceChildren(element('span', t('Signed In', 'Angemeldet'), 'secondary'));
        else {
          // Signed out, or not seen in this browser yet: Sign In… opens the AI's own sign-in page in its tab; an AI that is
          // already signed in sends you straight to its chat there, and the tile turns to Signed In by itself.
          const signIn = button(t('Sign In…', 'Anmelden …'), async () => { await tourMessage('sign-in', { site }); });
          signIn.classList.add('small');
          signIn.setAttribute('aria-label', t(`Sign in to ${providers[site].name}`, `Bei ${providers[site].name} anmelden`));
          status.replaceChildren(signIn);
        }
      }
      primary.disabled = !ready();
    };
    const watchAccounts = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes[signedInKey] && rows.isConnected) void paintAccounts();
      else if (!rows.isConnected) chrome.storage.onChanged.removeListener(watchAccounts);
    };
    if (!existing) chrome.storage.onChanged.addListener(watchAccounts);
    // Each AI brought in can still have its Memory switched off from here; bleib does it after the tap (founder, loop 5).
    if (offers.size) void tourMessage('memory-choices').then(result => {
      const choices = (result.state === 'owner_ok' ? result.value : {}) as MemoryChoices;
      for (const site of memoryOffers(checklist, choices, sites)) {
        // One tap: bleib switches that AI's memory off itself on its settings page and confirms it there.
        const output = alert();
        const switchOff = button(switchOffMemory(view.language, providers[site].name), async () => {
          const result = await ownerMessage({ action: 'memory-switch-off', site });
          if (result.state !== 'opened') view.report(result, output);
        });
        switchOff.classList.add('small');
        offers.get(site)?.append(switchOff, output);
      }
    });
    const upcoming = pendingSite(checklist);
    if (existing && !upcoming) after.hidden = true;
    if (existing) intro.textContent = upcoming ? t('bleib asks each AI in turn.', 'bleib fragt jede KI der Reihe nach.')
      : t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.');
    const primary = button(existing ? upcoming ? t('Continue', 'Weiter') : t('Done', 'Fertig') : t('Continue', 'Weiter'), async () => {
      if (!existing) checklist = startChecklist(sites.filter(site => selection.get(site)?.checked && signedIn[site] !== false));
      const site = pendingSite(checklist);
      const granted = site ? ask(checklist.selected) : undefined;
      if (!site) {
        await finish();
        if (!mount) await finishTour(view);
        return;
      }
      await start(site, granted!);
    }, true);
    const notice = existing ? undefined : privacyNotice(view);
    if (!existing) void paintAccounts();
    return { body: [intro, rows, ...(notice && !mount ? [notice] : []), output], primary, after, notice };
  };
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

// The AI's tab closed mid-import: the sheet shows where it stands, and Continue opens that AI again.
export function importPaused(view: OwnerView) {
  const checklist = readChecklist();
  if (checklist?.active) storeChecklist({ ...checklist, active: undefined });
  importPicker(view);
}

const signedInKey = 'aiSignedInV1';
const mac = () => /Mac/u.test(navigator.platform);

// Setup Assistant's privacy line above the buttons: what goes where, in one sentence, and the plain-words sheet.
function privacyNotice(view: OwnerView) {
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
  more.addEventListener('click', event => { event.preventDefault(); dataSheet(view); });
  const text = element('div', '', 'import-privacy-text');
  text.append(line, more);
  notice.append(glyph, text);
  return notice;
}

// The plain-words sheet behind the privacy line: what is sent, to whom, what is kept and where, and the fallback.
function dataSheet(view: OwnerView) {
  const t = translate(view);
  const place = mac() ? t('this Mac', 'diesem Mac') : t('this computer', 'diesem Computer');
  dialog(view, t('How bleib handles your data', 'So geht bleib mit deinen Daten um'), () => {
    const items = [
      [t('What is sent', 'Was gesendet wird'), t('One question, bleib’s import prompt, in a new chat with each AI you choose. You press Send yourself, from your own account.',
        'Eine Frage, die Import-Anfrage von bleib, in einem neuen Chat mit jeder KI, die du wählst. Du drückst selbst auf Senden, in deinem eigenen Konto.')],
      [t('To whom', 'An wen'), t('Only to that AI. Nothing goes to bleib or anyone else.', 'Nur an diese KI. Nichts geht an bleib oder an andere.')],
      [t('What bleib reads', 'Was bleib liest'), t('Only the list in that AI’s reply to the question, never other answers or your own messages.',
        'Nur die Liste in der Antwort der KI auf diese Frage, nie andere Antworten oder deine eigenen Nachrichten.')],
      [t('What is kept, and where', 'Was gespeichert wird und wo'), t(`Only the lines you keep in the review, encrypted in this browser on ${place}.`,
        `Nur die Zeilen, die du in der Übersicht behältst, verschlüsselt in diesem Browser auf ${place}.`)],
      [t('If bleib can’t read the answer', 'Wenn bleib die Antwort nicht lesen kann'), t('You copy the answer and choose Paste Answer; the same review follows.',
        'Du kopierst die Antwort und wählst „Antwort einfügen“; danach folgt dieselbe Übersicht.')],
    ];
    const list = element('dl', '', 'data-plain');
    for (const [term, detail] of items) list.append(element('dt', term), element('dd', detail));
    return [list, link(t('Privacy at bleib.dev', 'Datenschutz auf bleib.dev'), view.language === 'de' ? 'https://bleib.dev/de/datenschutz' : 'https://bleib.dev/privacy', true)];
  }, view.language === 'de' ? 'Fertig' : 'Done');
}

function sample(contents: string[]) {
  const slots = contents.map(exclusiveAnswer);
  if (slots.includes('seat')) return 'flight';
  if (slots.includes('diet') || contents.some(item => /\b(?:tea|tee|chocolate|schokolade)\b/iu.test(item))) return 'dinner';
  if (slots.includes('role') || slots.includes('work-tone') || slots.includes('length')) return 'work';
  return 'weekend';
}

export async function importAnswer(view: OwnerView, leave: () => void) {
  const state = await tourMessage('owner');
  if (state.state !== 'owner_ok') { leave(); return; }
  const { site, stage, answer } = state.value as { site: Site; stage: string; answer?: string };
  if (stage !== 'review') { leave(); return; }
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
    // While the reveal shows, closing the sheet in any way is Not Now's choice, which carries the tour on itself.
    let revealing = false;
    let discardAlert: HTMLDialogElement | undefined;
    shell.addEventListener('cancel', event => {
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
      void checkAnswer();
    });
    let pasteAllowed = FIREFOX;
    // Do it for the person: where bleib may read the clipboard, the answer they copied is read when they come back from
    // the AI. Only the answer the prompt asks for (its bleib-import JSON block), new and with something to keep, is taken;
    // anything else in the clipboard, a copied password included, is left alone and waits for Paste Answer (promise
    // audit 3 N24). Firefox asks for every read, so there the box and Paste Answer wait for the person.
    const readCopied = async () => {
      if (FIREFOX || !pasteAllowed || !shell.open || !document.hasFocus() || reply.value.trim() || revealing) return;
      const text = await navigator.clipboard.readText().catch(() => '');
      if (!bleibImportBlock(text) || !shell.open || reply.value.trim() || revealing || await reviewedBefore(text)) return;
      try { if (!parseProviderReply(text, view.language).facts.length) return; } catch { return; }
      reply.value = text;
      await checkAnswer();
    };
    const returned = () => {
      if (!shell.open || revealing) return;
      reply.focus();
      void readCopied();
    };
    addEventListener('focus', returned);
    document.addEventListener('visibilitychange', returned);
    shell.addEventListener('close', () => {
      removeEventListener('focus', returned);
      document.removeEventListener('visibilitychange', returned);
    }, { once: true });
    if (!FIREFOX) void (async () => {
      try {
        pasteAllowed = (await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })).state === 'granted';
      } catch { /* Chrome can request temporary permission from the Paste action. */ }
      await readCopied();
    })();
    let primary: HTMLButtonElement;
    function changePrimary(control: HTMLButtonElement) {
      primary.replaceWith(control);
      primary = control;
    }
    // The next step is switching off this AI's Memory: one tap saves what is ticked and opens its settings with the
    // memory guide (founder). Not Now saves too and carries the import on to the next AI; it never ends it (P1-2).
    const footerFor = (contents: string[]) => (settle: () => Promise<boolean>): [HTMLButtonElement, HTMLButtonElement] => {
      const move = (later: boolean) => async () => {
        if (!await settle()) return;
        await tourMessage('example-type', { example: sample(contents) });
        const result = await tourMessage('memory', later ? { later } : {});
        if (result.state !== 'opened') { view.report(result, output); return; }
        continueTour = true;
        // The checklist or the closing line return on the sheet's own close, never on a timer racing it (loop 3 P2-8).
        if (result.value === 'next-ai') shell.addEventListener('close', () => importPicker(view, undefined, undefined, true), { once: true });
        else if (result.value === 'import-done') shell.addEventListener('close', () => void importDone(view), { once: true });
        shell.close();
      };
      const notNow = button(t('Not Now', 'Nicht jetzt'), move(true));
      notNow.classList.add('plain');
      return [notNow, button(switchOffMemory(view.language, name), move(false), true)];
    };
    async function review(text: string) {
      // What bleib read from the AI's page is its bleib-import JSON alone; a paste is read in full (loop 5 security P1-2).
      const { facts, unread } = parseProviderReply(text, view.language, { jsonOnly: text === answer });
      // The AI answered with every list empty: it remembers nothing about the person. That is a result, said calmly,
      // and the tour goes on as after any reveal (spike, 29 Nov 2026: Claude with memory off).
      if (!facts.length && !unread.length && text === answer) { await nothingKept(); return; }
      if (!facts.length) throw new Error('Empty reply');
      await rememberReviewed(text);
      reply.value = '';
      problem.clear();
      step.hidden = true;
      output.textContent = '';
      revealing = true;
      const contents = facts.map(item => item.content);
      // The library behind the sheet shows each change at once; when the tour carries on, the background has already sent
      // this window to its next step, which renders the library itself.
      shell.addEventListener('close', () => { if (!continueTour) void view.reload(); }, { once: true });
      const footer = footerFor(contents);
      const shown = await revealImport(view, shell, output, { name, site, facts: contents, groups: facts.map(item => item.group), unread, footer,
        saved(count) {
          if (count) localStorage.setItem(providerKey, 'yes');
          else if (!previouslyImported) localStorage.removeItem(providerKey);
          const checklist = readChecklist();
          // This AI is done either way: what is in bleib from it now, or nothing new (it still offers Switch Off Memory).
          if (checklist) storeChecklist(imported(checklist, site, count));
        } });
      if (!shown && !shell.classList.contains('import-reveal')) { revealing = false; step.hidden = false; }
    }
    // The AI answered with an empty list: no reveal and no Switch Off step. This window stays behind; bleib reads that
    // AI's memory switch in its tab with no click and goes on to the next AI. The end of the run says what it found
    // (founder, loop 5).
    async function nothingKept() {
      reply.value = '';
      revealing = true;
      const checklist = readChecklist();
      if (checklist) storeChecklist(rememberedNothing(checklist, site));
      const result = await tourMessage('check-empty');
      if (result.state !== 'opened') { revealing = false; view.report(result, output); return; }
      continueTour = true;
      shell.close();
    }
    // Nothing bleib can read: say what to do, on the field, with the prompt one tap away (loop 2 P1-1).
    const copyPrompt = button(t('Copy Prompt', 'Prompt kopieren'), async () => {
      await navigator.clipboard.writeText(importPrompt(site, view.language));
      copyPrompt.textContent = t('Copied', 'Kopiert');
      setTimeout(() => { copyPrompt.textContent = t('Copy Prompt', 'Prompt kopieren'); }, 1500);
    });
    // One review at a time: a paste and bleib's own read of the clipboard can land together.
    let checking: Promise<void> | undefined;
    function checkAnswer() {
      checking ??= reviewAnswer().finally(() => { checking = undefined; });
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
    reply.addEventListener('input', () => {
      problem.clear();
      if (reply.value.trim() && primary !== check) changePrimary(check);
      else if (!reply.value.trim() && primary === check) changePrimary(paste);
    });
    const paste = button(t('Paste Answer', 'Antwort einfügen'), async () => {
      const request = !pasteAllowed;
      try {
        if (request && !await chrome.permissions.request(clipboard)) throw new Error('Clipboard access declined');
        pasteAllowed = true;
        let text: string;
        try {
          if (!shell.open || !document.hasFocus()) return;
          text = await navigator.clipboard.readText();
        }
        finally { if (!readChecklist()) releaseClipboard(); }
        if (!shell.open || !document.hasFocus()) return;
        reply.value = text;
        await checkAnswer();
      } catch {
        if (!shell.open) return;
        setLines(output, t(`Press ${pasteKeys(view.language)} to paste ${name}’s answer.`, `Drück ${pasteKeys(view.language)}, um die Antwort von ${name} einzufügen.`));
        output.setAttribute('role', 'status');
        reply.focus();
      }
    }, true);
    primary = paste;
    const cancel = button(view.copy.cancel, () => requestDialogClose(shell));
    cancel.classList.add('plain');
    shell.addEventListener('close', () => {
      reply.value = '';
      if (!continueTour && !revealing) void tourMessage('clear');
      leave();
    }, { once: true });
    const step = element('div', '', 'paste-step');
    step.append(box, problem.root);
    // bleib read the answer from the AI's page: it goes straight to the reveal, with no paste step shown.
    if (answer) {
      step.hidden = true;
      takeAnswer = () => { reply.value = answer; void checkAnswer(); };
    }
    return { body: [output, step], primary, cancel,
      subtitle: t('Keep what’s right.', 'Behalte, was stimmt.') };
  });
  sheet.classList.add('import-review-sheet');
  takeAnswer?.();
}

// After the run, what bleib found for the AIs that remembered nothing, in one line per finding (founder, loop 5): memory
// off, memory on (with Switch It Off, which bleib does after this one tap), or only that it remembers nothing when bleib
// couldn't read the switch. Nothing per row during the import.
type EmptyState = 'on' | 'off' | 'unknown';
export function emptyLine(language: 'en' | 'de', names: string[], state: EmptyState) {
  const de = language === 'de';
  const many = names.length > 1;
  const list = many ? `${names.slice(0, -1).join(', ')} ${de ? 'und' : 'and'} ${names.at(-1)}` : names[0] ?? '';
  // Whose memory it is, on the same line: "memory" alone reads as bleib's own (founder, loop 5).
  if (de) return state === 'off' ? `${list} ${many ? 'wissen' : 'weiß'} nichts über dich, und ${many ? 'ihr eigenes' : 'sein eigenes'} Gedächtnis ist aus.`
    : state === 'on' ? `${list} ${many ? 'wissen' : 'weiß'} noch nichts über dich, aber ${many ? 'ihr eigenes' : 'sein eigenes'} Gedächtnis ist noch an.`
    : `${list} ${many ? 'wissen' : 'weiß'} nichts über dich.`;
  return state === 'off' ? `${list} ${many ? 'remember' : 'remembers'} nothing about you, and ${many ? 'their' : 'its'} own memory is off.`
    : state === 'on' ? `${list} ${many ? 'remember' : 'remembers'} nothing yet, but ${many ? 'their' : 'its'} own memory is still on.`
    : `${list} ${many ? 'remember' : 'remembers'} nothing about you.`;
}

async function emptyStates(): Promise<Partial<Record<Site, EmptyState>>> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(emptyMemoryKey).catch(() => ({}));
  return (stored[emptyMemoryKey] ?? {}) as Partial<Record<Site, EmptyState>>;
}

async function emptyResult(view: OwnerView, empty: Site[]): Promise<HTMLElement[] & { memoryOn?: boolean }> {
  if (!empty.length) return [];
  const t = translate(view);
  const states = await emptyStates();
  await chrome.storage.local.remove(emptyMemoryKey).catch(() => {});
  const nodes: HTMLElement[] & { memoryOn?: boolean } = (['off', 'on', 'unknown'] as const).flatMap(state => {
    const group = empty.filter(site => (states[site] ?? 'unknown') === state);
    if (!group.length) return [];
    const line = element('p', emptyLine(view.language, group.map(site => providers[site].name), state), 'secondary');
    if (state !== 'on') return [line];
    const output = alert();
    // The button names whose memory it switches off, never "it".
    const names = group.map(site => providers[site].name);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${view.language === 'de' ? 'und' : 'and'} ${names.at(-1)}` : names[0]!;
    const off = button(names.length > 1 ? t(`Switch Off ${names.slice(0, -1).map(possessive).join(', ')} and ${possessive(names.at(-1)!)} Memory`,
      `Gedächtnis von ${list} ausschalten`) : switchOffMemory(view.language, list), async () => {
      for (const site of group) {
        const result = await ownerMessage({ action: 'memory-switch-off', site });
        if (result.state !== 'opened') { view.report(result, output); return; }
      }
    });
    return [line, actions(off), output];
  });
  nodes.memoryOn = empty.some(site => states[site] === 'on');
  return nodes;
}

// Every AI answered with nothing: a calm result instead of a reveal, then straight on to protecting bleib.
async function rememberedNothingAnywhere(view: OwnerView) {
  const t = translate(view);
  const keep = await emptyResult(view, readChecklist()?.empty ?? []);
  clearChecklist(localStorage);
  releaseClipboard();
  view.banner(...successTell(t('Your AIs remember nothing about you.', 'Deine KIs wissen nichts über dich.'), ...keep));
  // Switch It Off comes first where a memory is still on; Protect then waits for the library's own tip.
  if (keep.memoryOn) return;
  const status = await ownerMessage({ action: 'vault-status' });
  if (status.state === 'owner_ok') protectWallet(view, status.value as VaultStatus);
}

// The last AI is in: the window says so once and the checklist is finished; nothing else opens on top (journey loop 4 P1-1,
// P2-9: Protect waits for the library's own tip, a calm later moment).
export async function importDone(view: OwnerView) {
  const t = translate(view);
  const checklist = readChecklist();
  if (checklist && nothingAnywhere(checklist)) { await rememberedNothingAnywhere(view); return; }
  const keep = await emptyResult(view, checklist?.empty ?? []);
  clearChecklist(localStorage);
  releaseClipboard();
  view.banner(...successTell(t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.'), ...keep));
  await finishTour(view);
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
