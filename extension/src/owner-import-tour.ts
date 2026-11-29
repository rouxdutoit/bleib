import { permissionExplanation, requestSite, sitePattern } from './provider-consent';
import { protectWallet } from './owner-protection';
import type { VaultStatus } from './vault-onboarding';
import { exclusiveAnswer } from '../../wallet/src/guided-answers';
import { providerCopy } from './copy';
import { bleibImportBlock, importPrompt, parseProviderReply } from '../../wallet/src/provider-reply';
import { showGuidedReview } from './guided-import-view';
import { showReveal } from './import-reveal';
import { switchOffMemory } from './import-reveal-copy';
import { importDialog } from './owner-import';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { providers, sites, type Site } from './providers';
import { begin, clearChecklist, imported, memoryOffers, pendingSite, readChecklist as readStored, returned, startChecklist,
  storeChecklist as storeStored, undone, type Checklist, type MemoryChoices } from './import-checklist';
import { memorySettingsUrl } from './memory-guide';
import { setupActions, setupStep } from './vault-onboarding';
import { actions, button, element, link, quietButton } from './ui/elements';
import { alert, field, fieldError, input } from './ui/forms';
import { confirmDiscard, requestDialogClose } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, textPair } from './ui/layout';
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
const protectOfferedKey = 'importProtectOfferedV1';
const pinnedKey = 'pinCoachSeenV1';

const readChecklist = () => readStored(localStorage, sites);
const storeChecklist = (checklist: Checklist) => { storeStored(localStorage, checklist); };

// Paste access is asked once for the whole checklist and handed back when it ends.
const clipboard: chrome.permissions.Permissions = { permissions: ['clipboardRead'] };
function releaseClipboard() {
  if (!FIREFOX) void chrome.permissions.remove(clipboard).catch(() => false);
}

export function importPicker(view: OwnerView, mount?: HTMLElement, skip?: () => void | Promise<void>, next = false) {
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
      if (mount) await skip?.();
    };
    const after = button(t('Skip', 'Überspringen'), finish);
    after.classList.add('plain');
    const start = async (site: Site, granted: Promise<boolean>, allow = false): Promise<void> => {
      checklist = begin(checklist, site);
      storeChecklist(checklist);
      const result = await tourMessage('start', { site, language: view.language, allow: allow || await granted === true, checklist: true });
      if (result.state === 'opened') {
        close();
        if (mount) await skip?.();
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
      for (const [index, site] of offered.entries()) {
        const name = providers[site].name;
        if (index === 0 && !upcoming && primary.isConnected) {
          const next = link(switchOffMemory(view.language, name), memorySettingsUrl(site), true);
          next.classList.add('primary');
          primary.classList.remove('primary');
          primary.classList.add('plain');
          primary.after(next);
          continue;
        }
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
        if (!mount) await finishTour(view, Object.values(checklist.done).some(count => (count ?? 0) > 0));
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
  const { site, stage } = state.value as { site: Site; stage: string };
  if (stage !== 'review') { leave(); return; }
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
    const choices = element('div', '', 'stack import-review-scroll');
    let continueTour = false;
    // While the reveal shows, closing the sheet in any way is Not Now's choice, which carries the tour on itself.
    let revealing = false;
    let unsavedReview = false;
    let later: HTMLButtonElement | undefined;
    let discardAlert: HTMLDialogElement | undefined;
    shell.addEventListener('cancel', event => {
      if (!reply.value.trim() && !unsavedReview) return;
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
      if (!event.isTrusted || choices.hasChildNodes() || !text?.trim()) return;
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
      if (FIREFOX || !pasteAllowed || !shell.open || !document.hasFocus() || reply.value.trim() || choices.hasChildNodes()) return;
      const text = await navigator.clipboard.readText().catch(() => '');
      if (!bleibImportBlock(text) || !shell.open || reply.value.trim() || choices.hasChildNodes() || await reviewedBefore(text)) return;
      try { if (!parseProviderReply(text, view.language).facts.length) return; } catch { return; }
      reply.value = text;
      await checkAnswer();
    };
    const returned = () => {
      if (!shell.open || choices.hasChildNodes()) return;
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
      unsavedReview = true;
      reply.value = '';
      problem.clear();
      step.hidden = true;
      output.textContent = '';
      await showGuidedReview(view, choices, providers[site].name, facts.map(item => item.content), {
        groups: facts.map(item => item.group), unread, primary: changePrimary,
        // Saving shows the reveal, which offers switching that AI's Memory off; the button says only what it does.
        saveLabel: t('Save to bleib', 'In bleib speichern'),
        skipped() {
          unsavedReview = false;
          // The loop was done, so this AI is finished with nothing new, not skipped, and still offers Switch Off Memory.
          const finished = readChecklist();
          if (finished) storeChecklist(imported(finished, site, 0));
          shell.close();
          if (readChecklist()) importPicker(view, undefined, undefined, true);
        },
        undone() {
          unsavedReview = true;
          revealing = false;
          later?.remove();
          cancel.hidden = false;
          if (!previouslyImported) localStorage.removeItem(providerKey);
          const checklist = readChecklist();
          if (checklist) storeChecklist(undone(checklist, site));
        },
        saved(_result, contents, finished) {
          unsavedReview = false;
          // The library behind the sheet shows what was saved as soon as the sheet closes. When the tour carries on, the
          // background has already sent this window to its next step (#next-ai), which renders the library itself; a
          // reload then would race that render and could close the checklist it just opened.
          shell.addEventListener('close', () => { if (!continueTour) void view.reload(); }, { once: true });
          localStorage.setItem(providerKey, 'yes');
          const checklist = readChecklist();
          if (checklist) storeChecklist(imported(checklist, site, contents.length));
          // The next step is switching off this AI's Memory: one tap opens its settings with the memory guide (founder).
          // Not Now carries on with the tour. Neither happens by itself.
          let report = output;
          const move = (later: boolean) => async () => {
            await tourMessage('example-type', { example: sample(contents) });
            const result = await tourMessage('memory', later ? { later } : {});
            if (result.state !== 'opened') { view.report(result, report); return; }
            continueTour = true;
            // The checklist returns on the sheet's own close, never on a timer or a navigation racing it (loop 3 P2-8).
            if (result.value === 'next-ai') shell.addEventListener('close', () => importPicker(view, undefined, undefined, true), { once: true });
            shell.close();
          };
          const notNow = button(t('Not Now', 'Nicht jetzt'), move(true));
          notNow.classList.add('plain');
          const switchOff = button(switchOffMemory(view.language, name), move(false), true);
          if (finished.items.length) {
            revealing = true;
            report = showReveal(view, shell, { name, site, items: finished.items, unread: finished.unread, complete: finished.complete,
              footer: [notNow, switchOff], undo: finished.undo });
            return;
          }
          // Nothing new came in (already in your bleib): the sheet says so and offers the same next step, without a reveal.
          later = notNow;
          cancel.hidden = true;
          cancel.after(later);
          changePrimary(switchOff);
          switchOff.focus();
        },
      });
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
      choices.replaceChildren();
      if (!continueTour && !revealing) void tourMessage('clear');
      leave();
    }, { once: true });
    const step = element('div', '', 'paste-step');
    step.append(box, problem.root);
    return { body: [output, step, choices], primary, cancel,
      subtitle: t('Keep what’s right.', 'Behalte, was stimmt.') };
  });
  sheet.classList.add('import-review-sheet');
}

// Import ends where Protect your bleib begins: one offer, once, if anything was brought in.
async function offerProtection(view: OwnerView, imported: boolean) {
  if (!imported || localStorage.getItem(protectOfferedKey)) return;
  const status = await ownerMessage({ action: 'vault-status' });
  const vault = status.value as VaultStatus | undefined;
  if (status.state !== 'owner_ok' || !vault?.unlocked || vault.kitSaved && vault.backupAt) return;
  localStorage.setItem(protectOfferedKey, 'yes');
  protectWallet(view, vault);
}

async function finishTour(view: OwnerView, imported: boolean) {
  const t = translate(view);
  const next = () => { void offerProtection(view, imported); };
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
