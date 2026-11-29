import { permissionExplanation, requestSite, sitePattern } from './provider-consent';
import { exclusiveAnswer } from '../../wallet/src/guided-answers';
import { providerCopy } from './copy';
import { bleibImportBlock, importPrompt, parseProviderReply } from '../../wallet/src/provider-reply';
import { revealImport } from './import-review-reveal';
import { switchOffMemory } from './import-reveal-copy';
import { importDialog } from './owner-import';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { providers, sites, type Site } from './providers';
import { begin, clearChecklist, imported, memoryOffers, pendingSite, readChecklist as readStored, returned, startChecklist,
  storeChecklist as storeStored, type Checklist, type MemoryChoices } from './import-checklist';
import { memorySettingsUrl } from './memory-guide';
import { setupActions, setupStep } from './vault-onboarding';
import { actions, button, element, link, quietButton } from './ui/elements';
import { alert, field, fieldError, input } from './ui/forms';
import { confirmDiscard, requestDialogClose } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, successTell, textPair } from './ui/layout';
import { drawTick } from './ui/icons';
import { complete, completeButton } from './ui/button-state';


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

// Paste access is asked once for the whole checklist and handed back when it ends.
const clipboard: chrome.permissions.Permissions = { permissions: ['clipboardRead'] };
function releaseClipboard() {
  if (!FIREFOX) void chrome.permissions.remove(clipboard).catch(() => false);
}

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
    const output = alert();
    const intro = element('p', t('Choose the AIs whose memories you want to bring.', 'Wähle die KIs, deren Erinnerungen du mitnimmst.'));
    const selection = new Map<Site, HTMLInputElement>();
    let checklist = existing ?? startChecklist([]);
    const finish = async () => {
      clearChecklist(localStorage);
      releaseClipboard();
      close();
      if (mount) await skip?.(false);
    };
    const after = button(t('Skip', 'Überspringen'), finish);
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
    // Migration Assistant's order: the checkbox (or the finished tick), the source's symbol, then its name.
    const offers = new Map<Site, HTMLElement>();
    for (const site of sites) {
      const name = providers[site].name;
      const row = element('li', '', 'import-checklist-row');
      const count = checklist.done[site];
      if (existing) {
        const state = element('span', '', 'import-checklist-state done');
        if (count !== undefined) state.append(drawTick());
        const detail = count === 0 ? t('Nothing new', 'Nichts Neues') : count !== undefined ? t(`${count} in your bleib`, `${count} in deinem bleib`)
          : checklist.skipped.includes(site) ? t('Skipped', 'Übersprungen') : undefined;
        row.append(state, providerIcon(site), textPair(name, detail));
        if (count === undefined) {
          // Every AI not yet brought in stays one tap away, as the first one was.
          const bring = button(t('Import', 'Importieren'), () => start(site, ask([site])));
          bring.setAttribute('aria-label', t(`Import from ${name}`, `Aus ${name} importieren`));
          row.append(bring);
        } else offers.set(site, row);
      } else {
        const control = input('', 'checkbox');
        // Every AI starts chosen, as Migration Assistant does; unticking is the reversible choice.
        control.checked = true;
        selection.set(site, control);
        const choice = field(name, control, 'checkbox');
        control.after(providerIcon(site));
        row.append(choice);
        control.addEventListener('change', () => { primary.disabled = ![...selection.values()].some(item => item.checked); });
      }
      rows.append(row);
    }
    // Founder: they can switch Memory off in each AI they brought in, and flip the switch there themselves. Once every
    // AI is in, switching off the first one's Memory is the primary next step; the memory guide waits on that page.
    if (offers.size) void tourMessage('memory-choices').then(result => {
      const choices = (result.state === 'owner_ok' ? result.value : {}) as MemoryChoices;
      const offered = memoryOffers(checklist, choices, sites);
      // Each remaining switch-off sits in its AI's row, one style for all (journey loop 4 P2-7).
      for (const site of offered) {
        const switchOff = link(t('Switch Off Memory…', 'Gedächtnis ausschalten …'), memorySettingsUrl(site), true);
        // Its name is the words it shows (label in name); the row's AI describes it, so each row's link says which AI.
        const row = offers.get(site);
        const aiName = row?.querySelector<HTMLElement>('.cell-copy strong');
        if (aiName) {
          aiName.id = `checklist-ai-${site}`;
          switchOff.setAttribute('aria-describedby', aiName.id);
        }
        row?.append(switchOff);
      }
    });
    const upcoming = pendingSite(checklist);
    // Once every AI is in, Skip and Done mean the same: the footer keeps Done and, when an AI's Memory is still on, the
    // one primary that switches it off; never three buttons (HIG Sheets, loop 3 P1-3).
    if (existing && !upcoming) after.hidden = true;
    if (existing) intro.textContent = upcoming
      ? `${existing.selected.indexOf(upcoming) + 1} ${t('of', 'von')} ${existing.selected.length}: ${providers[upcoming].name}`
      : t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.');
    const primary = button(existing ? upcoming ? t('Continue', 'Weiter') : t('Done', 'Fertig') : t('Start', 'Starten'), async () => {
      if (!existing) checklist = startChecklist(sites.filter(site => selection.get(site)?.checked));
      const site = pendingSite(checklist);
      const granted = site ? ask(checklist.selected) : undefined;
      if (!site) {
        await finish();
        if (!mount) await finishTour(view);
        return;
      }
      await start(site, granted!);
    }, true);
    return { body: [intro, rows, output], primary, after };
  };
  if (mount) {
    const picker = body(() => {});
    setupStep(mount, title, picker.body, setupActions(picker.primary, picker.after));
  } else dialog(view, title, shell => {
    shell.classList.add('import-checklist-dialog');
    const picker = body(() => shell.close());
    return { body: picker.body, primary: picker.primary, cancel: picker.after, initialFocus: 'title' };
  }, view.copy.close);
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
    async function review(text: string) {
      const { facts, unread } = parseProviderReply(text, view.language);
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
      // The next step is switching off this AI's Memory: one tap saves what is ticked and opens its settings with the
      // memory guide (founder). Not Now saves too and carries the import on to the next AI; it never ends it (P1-2).
      const footer = (settle: () => Promise<boolean>): [HTMLButtonElement, HTMLElement] => {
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
        output.textContent = t(`Press ${pasteKeys(view.language)} to paste ${name}’s answer.`, `Drück ${pasteKeys(view.language)}, um die Antwort von ${name} einzufügen.`);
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

// The last AI is in: the window says so once and the checklist is finished; nothing else opens on top (journey loop 4 P1-1,
// P2-9: Protect waits for the library's own tip, a calm later moment).
export async function importDone(view: OwnerView) {
  const t = translate(view);
  clearChecklist(localStorage);
  releaseClipboard();
  view.banner(...successTell(t('Your memories are in your bleib.', 'Deine Erinnerungen sind in deinem bleib.')));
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
        report.textContent = t('Open Extensions and pin bleib.', 'Öffne „Erweiterungen“ und pinne bleib an.');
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
