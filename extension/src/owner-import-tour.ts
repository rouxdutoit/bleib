import { permissionExplanation, requestSite } from './provider-consent';
import { exclusiveAnswer } from '../../wallet/src/guided-answers';
import { providerCopy } from './copy';
import { importReply, importLimit } from './import-format';
import { showGuidedReview } from './guided-import-view';
import { importDialog } from './owner-import';
import { askQuestions } from './onboarding-questions-view';
import { ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { providers, sites, type Site } from './providers';
import { setupPanel } from './vault-onboarding';
import { actions, button, element } from './ui/elements';
import { alert, field } from './ui/forms';
import { completionNotice, ownerIcon, providerIcon, rowContent, textPair, listRows } from './ui/layout';
import { complete, completeButton } from './ui/button-state';


const translate = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
export const tourMessage = (action: string, values: Record<string, unknown> = {}) => ownerMessage({ action: 'tour-' + action, ...values });
const importedKey = 'importedProvidersV1';
const questionsKey = 'importQuestionsSeenV1';
const pinnedKey = 'pinCoachSeenV1';

export function importButtons(view: OwnerView, showBoth = true) {
  const t = translate(view);
  return [button(t('Bring your memories', 'Erinnerungen mitnehmen'), () => importPicker(view)),
    ...(showBoth ? [button(t('Add your preferences', 'Vorlieben hinzufügen'), () => askQuestions(view))] : [])];
}

export function importPicker(view: OwnerView, mount?: HTMLElement, skip?: () => void | Promise<void>, next = false) {
  const t = translate(view);
  const title = t('Bring what your AIs know about you', 'Nimm mit, was deine KI über dich weiß');
  const body = (close: () => void) => {
    const rows = listRows();
    const output = alert();
    const intro = element('p', t('Bring your memories and preferences into bleib so any AI can use them with your permission.',
      'Nimm deine Erinnerungen und Vorlieben mit. Mit deiner Erlaubnis kann jede KI sie verwenden.'));
    const available = next ? sites.filter(site => !localStorage.getItem(importedKey + ':' + site)) : sites;
    intro.hidden = rows.hidden = !available.length;
    for (const site of available) {
      const name = providers[site].name;
      const caption = t(`Import from ${name}`, `Aus ${name} importieren`);
      const start = async (allow = false) => {
        const result = await tourMessage('start', { site, language: view.language, allow });
        if (result.state === 'opened') {
          close();
          return;
        }
        if (result.state === 'consent_required') {
          const copy = providerCopy(view.language);
          intro.textContent = FIXTURE_ORIGIN ? [copy.consentRead, copy.consentLocal].join(' ') : permissionExplanation(site, view.language);
          output.replaceChildren(button(t('Allow chat access', 'Zugriff auf Chats erlauben'), async () => { if (await requestSite(site)) await start(true); }, true));
          return;
        }
        view.report(result, output);
      };
      const row = element('li');
      row.append(rowContent(button('', () => start()), providerIcon(site), textPair(caption)));
      rows.append(row);
    }
    const after = button(next ? t('Continue', 'Weiter') : t('Skip', 'Überspringen'), async () => {
      close();
      if (next) await finish(view);
      else await skip?.();
    });
    after.classList.add('plain');
    return [intro, rows, output, actions(after)];
  };
  if (mount) {
    const success = completionNotice(t('Your bleib is ready', 'Dein bleib ist bereit'),
      t('It’s here on this device, and only you can open it.', 'Es ist hier auf diesem Gerät, und nur du kannst es öffnen.'));
    mount.replaceChildren(setupPanel(title, ...(!next ? [success] : []), ...body(() => {})));
    mount.querySelector<HTMLElement>('h1')?.focus();
  } else dialog(view, title, shell => body(() => shell.close()), view.copy.close);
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
  const sheet = dialog(view, t(`Here’s what ${name} knows. Keep what’s right.`, `Das weiß ${name} über dich. Behalte, was stimmt.`), shell => {
    const output = alert();
    const reply = element('textarea');
    reply.dataset.ui = 'text-area';
    reply.maxLength = importLimit;
    const input = field(t('Paste the answer you copied', 'Füge die kopierte Antwort ein'), reply);
    const choices = element('div', '', 'stack import-review-scroll');
    let continueTour = false;
    let pasteAllowed = FIREFOX;
    if (!FIREFOX) void (async () => {
      try {
        pasteAllowed = (await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })).state === 'granted';
      } catch { /* Chrome can request temporary permission from the Paste action. */ }
    })();
    let primary: HTMLButtonElement;
    function changePrimary(control: HTMLButtonElement) {
      primary.replaceWith(control);
      primary = control;
    }
    async function review(text: string) {
      const facts = importReply(text, site);
      if (!facts.length) throw new Error('Empty reply');
      reply.value = '';
      input.hidden = manual.hidden = true;
      output.textContent = '';
      await showGuidedReview(view, choices, providers[site].name, facts.map(item => item.content), {
        groups: facts.map(item => item.group), primary: changePrimary,
        saved(_result, contents, node) {
          localStorage.setItem(importedKey + ':' + site, 'yes');
          const turn = button(t('Continue', 'Weiter'), async () => {
            await tourMessage('example-type', { example: sample(contents) });
            const result = await tourMessage('memory');
            if (result.state === 'opened') { continueTour = true; shell.close(); }
            else view.report(result, output);
          }, true);
          changePrimary(turn);
          if (node.querySelector('button')) node.querySelector('button')?.focus();
        },
      });
    }
    const manual = button(t('Paste manually', 'Manuell einfügen'), () => { input.hidden = false; reply.focus(); });
    input.hidden = true;
    const check = button(t('Review memories and preferences', 'Erinnerungen und Vorlieben prüfen'), async () => {
      try { await review(reply.value); }
      catch { output.textContent = t('bleib couldn’t read that reply.', 'bleib konnte die Antwort nicht lesen.'); }
    }, true);
    reply.addEventListener('input', () => { if (reply.value.trim() && primary !== check) changePrimary(check); });
    primary = button(t('Paste answer', 'Antwort einfügen'), async () => {
      const access: chrome.permissions.Permissions = { permissions: ['clipboardRead'] };
      const request = !pasteAllowed;
      try {
        if (request && !await chrome.permissions.request(access)) throw new Error('Clipboard access declined');
        let text: string;
        try {
          if (!shell.open || !document.hasFocus()) return;
          text = await navigator.clipboard.readText();
        }
        finally { if (!FIREFOX) await chrome.permissions.remove(access); }
        if (shell.open && document.hasFocus()) await review(text);
      } catch {
        if (!shell.open) return;
        output.textContent = t('Paste the copied answer into the field below.', 'Füge die kopierte Antwort in das Feld ein.');
        input.hidden = false;
        reply.focus();
      }
    }, true);
    primary.autofocus = true;
    shell.addEventListener('close', () => {
      if (!continueTour) void tourMessage('clear');
      leave();
    }, { once: true });
    return { body: [output, input, manual, choices], primary };
  });
  sheet.classList.add('import-review-sheet');
}

async function finish(view: OwnerView) {
  const t = translate(view);
  const questions = () => {
    if (!localStorage.getItem(questionsKey)) {
      localStorage.setItem(questionsKey, 'yes');
      void askQuestions(view, true);
    }
  };
  if (localStorage.getItem(pinnedKey) || typeof chrome.action.getUserSettings !== 'function') {
    questions();
    return;
  }
  const settings = await chrome.action.getUserSettings().catch(() => undefined);
  if (settings?.isOnToolbar !== false) {
    if (settings?.isOnToolbar === true) localStorage.setItem(pinnedKey, 'yes');
    questions();
    return;
  }
  dialog(view, t('Pin bleib so it’s one click away', 'Hefte bleib an, damit du es mit einem Klick öffnest'), shell => {
    const open = () => { localStorage.setItem(pinnedKey, 'yes'); shell.close(); questions(); };
    const report = alert();
    const done = completeButton(t('Done', 'Fertig'), t('Pinned', 'Angeheftet'), async () => {
      const result = await chrome.action.getUserSettings().catch(() => undefined);
      if (!result?.isOnToolbar) {
        report.textContent = t('Open Extensions and pin bleib.', 'Öffne „Erweiterungen“ und hefte bleib an.');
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
    return [glyphs, element('p', t('Open Extensions in the toolbar and pin bleib.', 'Öffne „Erweiterungen“ in der Symbolleiste und hefte bleib an.')),
      actions(done, button(t('Not now', 'Nicht jetzt'), open)), report, actionsNext];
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
  return [element('p', label, 'secondary'), actions(button(t('Add your export', 'Export hinzufügen'), () => importDialog(view, site, true)),
    button(t('Dismiss', 'Ausblenden'), async () => { await tourMessage('export-dismiss', { site }); await view.reload(); }))];
}
