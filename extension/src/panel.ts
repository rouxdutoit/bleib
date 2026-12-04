import { showRecentSaves } from './recent-saves-view';
import { deutsch, english, kindLabels } from './owner-copy';
import { focusLockDefault, lockHead, unsupportedLock, vaultUnlockControls } from './vault-lock-view';
import { vaultError } from './vault-copy';
import type { VaultStatus } from './vault-onboarding';
import { watchActivity } from './vault-activity';
import { PreviewSession } from './preview-session';
import { consentKey, providerTextAccess } from './provider-consent';
import { readMirrored } from './policy-mirror';
import { appRequestCard, watchAppRequests } from './mcp-view';
import { siteAccessPopup, type PopupSubview } from './site-access-view';
import { complete, completeButton, waitForCompletion } from './ui/button-state';
import { field, inlineProgress, input, searchField, symbolPill } from './ui/forms';
import { brandLockup } from './ui/brand';
import { detailHeading, notification, panel as card, rowContent, status, textPair } from './ui/layout';
import { markIcon } from './ui/owner-symbols';
import { showTip, visibleTip } from './ui/tips';
import { tipContents, tipRules } from './tip-catalog';
import { duration } from './ui/position';
import { copy, language, statusPlace, statusText } from './copy';
import { actions, button, buttonLabel, element, iconButton, setLines } from './ui/elements';
import { materialSymbol } from './ui/icons';
import { commandKey, lockTooltip } from './lock-keys';
import { send } from './messages';
import { reportCopy } from './page-report';
import { announcer } from './ui/announcer';
import { memoryGuide } from './memory-guide';
import { providers, sites, type Site } from './providers';
import { everyAIImported, progress, readChecklist } from './import-checklist';
import { candidateFact } from './detect';
import { tellNotes, toldGroup, toldTitle, type TellOutcome, type Told } from './tell-bleib';
import { pill } from './cards';
import { shortLabel } from './short-label';
import { cardPills, pillRemove } from './ui/bleib-card';
import { watchAccent } from './ui/appearance';

document.documentElement.lang = language;
watchAccent(accent => { document.documentElement.dataset.accent = accent; });
const app = document.querySelector<HTMLElement>('#app')!;

// A status line that names a place ends in the button that opens it.
function report(output: HTMLElement, state: string, text = statusText(state)) {
  const place = statusPlace(state);
  output.replaceChildren(document.createTextNode(text + (place ? ' ' : '')), ...(place ? [button(place.label, async () => {
    const result = await send({ action: place.action, ...place.values });
    if (result.state === 'opened') window.close();
  })] : []));
}

function action(type: string, title: string, output: HTMLElement, values?: Record<string, unknown>, primary = false) {
  return button(title, async () => {
    const result = await send({ action: type, ...values });
    if (result.state !== 'opened') report(output, result.state);
  }, primary);
}

let refreshAppRequest: (() => Promise<void>) | undefined;

// Lock trails the header, as the toolbar's trailing Lock in the bleib window, with the browser key in its tooltip.
function popupLock(output: HTMLElement) {
  const lock = iconButton(language === 'de' ? 'Sperren' : 'Lock', materialSymbol('lock'), async () => {
    const result = await send({ action: 'lock-now' });
    if (result.state !== 'locked') report(output, result.state);
  });
  lock.classList.add('plain', 'toolbar-lock');
  lock.title = lockTooltip(language);
  void commandKey('lock', language).then(key => {
    lock.title = lockTooltip(language, key);
    if (key) lock.setAttribute('aria-keyshortcuts', key.keys);
  });
  return lock;
}
const setupTitle = language === 'de' ? 'bleib einrichten' : 'Set Up bleib';

// Search text that reads as a sentence, or that nothing matches, is something to tell bleib.
function tellable(query: string, matched: number) {
  const text = query.trim();
  const sentence = /\s/u.test(text) && (/[.!]$/u.test(text) || Boolean(candidateFact(text)) || text.split(/\s+/u).length >= 4);
  return sentence || !matched ? tellNotes(text, language) : undefined;
}

function memorySearch(output: HTMLElement) {
  const de = language === 'de';
  const search = searchField(de ? 'Erinnerungen suchen' : 'Search memories', 120, de ? 'Suche leeren' : 'Clear Search', de ? 'Suchen' : 'Search');
  const results = element('div', '', 'module-list popup-search-results');
  const root = element('div', '', 'stack');
  // The count is spoken from a status mounted with the field.
  const live = announcer();
  root.append(search.root, results, live.node);
  let revision = 0;
  let timer: ReturnType<typeof setTimeout>;
  let loading: ReturnType<typeof setTimeout>;
  let matches: { id: string; title?: string; kind?: string; private?: true }[] = [];
  const copyMemory = async ({ id }: { id: string }) => {
    const version = revision;
    const result = await send({ action: 'popup-memory', id });
    if (version !== revision || !root.isConnected) return;
    try {
      if (result.state !== 'owner_ok' || typeof result.value !== 'string') throw new Error();
      await navigator.clipboard.writeText(result.value);
      output.replaceChildren(notification(de ? 'Erinnerung kopiert.' : 'Memory copied.'));
    } catch { report(output, 'locked', de ? 'Öffne dein bleib, um zu kopieren.' : 'Open your bleib to copy.'); }
  };
  async function refresh(query: string, version: number) {
    loading = setTimeout(() => {
      if (version === revision && root.isConnected) results.replaceChildren(inlineProgress(de ? 'Erinnerungen werden gesucht …' : 'Looking for memories…'));
    }, duration(root, '--busy-delay'));
    const result = await send({ action: 'popup-search', query, language });
    if (version !== revision || !root.isConnected) return;
    clearTimeout(loading);
    if (result.state !== 'owner_ok') { results.replaceChildren(); return; }
    matches = result.value as typeof matches;
    const count = matches.length;
    const offered = tellable(query, count);
    const none = de ? 'Keine Ergebnisse' : 'No Results';
    live.say(offered && !count ? `${none}. ${de ? `„${query.trim()}“ in bleib speichern` : `Save “${query.trim()}” to bleib`}`
      : !count ? none
      : de ? `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'}` : `${count} ${count === 1 ? 'memory' : 'memories'}`);
    results.replaceChildren(...matches.map(memory => {
      // A private memory shows its category; the first click reveals it, as the Passwords menu reveals a password.
      const masked = (memory.private ? `${kindLabels[(memory.kind ?? 'private') as keyof typeof kindLabels]?.[de ? 1 : 0] ?? ''} · ${de ? 'Privat' : 'Private'}` : '');
      let revealed = !memory.private;
      const show = (title: string) => {
        control.replaceChildren(buttonLabel(title), element('span', de ? 'Kopieren' : 'Copy', 'secondary'));
        control.setAttribute('aria-label', (de ? 'Kopieren: ' : 'Copy: ') + title);
      };
      const control = button(memory.title ?? masked, async () => {
        if (revealed) { await copyMemory(memory); return; }
        const result = await send({ action: 'popup-memory', id: memory.id });
        if (result.state !== 'owner_ok' || typeof result.value !== 'string') return;
        revealed = true;
        show(result.value.split('\n')[0]!.slice(0, 120));
      });
      if (memory.private) {
        control.replaceChildren(buttonLabel(masked), element('span', de ? 'Anzeigen' : 'Show', 'secondary'));
        control.setAttribute('aria-label', (de ? 'Anzeigen: ' : 'Show: ') + masked);
      } else show(memory.title!);
      return control;
    }));
    // A sentence, or text nothing matches, can be told to bleib right here: its row leads and Return saves it. When
    // nothing matches, Spotlight's "No Results" says so first.
    if (offered) results.prepend(tellRow(query, offered));
    if (!count) results.prepend(element('p', none, 'status'));
  }
  const tellRow = (query: string, notes: string[]) => {
    const text = query.trim();
    const shown = text.length > 60 ? text.slice(0, 59).trimEnd() + '…' : text;
    const control = button('', () => tell(notes));
    control.classList.add('popup-tell');
    control.append(buttonLabel(de ? `„${shown}“ in bleib speichern` : `Save “${shown}” to bleib`));
    control.setAttribute('aria-label', de ? `„${text}“ in bleib speichern` : `Save “${text}” to bleib`);
    return control;
  };
  // Saved at once, in place: the field clears for the next thing, and the card's pills undo, as in Tell bleib. A line
  // that looks like a password or key is not saved: a calm line says why, with Save Anyway.
  async function tell(notes: string[], anyway = false) {
    const version = ++revision;
    clearTimeout(timer);
    clearTimeout(loading);
    const saved: { told: Told; note: string }[] = [];
    const held: string[] = [];
    let duplicate = false;
    for (const note of notes) {
      const result = await send({ action: 'popup-tell', note, ...(anyway && { anyway: true }) });
      if (result.state !== 'owner_ok') { report(output, result.state === 'locked' ? 'locked' : 'request_failed'); return; }
      const outcome = result.value as TellOutcome;
      if (outcome.state === 'saved') saved.push({ told: outcome, note });
      else if (outcome.state === 'secret') held.push(note);
      else duplicate = true;
    }
    if (version !== revision || !root.isConnected) return;
    if (!held.length) search.setValue('');
    matches = [];
    const warning = held.length ? secretWarning(held) : undefined;
    results.replaceChildren(...(saved.length ? [toldCard(saved)] : []), ...(warning ? [warning.node] : []),
      ...(duplicate ? [element('p', de ? 'Schon in deinem bleib.' : 'Already in your bleib.', 'status')] : []));
    live.say([saved.length ? toldTitle(cardGroup(saved), language) : '', warning?.text ?? '',
      duplicate ? de ? 'Schon in deinem bleib.' : 'Already in your bleib.' : ''].filter(Boolean).join(' '));
    search.control.focus();
  }
  const secretWarning = (held: string[]) => {
    const text = de ? 'Sieht aus wie ein Passwort oder Schlüssel, darum hat bleib es nicht gespeichert.'
      : 'Looks like a password or key, so bleib didn’t save it.';
    const anyway = button(de ? 'Trotzdem speichern' : 'Save Anyway', () => tell(held, true));
    anyway.classList.add('plain');
    // The popup's status row with its one trailing button, as the tab status draws it.
    const node = element('p', '', 'popup-status popup-secret');
    node.append(element('span', text), anyway);
    return { node, text };
  };
  const cardGroup = (saved: { told: Told }[]) => {
    const groups = new Set(saved.map(item => toldGroup(item.told)));
    return groups.size === 1 ? [...groups][0]! : 'everyday';
  };
  const toldCard = (saved: { told: Told; note: string }[]) => {
    const card = notification(toldTitle(cardGroup(saved), language), cardPills(...saved.map(item => {
      const memory = toldGroup(item.told) === 'rule' ? symbolPill(item.note, 'checklist')
        : pill('', item.told.kind, shortLabel(item.note, item.told.kind, language));
      pillRemove(memory, (de ? deutsch : english).undo + ': ' + item.note, async () => {
        const result = await send({ action: 'popup-untell', id: item.told.id });
        if (result.state !== 'owner_ok' || (result.value as { state?: string }).state !== 'undone') {
          setLines(output, de ? 'Das hat sich seit dem Speichern geändert.' : 'That has changed since you saved it.');
          return;
        }
        memory.remove();
        if (!card.querySelector('.pill')) card.remove();
        search.control.focus();
      });
      return memory;
    })));
    card.classList.add('popup-told');
    return card;
  };
  search.control.addEventListener('input', () => {
    const version = ++revision;
    matches = [];
    results.replaceChildren();
    clearTimeout(timer);
    clearTimeout(loading);
    if (search.control.value.trim()) timer = setTimeout(() => { void refresh(search.control.value, version); }, 45);
  });
  search.control.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing) return;
    if (event.key === 'ArrowDown' && results.querySelector('button')) {
      event.preventDefault();
      results.querySelector('button')?.focus();
    } else if (event.key === 'Escape' && search.control.value) {
      event.preventDefault();
      search.control.value = '';
      search.control.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (event.key === 'Enter' && search.control.value.trim()) {
      event.preventDefault();
      void (async () => {
        const query = search.control.value;
        clearTimeout(timer);
        const version = ++revision;
        if (!matches.length) { clearTimeout(loading); await refresh(query, version); }
        if (version !== revision) return;
        const notes = tellable(query, matches.length);
        if (notes) await tell(notes);
        else if (matches[0]) await copyMemory(matches[0]);
      })();
    }
  });
  results.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Escape'].includes(event.key) || !(event.target instanceof HTMLButtonElement)) return;
    event.preventDefault();
    const rows = [...results.querySelectorAll('button')];
    const index = rows.indexOf(event.target);
    const next = event.key === 'ArrowDown' ? rows[index + 1] : event.key === 'ArrowUp' ? rows[index - 1] : undefined;
    (next ?? search.control).focus();
  });
  return { root, focusForSearch: search.focusForSearch };
}

// Locked, the popup is the bleib window's lock card sized to the popover, and unlocks in place as the Passwords
// menu-bar window does: the mark, the state, the passkey or passphrase, and Other Ways to Unlock.
async function lockedPopup(module: HTMLElement) {
  const owner = language === 'de' ? deutsch : english;
  const head = lockHead(owner.lockedTitle, owner.locked);
  module.classList.add('lock-card', 'popup-locked');
  module.setAttribute('aria-labelledby', head.heading.id);
  module.replaceChildren(...head.nodes);
  const found = await send({ action: 'vault-status' });
  if (!module.isConnected) return;
  const report = (reply: { state: string }, output: HTMLElement = head.line) => {
    if (reply.state === 'owner_ok') return true;
    if (reply.state !== 'cancelled') setLines(output, vaultError(language, reply.state) ?? vaultError(language, 'request_failed')!);
    return false;
  };
  if (found.state === 'wallet_format') {
    unsupportedLock(module, language, language === 'de' ? 'In bleib neu beginnen' : 'Start Over in bleib', () => {
      void send({ action: 'wallet' }).then(result => { if (result.state === 'opened') window.close(); });
    });
    focusLockDefault(module);
    return;
  }
  vaultUnlockControls({
    language, report,
    unlocked: async () => { if (module.isConnected) await popup(true, true); },
    // A file chooser would close the popup, so the recovery kit opens in the bleib window.
    recover: () => { void send({ action: 'unlock-recovery' }).then(result => { if (result.state === 'opened') window.close(); }); },
  }, module, head, found.state === 'owner_ok' ? found.value as VaultStatus : undefined);
  focusLockDefault(module);
}

async function addDraftUndo(main: HTMLElement, recent: HTMLElement, output: HTMLElement) {
  if ((await send({ action: 'draft-undo-status' })).state !== 'undone' || !main.isConnected) return;
  const undo = button(language === 'de' ? 'Angaben entfernen' : 'Remove added details', async () => {
    const result = await send({ action: 'draft-undo' });
    report(output, result.state, result.state === 'undone' ? copy.draftRemoved : copy.notRemoved);
    undo.remove();
    output.tabIndex = -1;
    output.focus();
  });
  recent.after(undo);
}

async function popup(initialized: boolean, unlocked: boolean) {
  refreshAppRequest = undefined;
  const de = language === 'de';
  const output = element('div', '', 'popup-feedback');
  output.setAttribute('aria-live', 'polite');
  const title = element('h1', '', 'module-title');
  title.append(brandLockup());
  const header = element('div', '', 'popup-header');
  header.append(title);
  const list = element('div', '', 'module-list');
  const module = card(header);
  module.classList.add('popup-module');
  app.replaceChildren(module);
  if (!unlocked && initialized) {
    await lockedPopup(module);
    performance.mark('bleib-popup-interactive');
    return;
  }
  if (!unlocked) {
    // Before setup there is nothing to allow yet: one line and one primary.
    module.append(element('p', de ? 'Richte bleib ein, damit dein KI-Gedächtnis auf diesem Gerät bleibt.'
      : 'Set up bleib to keep your AI memory on this device.'),
      actions(action('wallet', setupTitle, output, undefined, true)), output);
    performance.mark('bleib-popup-interactive');
    return;
  }
  header.append(popupLock(output));
  // Commands are text-led and keep one order on every day, as macOS 27 menus hide item symbols.
  // Once every AI is in, Bring Your Memories leaves the popup; Review → Import keeps it.
  const shortcuts = ([
    ['wallet', copy.wallet],
    ['import-start', copy.bring],
    ['owner-settings', copy.setup],
  ] as const).filter(([route]) => route !== 'import-start' || !everyAIImported(localStorage, sites));
  // An unfinished import checklist reopens from here with its progress (Migration Assistant keeps its list).
  const checklist = readChecklist(localStorage, sites);
  const imported = checklist && progress(checklist, sites);
  const importDetail = imported ? (de ? `${imported.done} von ${imported.total} importiert` : `${imported.done} of ${imported.total} imported`) : undefined;
  for (const [route, label] of shortcuts) {
    list.append(rowContent(action(route, '', output), null, textPair(label, route === 'import-start' ? importDetail : undefined)));
  }
  void chatFillRow(list, output);
  const search = memorySearch(output);
  const main = element('div', '', 'popup-main');
  const access = FIXTURE_ORIGIN ? undefined : siteAccessPopup(language, popupSubview(module, header, main));
  if (access) list.append(access.row);
  const requests = element('div');
  requests.hidden = true;
  const summary = element('p', '', 'popup-status');
  const recent = element('div');
  main.append(requests, recent, search.root, summary, output, list);
  module.append(main);
  void showRecentSaves(recent, language);
  void addDraftUndo(main, recent, output);
  refreshAppRequest = async () => {
    const request = await appRequestCard(language);
    if (!requests.isConnected) return;
    requests.hidden = !request;
    requests.replaceChildren(...(request ? [request] : []));
  };
  void refreshAppRequest();
  void tabStatusRow(main, output);
  void whatsNewTell(main);
  search.focusForSearch();
  performance.mark('bleib-popup-interactive');
  const waiting = (await send({ action: 'tour-exports' })).value as Partial<Record<Site, { arrived?: boolean }>> | undefined;
  const site = waiting && sites.find(site => waiting[site]);
  if (site) {
    const name = providers[site].name;
    const label = waiting[site]?.arrived ? (de ? `Dein Export von ${name} ist da.` : `Your ${name} export is here.`) :
      (de ? `Dein Export von ${name} steht noch aus` : `Waiting for your ${name} export`);
    const dismiss = button(de ? 'Ausblenden' : 'Dismiss', async () => {
        if ((await send({ action: 'tour-export-dismiss', site })).state === 'owner_ok') notice.remove();
      });
    dismiss.classList.add('plain');
    const notice = notification(label, actions(dismiss,
      action('tour-open-export', de ? 'Export hinzufügen' : 'Add Your Export', output, { site }, waiting[site]?.arrived === true)));
    main.append(notice);
  }
  const protection = site ? undefined : await send({ action: 'needs-protection' });
  // Until an AI is allowed bleib does nothing in chats; a tip says so and points at Use bleib with an AI, which keeps its place.
  const noAI = access ? !(await Promise.all(sites.map(site => providerTextAccess(site)))).includes('allowed') : false;
  // One tip at a time: Protect your bleib when it is due, else choosing the AIs, else Connect an app for someone who
  // codes with AIs.
  if (!site && module.isConnected) {
    const shown = await showTip(tipRules, 'popup', tipContents(language, {
      protect: async () => { await send({ action: 'owner-backup' }); },
      'connect-app': async () => { await send({ action: 'access' }); },
    }, { passphrase: protection?.value === 'passphrase' }), { mount: node => main.append(node) },
    { protect: protection?.state === 'tip', 'popup-chat-access': noAI });
    // The offer counts as made only once its tip is on screen, as in the window.
    if (shown && visibleTip() === 'protect') await send({ action: 'protection-shown' });
  }
  const result = await send({ action: 'review-status' });
  if (!module.isConnected) return;
  if (result.count) weeklyLine(summary, 'review_waiting', copy.weekly(result.count));
  else if (result.week?.agents) weeklyLine(summary, 'week_shared', copy.week(result.week.agents, result.week.facts, result.week.privacy));
  else summary.textContent = result.week ? copy.week(0, 0, 'ordinary') : '';
}

// The weekly line ends in the quiet button for the place it is about: Review, or the receipts in Activity.
function weeklyLine(summary: HTMLElement, state: string, text: string) {
  const place = statusPlace(state)!;
  const open = button(place.label, async () => {
    if ((await send({ action: place.action, ...place.values })).state === 'opened') window.close();
  });
  open.classList.add('plain');
  summary.replaceChildren(element('span', text), open);
}

// L3: the active AI tab's status, first under the title like a Control Center module's status line, ending in the
// button that changes it. A tab that isn't an AI shows nothing.
async function tabStatusRow(main: HTMLElement, output: HTMLElement) {
  const found = await send({ action: 'popup-tab-status' });
  const site = found.state === 'ready' ? found.site as Site | undefined : undefined;
  if (!site || !main.isConnected) return;
  const de = language === 'de';
  const name = providers[site].name;
  const close = (result: { state: string }) => { if (result.state === 'opened') window.close(); else report(output, result.state); };
  const allow = button(de ? 'Erlauben …' : 'Allow…', async () => close(await send({ action: 'open-place', place: 'chatAccess' })));
  // Resume resumes: it lifts "Not on This Site", then turns this AI's chat access back on where the browser still
  // allows the site (Chat Access switched off pauses it). Only when the browser's own permission is gone does it open
  // Chat Access, where the browser can be asked.
  const resume = button(de ? 'Fortsetzen' : 'Resume', async () => {
    await send({ action: 'ask-preference-change', change: { type: 'restore-site', host: new URL(providers[site].origin).host } });
    let after = await send({ action: 'popup-tab-status' });
    if (after.value === 'paused-on-site' && (await send({ action: 'consent-accept', site })).state === 'consent_granted')
      after = await send({ action: 'popup-tab-status' });
    if (after.value === 'paused-on-site' || after.value === 'needs-access') close(await send({ action: 'open-place', place: 'chatAccess' }));
    else void tabStatusRow(main, output).then(() => row.remove());
  });
  // An AI disconnected in Settings turns back on here, for every account of that AI.
  const turnOn = button(de ? 'Einschalten' : 'Turn On', async () => {
    const result = await send({ action: 'popup-reconnect' });
    if (result.state === 'updated') void tabStatusRow(main, output).then(() => row.remove());
    else report(output, result.state);
  });
  // Report a Page Change opens bleib's own small window with the report to copy (founder).
  const reportLink = button(reportCopy(language).open, async () => {
    const opened = await send({ action: 'open-report', sites: [site] });
    if (opened.state === 'opened') window.close();
    else report(output, opened.state);
  });
  const states: Record<string, [string, HTMLElement?]> = {
    active: [de ? `Aktiv in ${name}` : `Active on ${name}`],
    'paused-on-site': [de ? `In ${name} pausiert` : `Paused on ${name}`, resume],
    'needs-access': [de ? `bleib braucht Zugriff auf ${name}` : `bleib needs access to ${name}`, allow],
    disconnected: [de ? `bleib ist für ${name} ausgeschaltet` : `bleib is off for ${name}`, turnOn],
    'page-changed': [de ? `${name} hat seine Seite geändert` : `${name} changed its page`, reportLink],
  };
  const state = states[String(found.value)];
  if (!state) return;
  const [text, control] = state;
  control?.classList.add('plain');
  const row = rowContent(element('div', '', 'popup-tab-status'), markIcon(), textPair(text), control);
  row.dataset.tabStatus = String(found.value);
  main.prepend(row);
}

// L10: a new default or automatic behaviour is told once, here or in the bleib window, whichever opens first.
async function whatsNewTell(main: HTMLElement) {
  const found = await send({ action: 'whats-new' });
  const entry = found.state === 'ready' ? found.value as { id: string; text: Record<'en' | 'de', string>; settings?: string } : undefined;
  if (!entry || !main.isConnected) return;
  void send({ action: 'whats-new-dismiss', id: entry.id });
  const place = entry.settings?.split('/')[1];
  const settings = place ? [actions(button(language === 'de' ? 'Einstellungen' : 'Settings', async () => {
    if ((await send({ action: 'open-place', place })).state === 'opened') window.close();
  }))] : [];
  main.prepend(notification(entry.text[language], ...settings));
}

// Use from bleib in this chat leads the rows while the active tab is a chat bleib may read, as Passwords' AutoFill entry;
// the other rows keep their order under it.
async function chatFillRow(list: HTMLElement, output: HTMLElement) {
  const found = await send({ action: 'popup-site' });
  const site = found.state === 'ready' ? found.site as Site | undefined : undefined;
  if (!site || await providerTextAccess(site) !== 'allowed' || !list.isConnected) return;
  const fill = button('', async () => {
    const result = await send({ action: 'popup-chat-fill' });
    if (result.state === 'opened') window.close();
    else report(output, result.state);
  });
  const label = language === 'de' ? 'In diesem Chat aus bleib einfügen' : 'Use from bleib in this chat';
  list.prepend(rowContent(fill, null, textPair(label)));
}

// The site-access subview replaces the popup's main rows and puts a 32 px Back in the header (Passwords menu bar).
function popupSubview(module: HTMLElement, header: HTMLElement, main: HTMLElement): PopupSubview {
  const brand = [...header.children];
  let view: HTMLElement | undefined;
  let back: (() => void) | undefined;
  module.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !back || event.defaultPrevented) return;
    event.preventDefault();
    back();
  });
  return {
    show(title, content, leave) {
      back = leave;
      view?.remove();
      view = element('div', '', 'popup-subview');
      view.append(...content);
      header.replaceChildren(detailHeading(title, { label: language === 'de' ? 'Zurück' : 'Back', run: leave }));
      main.hidden = true;
      module.append(view);
    },
    hide() {
      back = undefined;
      view?.remove();
      view = undefined;
      header.replaceChildren(...brand);
      main.hidden = false;
    },
  };
}

async function options() {
  // Chat access lives in Settings → Chat Access; the browser's Extension options link goes there.
  // The offline fixtures keep this page as their consent surface.
  if (!FIXTURE_ORIGIN) { location.replace(chrome.runtime.getURL('owner.html#settings/chatAccess')); return; }
  const output = status();
  const prefs = element('section', '', 'card');
  prefs.append(element('h2', copy.siteSettings));
  for (const site of sites) {
    const toggle = input('', 'checkbox');
    toggle.checked = !await readMirrored(`muted:${site}`);
    toggle.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      if ((await send({ action: 'enable', site, enabled: toggle.checked })).state !== 'updated') {
        toggle.checked = !toggle.checked;
        setLines(output, copy.unavailable);
      }
    });
    prefs.append(field(providers[site].name, toggle));
  }
  const withdraw = button(copy.consentWithdraw, async () => {
    const result = await send({ action: 'consent-withdraw' });
    if (result.state === 'consent_required') window.location.reload();
    else setLines(output, copy.unavailable);
  });
  app.classList.add('stack');
  const title = element('h1');
  title.append(brandLockup());
  app.append(title, element('p', copy.optionsDesc),
    actions(action('wallet', copy.wallet, output, undefined, true)), output,
    prefs, actions(action('import-start', copy.bring, output), action('access', copy.access, output), withdraw),
    element('p', copy.sharingRules, 'secondary'), ...sites.map(site => memoryGuide(site)));
  const result = await send({ action: 'status' });
  report(output, result.state);
}

function fillForm() {
  const question = input('', 'text', 500);
  return { question, fields: [field(copy.topic, question)] };
}

function exactDraft(content: string, name: string, ticket: string, output: HTMLElement, clearPreview: () => void) {
  const label = element('h2', copy.previewLabel);
  label.id = 'draft-label';
  label.tabIndex = -1;
  const draft = element('pre', content);
  draft.dir = 'auto';
  draft.setAttribute('aria-labelledby', label.id);
  const insert = completeButton(copy.add, copy.added, async () => {
    const result = await send({ action: 'insert', ticket });
    if (result.state === 'inserted') {
      complete(insert);
      await waitForCompletion(insert);
      window.close();
    } else if (insert.isConnected) {
      clearPreview();
      report(output, result.state);
    }
  });
  return { label, content: [label, element('p', copy.fillCopy(name)), draft, actions(insert)] };
}

async function fill() {
  const output = status();
  const cancel = button(copy.cancel, () => window.close());
  const info = await send({ action: 'destination' });
  app.classList.add('stack');
  if (!info.site || !sites.includes(info.site)) {
    report(output, info.state);
    const title = element('h1');
    title.append(brandLockup());
    app.append(card(title, output, actions(cancel)));
    return;
  }
  const name = providers[info.site as Site].name;
  const { question, fields } = fillForm();
  const resultPanel = element('div', '', 'stack');
  const session = new PreviewSession();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let requesting = false;

  async function showPreview() {
    const version = clear();
    requesting = true;
    const result = await send({ action: 'preview', language, question: question.value.trim() });
    if (!session.current(version, !document.hidden)) return;
    requesting = false;
    if (result.state === 'approval_required' && result.grant_request_id) {
      setLines(output, copy.approval);
      resultPanel.append(actions(action('approve', copy.request, output, { id: result.grant_request_id }, true),
        button(copy.check, showPreview)));
    } else if (result.state === 'preview' && result.content && result.ticket && result.previewUntil &&
        session.current(version, !document.hidden, result.previewUntil)) {
      session.ticket = result.ticket;
      const preview = exactDraft(result.content + '\n' + question.value.trim(), name, result.ticket, output,
        clear);
      resultPanel.append(...preview.content);
      preview.label.focus();
      expiry = setTimeout(invalidate, result.previewUntil - Date.now());
      watchPreview(version, result.ticket, result.previewUntil);
    } else {
      report(output, result.state);
    }
  }

  function clear() {
    clearTimeout(timer);
    clearTimeout(expiry);
    requesting = false;
    resultPanel.replaceChildren();
    output.textContent = '';
    return session.clear();
  }

  function invalidate() {
    clear();
    if (!document.hidden) setLines(output, copy.changed);
  }

  function watchPreview(version: number, ticket: string, until: number) {
    timer = setTimeout(async () => {
      if (!session.current(version, !document.hidden)) return;
      if (until <= Date.now() || (await send({ action: 'preview-valid', ticket })).state !== 'ready') {
        if (session.current(version, !document.hidden)) invalidate();
      } else if (session.current(version, !document.hidden)) watchPreview(version, ticket, until);
    }, Math.max(0, Math.min(750, until - Date.now())));
  }

  const onStorage: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'session' && changes.vaultUnlock ||
        area === 'local' && (changes[consentKey] || changes[`muted:${info.site}`])) invalidate();
  };
  const onPermission = ({ origins }: chrome.permissions.Permissions) => {
    if (origins?.includes(providers[info.site as Site].origin + '/*')) invalidate();
  };
  chrome.storage.onChanged.addListener(onStorage);
  chrome.permissions.onRemoved.addListener(onPermission);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (requesting || session.ticket)) clear();
  });
  window.addEventListener('pagehide', () => {
    clear();
    chrome.storage.onChanged.removeListener(onStorage);
    chrome.permissions.onRemoved.removeListener(onPermission);
  }, { once: true });
  question.addEventListener('input', clear);
  app.append(element('h1', copy.fillTitle(name)), card(...fields,
    actions(button(copy.preview, showPreview, true), cancel), resultPanel, output));
}

async function openPanel() {
  if (document.body.classList.contains('fill')) return fill();
  const popupPage = document.body.classList.contains('popup');
  const ready = popupPage ? send({ action: 'setup-status' }) : undefined;
  const current = await send({ action: 'consent-status' });
  const state = await ready;
  const initialized = state?.state === 'ready' || state?.state === 'wallet_format';
  const unlocked = state?.state === 'ready' && (state.value as { unlocked?: boolean })?.unlocked === true;
  const showPanel = () => popupPage ? popup(initialized, unlocked) : options();
  // Before a vault exists, reading drafts means nothing, so the popup asks for setup alone.
  if (!FIXTURE_ORIGIN || current.state === 'consent_granted' || popupPage && !initialized) return showPanel();
  const output = status();
  if (current.state !== 'consent_required') setLines(output, copy.unavailable);
  const allow = button(copy.consentAllow, async () => {
    const result = await send({ action: 'consent-accept' });
    if (result.state !== 'consent_granted') {
      setLines(output, copy.unavailable);
      return;
    }
    app.replaceChildren();
    await showPanel();
    if (popupPage && initialized) return;
    app.querySelector('h1')?.setAttribute('tabindex', '-1');
    app.querySelector('h1')?.focus();
  }, true);
  app.append(card(element('h1', copy.consentTitle), element('p', copy.consentRead), element('p', copy.consentLocal), element('p', copy.consentFill),
    actions(allow, action('wallet', copy.wallet, output)), output));
  if (popupPage) performance.mark('bleib-popup-interactive');
  if (!document.body.classList.contains('popup')) {
    app.classList.add('stack');
    app.append(...sites.map(site => memoryGuide(site)));
  }
}

void openPanel();
if (document.body.classList.contains('popup')) watchAppRequests(() => { void refreshAppRequest?.(); });
if (document.body.classList.contains('popup')) watchActivity(document, () => send({ action: 'vault-activity' }));
if (document.body.classList.contains('popup')) chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session' || !changes.vaultUnlock) return;
  if (changes.vaultUnlock.oldValue && !changes.vaultUnlock.newValue) void popup(true, false);
  // Unlocked elsewhere (the bleib window, a chat's unlock window) while the lock card is up: the popup opens too.
  else if (!changes.vaultUnlock.oldValue && changes.vaultUnlock.newValue && app.querySelector('.popup-locked')) void popup(true, true);
});
