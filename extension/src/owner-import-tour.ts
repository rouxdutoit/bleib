import { importLimit } from '../../wallet/src/provider-reply';
import { providerTextAccess } from './provider-consent';
import { importDialog } from './owner-import';
import { ownerCall, ownerMessage } from './owner-transport';
import { dialog, type OwnerView } from './owner-controls';
import { autoReadReply, providers, sites, type Site } from './providers';
import { arrivalKey, broughtFrom, readChecklist, tourKey } from './import-checklist';
import { importInterruption } from './import-interruption';
import { recordImported } from './tip-catalog';
import { actions, button, element, link } from './ui/elements';
import { alert, field, fieldError, progress, select } from './ui/forms';
import { confirmDiscard } from './ui/dialog';
import { notification, ownerIcon, providerIcon, listRows, rowContent, rowList, textPair } from './ui/layout';
import { drawTick } from './ui/icons';
import { lastAddition, occupiedKey, summary, type Arrival, type LiveRun } from './import-progress';

const translate = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
const tourMessage = (action: string, values: Record<string, unknown> = {}) => ownerMessage({ action: 'tour-' + action, ...values });
const signedInKey = 'aiSignedInV1';
type Pending = { provider: string; count: number };

export function importCard(view: OwnerView, entries: { id: string; addedAt?: number }[]) {
  // Read the wallet once per opening, including older imports and memories saved later from Review.
  const dates = new Map(entries.map(entry => [entry.id, entry.addedAt]));
  const sources = entries.length ? ownerCall({ action: 'import-sources' }).then(reply =>
    (reply.value ?? []) as { source: string; items: { id: string }[] }[]) : [];
  const t = translate(view);
  const title = t('Bring your memories', 'Erinnerungen mitnehmen');
  const root = element('div', '', 'memory-detail-content import-card');
  const intro = element('p', '', 'secondary');
  const rows = listRows();
  rows.classList.add('import-checklist');
  rows.setAttribute('aria-live', 'polite');
  const output = alert();
  root.append(element('h2', title, 'memory-detail-title'), intro, rowList('', rows), privacyNotice(view), output);
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function paint() {
    const ticket = ++generation;
    const [session, stored, access, pending, imports] = await Promise.all([
      chrome.storage.session.get([tourKey, signedInKey, occupiedKey]), chrome.storage.local.get(sites.map(arrivalKey)),
      Promise.all(sites.map(providerTextAccess)), ownerCall({ action: 'pending-imports' }), sources,
    ]);
    if (ticket !== generation || !root.isConnected) return;
    const run = session[tourKey] as LiveRun | undefined;
    const seen = session[signedInKey] as Partial<Record<Site, boolean>> | undefined;
    const interruption = importInterruption(run, Date.now());
    const live = run && !interruption && ['draft', 'occupied', 'waiting', 'sent'].includes(run.stage) ? run.site : undefined;
    clearTimeout(timer);
    if (live && run?.expires && run.stage !== 'sent') timer = setTimeout(() => void paint(), run.expires - Date.now() + 1);
    const old = readChecklist(localStorage, sites);
    const cells = sites.map((site, index) => {
      const result = stored[arrivalKey(site)] as Arrival | undefined;
      const name = providers[site].name;
      const pendingCount = ((pending.value ?? []) as Pending[]).reduce((sum, item) => sum + (item.provider === name ? item.count : 0), 0);
      const source = imports.find(item => item.source === name);
      const last = lastAddition(source?.items ?? [], dates);
      if (last || result?.last) {
        const key = 'importedProvidersV1:' + site;
        if (!localStorage.getItem(key)) { localStorage.setItem(key, 'yes'); void recordImported(name); }
      }
      return { site, name, ...summary(view.language, result, pendingCount,
        { last, count: old?.done[site], added: broughtFrom(localStorage, sites, site), empty: old?.empty?.includes(site) }),
        allowed: access[index] === 'allowed', signedOut: seen?.[site] === false };
    });
    // While an AI is being asked, the line names that AI, not the one after it (0.10.3 storyboard review).
    const next = cells.find(cell => cell.site === run?.site) ??
      cells.find(cell => !cell.asked && cell.allowed && !cell.signedOut);
    const name = next?.name ?? t('each AI', 'jede KI');
    // Say before the first chat that bleib adds to chats on its own, so the first “About me” line is no surprise.
    // One sentence per line, so the second starts its own line.
    intro.replaceChildren(t(`bleib asks ${name} for everything it remembers about you and adds the answer here.`,
      `bleib fragt ${name} nach allem, was es über dich weiß, und fügt die Antwort hier hinzu.`), document.createElement('br'),
    t('Then bleib adds what fits to your chats, and asks first for anything private.',
      'Danach ergänzt bleib in deinen Chats, was passt, und fragt bei Privatem vorher nach.'));
    const focus = rows.contains(document.activeElement) ? document.activeElement?.closest('li')?.dataset.site : undefined;
    rows.replaceChildren(...cells.map(cell => {
      const { site, name, asked, added, signedOut, allowed } = cell;
      const row = element('li', '', 'import-checklist-row');
      row.dataset.site = site;
      const marker = element('span', '', 'import-checklist-state done');
      const active = site === live;
      const paused = run?.site === site && interruption;
      const status = active ? t(`Asking ${name}…`, `${name} wird gefragt …`) : !allowed ? t('Off', 'Aus')
        : run?.site === site && run.stage === 'unread' ? t('Couldn’t read this answer', 'Antwort nicht lesbar')
        : session[occupiedKey] === site ? t('Has an unsent message. Send or clear it, then Ask Again.',
          'Hat eine ungesendete Nachricht. Sende oder lösche sie, dann erneut fragen.') : cell.text;
      if (active) marker.append(progress(status));
      else if (added) marker.append(drawTick());
      rowContent(row, providerIcon(site), textPair(name, status));
      row.append(marker);
      if (active) return row;
      const action = paused === 'locked' ? 'resume' : signedOut ? 'sign-in' : paused ? 'retry' : 'start';
      const label = action === 'resume' ? t('Continue Import', 'Import fortsetzen') : signedOut ? t('Sign In…', 'Anmelden …')
        : asked || paused || session[occupiedKey] === site || run?.stage === 'unread' && run.site === site ? t('Ask Again', 'Erneut fragen') : t(`Ask ${name}…`, `${name} fragen …`);
      const control = button(label, async () => {
        output.replaceChildren();
        const result = await tourMessage(action, { site, language: view.language });
        if (result.state !== 'opened' && result.state !== 'owner_ok') view.report(result, output);
      }, !live && cell === next && !paused);
      control.disabled = !allowed || Boolean(live);
      control.setAttribute('aria-description', name);
      row.append(control);
      return row;
    }));
    const review = view.stage.parentElement?.querySelector('[data-owner-route=review]');
    const count = ((pending.value ?? []) as Pending[]).reduce((sum, item) => sum + item.count, 0);
    if (review && count) {
      const badge = review.querySelector('.nav-count') ?? review.appendChild(element('span', '', 'nav-count'));
      badge.textContent = String(count);
    }
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', title);
    if (focus) rows.querySelector<HTMLButtonElement>(`[data-site="${focus}"] button`)?.focus();
  }
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (!root.isConnected) { chrome.storage.onChanged.removeListener(changed); clearTimeout(timer); return; }
    if (area === 'session' && (changes[tourKey] || changes[signedInKey] || changes[occupiedKey]) ||
        area === 'local' && sites.some(site => changes[arrivalKey(site)])) void paint();
  };
  chrome.storage.onChanged.addListener(changed);
  void paint();
  return root;
}

const mac = () => /Mac/u.test(navigator.platform);

// Setup Assistant's privacy line above the buttons: what goes where, in one sentence, and the plain-words sheet.
function privacyNotice(view: OwnerView) {
  const t = translate(view);
  const notice = element('div', '', 'import-privacy');
  const glyph = ownerIcon('lock');
  glyph.setAttribute('aria-hidden', 'true');
  const line = element('p', t('Your memories stay on this device. Nothing goes to bleib.',
    'Deine Erinnerungen bleiben auf diesem Gerät. Nichts geht an bleib.'), 'secondary');
  // A link in the sentence's style, as Setup Assistant's "See how your data is managed…".
  const more = element('a', t('How bleib handles your data…', 'So geht bleib mit deinen Daten um …'), 'import-privacy-link');
  more.href = '#';
  more.addEventListener('click', event => { event.preventDefault(); dataSheet(view, sites); });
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
      [t('What is sent', 'Was gesendet wird'), t('When you ask an AI, bleib sends one question from your account in a new chat.',
        'Wenn du eine KI fragst, sendet bleib eine Frage aus deinem Konto in einem neuen Chat.')],
      [t('To whom', 'An wen'), t('Only to that AI. Nothing goes to bleib or anyone else.', 'Nur an diese KI. Nichts geht an bleib oder an andere.')],
      [t('What bleib reads', 'Was bleib liest'), readDisclosure(view, selected)],
      [t('What is kept, and where', 'Was gespeichert wird und wo'), t(`bleib saves memories in this browser on ${place}. You can remove them from your bleib.`,
        `bleib speichert Erinnerungen in diesem Browser auf ${place}. Du kannst sie aus deinem bleib entfernen.`)],
      [t('If bleib can’t read the answer', 'Wenn bleib die Antwort nicht lesen kann'), t('You can paste the answer in Settings.',
        'Du kannst die Antwort in den Einstellungen einfügen.')],
    ];
    const list = element('dl', '', 'data-plain');
    for (const [term, detail] of items) list.append(element('dt', term), element('dd', detail));
    return [list, link(t('Privacy at bleib.dev', 'Datenschutz auf bleib.dev'), view.language === 'de' ? 'https://bleib.dev/de/datenschutz' : 'https://bleib.dev/privacy', true)];
  }, view.language === 'de' ? 'Fertig' : 'Done');
}

// Only an explicit Settings or provider menu action opens the manual fallback.
export function addAnswer(view: OwnerView, site: Site = 'chatgpt') {
  const t = translate(view);
  dialog(view, t('Add an AI’s answer', 'Antwort einer KI hinzufügen'), shell => {
    const provider = select(sites.map(key => [key, providers[key].name]), site);
    const body = element('textarea', '', 'paste-field');
    body.rows = 6;
    body.spellcheck = false;
    body.autofocus = true;
    const setName = () => {
      const name = providers[provider.value as Site].name;
      body.placeholder = t(`Paste ${name}’s answer here`, `Füge hier die Antwort von ${name} ein`);
      body.setAttribute('aria-label', body.placeholder);
    };
    setName();
    provider.addEventListener('change', setName);
    const issue = fieldError(body);
    const output = alert();
    let saving = false;
    const add = button(t('Add This Answer', 'Diese Antwort hinzufügen'), async () => {
      if (saving) return;
      saving = true;
      try {
        const result = body.value.length > importLimit ? { state: 'invalid' } :
          await tourMessage('manual', { site: provider.value, text: body.value, language: view.language });
        if (result.state === 'invalid') {
          issue.show(t('Paste a list of memories from this AI.', 'Füge eine Liste mit Erinnerungen dieser KI ein.'));
          body.focus();
        } else if (result.state === 'opened') {
          shell.close();
          location.hash = 'import-done';
        } else view.report(result, output);
      } finally { saving = false; }
    }, true);
    add.disabled = true;
    body.addEventListener('input', () => {
      add.disabled = !body.value.trim();
      issue.clear();
      const named = /"source"\s*:\s*"(chatgpt|claude|gemini)"/u.exec(body.value)?.[1];
      if (named && body.value.includes('bleib-import')) { provider.value = named; setName(); }
    });
    shell.addEventListener('cancel', event => {
      if (!body.value.trim() && !saving) return;
      event.preventDefault();
      if (!saving) confirmDiscard(shell, {
        title: t('Discard this import?', 'Diesen Import verwerfen?'),
        detail: t('This answer hasn’t been saved.', 'Diese Antwort wurde noch nicht gespeichert.'),
        keep: t('Keep Editing', 'Weiter bearbeiten'), discard: t('Discard', 'Verwerfen'),
      }, () => shell.close());
    });
    shell.addEventListener('close', () => { body.value = ''; }, { once: true });
    return { body: [field(view.copy.from, provider), body, issue.root, output], primary: add };
  });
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
