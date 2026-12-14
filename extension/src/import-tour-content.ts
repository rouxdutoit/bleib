import { canHandOffContext } from '../../wallet/src/draft-secrets';
import { bleibImportBlock, importPrompt } from '../../wallet/src/provider-reply';
import { answerBody, importSend, answerBaseline, answerWatcher, emptyBaseline, extendBaseline, findImportExchange, importAnswerText, recoverableReply, stillWriting, type AnswerBaseline } from './import-answer';
import { draft, emptyDraft, insertDraft, replaceDraftRange } from './insert';
import { send } from './messages';
import { autoReadReply, destination, providers, signedIn, surface, visible, type Site } from './providers';
import { menuButton } from './ui/menu';
import { askButton, tabPrompt } from './ui/chat-ask';
import { placeGuideOutline, placePopover } from './ui/position';

// A temporary chat, as each AI marks it today: ChatGPT's button (its data-testid is gone, real-site run 30 Nov 2026,
// finding 30) flagged by data-state or aria-pressed, Gemini's button label that offers to turn it off, Claude's incognito.
const temporaryChat = [
  'button:is([data-testid="temporary-chat-button"], [aria-label="Temporary chat"]):is([data-state="on"], [data-state="active"], [data-state="checked"], [aria-pressed="true"])',
  '[aria-label="Incognito chat"][aria-pressed="true"]', 'button[aria-label="Turn off temporary chat"]', 'button[aria-label="Temporären Chat deaktivieren"]'].join(', ');
// bleib sends its question at a person's pace: the prompt shows in the box for a moment first.
const humanPause = 1200;
// How long bleib looks for the AI's Send button before it asks the person to press it.
const sendWait = 5000;
type Tour = { stage: string; conversation?: string; language: 'en' | 'de'; example?: string; promptId?: string; expires?: number };
const sendTour = (action: string, args: Record<string, unknown> = {}) => send({ action: 'tour-' + action, ...args });
// The built-in practice task, used only when nothing the person brought in fits a better one.
// A bleib import question in any version or language: its opening words and its bleib-import example block.
// bleib's import question, in any version's wording, and nothing more: it always ends with its example block, so words
// the person added after it make it theirs.
const ownImportQuestion = (text: string) => /^(?:List lasting details about me|Liste dauerhafte Angaben über mich) /u.test(text) &&
  bleibImportBlock(text) && /\}\s*$/u.test(text);
const fallbackExample = ['Plan a weekend in Lisbon.', 'Plane ein Wochenende in Lissabon.'] as const;

export function importTourContent(controls: HTMLElement, outline: HTMLElement, signal: AbortSignal,
  stageDraft: (editor: HTMLElement, text: string) => boolean,
  offer: (editor: HTMLElement, text: string) => Promise<void>, reset: () => void, mayPrompt: () => boolean) {
  let current: Tour | undefined;
  let lastRoute = '';
  let pending = false;
  let marked: HTMLElement | undefined;
  let previousState: string | undefined;
  let original: string | undefined;
  // Ask Again can reuse the question bleib wrote while this editor has stayed untouched.
  let stagedDraft: { editor: HTMLElement; text: string; href: string } | undefined;
  // Message boxes the person typed or pasted into in this page: bleib never clears their text.
  const touched = new WeakSet<HTMLElement>();
  // The request bleib has written again once already: a page that keeps emptying the box gets the Press Send card.
  let rewritten: string | undefined;
  let promptId: string | undefined;
  let conversation: string | undefined;
  let restored = false;
  let sendAttempt: { editor: HTMLElement; at: string; until: number } | undefined;
  let reading = false;
  let suspended = false;
  let refreshNeeded = true;
  let draftDeadline = 0;
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let ownSendPrompt: string | undefined;
  let completedPractice = false;
  let practiceTimer: ReturnType<typeof setTimeout> | undefined;
  // bleib reads its own answer block once the AI has finished writing it, so nobody copies it, and
  // only from the reply the AI wrote after the prompt left: the page as it was when the prompt was
  // written, and again at Send, is the baseline nothing in which is ever read.
  let sentAt = 0;
  let retrying = false;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let watchAnswer = answerWatcher();
  let watchReply = answerWatcher(3000);
  let baseline: AnswerBaseline | undefined;
  let promptSent = false;
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  let answerSent = false;
  const t = (en: string, de: string) => current?.language === 'de' ? de : en;
  const nameOf = (site: Site) => providers[site].name;

  async function readAnswer(site: Site) {
    if (!autoReadReply[site] || answerTimer || reading || answerSent || signal.aborted || suspended || current?.stage !== 'sent' && !retrying || !promptSent || !baseline) return;
    reading = true;
    try {
      if ((await sendTour('read-access', { promptId })).state !== 'owner_ok' || suspended || signal.aborted || !current) return;
      const at = destination(location.href);
      if (at && at.path !== providers[site].chat && conversation !== location.href && original && findImportExchange(site, original)) {
        conversation = location.href;
        void sendTour('conversation', { promptId, href: conversation });
      }
      if (conversation && conversation !== location.href) return;
      const reply = original && (restored ? findImportExchange(site, original)?.reply :
        recoverableReply(site, baseline, original, promptSent));
      const body = reply && !stillWriting(site, reply) ? answerBody(reply) : undefined;
      const found = reply && body ? importAnswerText(site, reply, baseline) : undefined;
      const settled = watchAnswer(found && body);
      const finished = watchReply(body);
      clearTimeout(answerTimer);
      if (!settled && !(finished && !found)) {
        if (!document.hidden && Date.now() - sentAt > 15000) askingCard(site, true);
        answerTimer = setTimeout(() => { answerTimer = undefined; void readAnswer(site); }, 500);
        return;
      }
      answerSent = true;
      const page = surface(destination(location.href));
      const keepTab = page.state !== 'chat' || !emptyDraft(page.editor);
      const result = settled ? await sendTour('answer', { text: found, promptId, keepTab }) : await sendTour('unreadable', { promptId });
      watchAnswer(undefined);
      watchReply(undefined);
      retrying = false;
      if (suspended || signal.aborted || !current) return;
      if (result.state === 'opened') { current = undefined; clearNotice(); return; }
      answerSent = false;
      current.stage = 'unread';
      previousState = undefined;
      unreadCard(site);
    } finally { reading = false; }
  }

  function trackPrompt(site: Site, tour: Tour, text: string) {
    clearTimeout(answerTimer);
    answerTimer = undefined;
    restored = false;
    original = text;
    promptId = tour.promptId;
    conversation = undefined;
    baseline = autoReadReply[site] ? answerBaseline() : undefined;
    sendAttempt = undefined;
    retrying = false;
    promptSent = false;
    answerSent = false;
  }

  // The provider may restore the exact request after a reload. Only the person's Send resumes it in this document.
  function trackRestoredPrompt(site: Site, tour: Tour, editor: HTMLElement) {
    if (original !== undefined && promptId === tour.promptId) return;
    const text = importPrompt(site, tour.language);
    if (draft(editor) === text) trackPrompt(site, tour, text);
  }

  function sending(editor: HTMLElement) {
    if (suspended) return;
    const route = destination(location.href);
    if ((current?.stage === 'draft' || current?.stage === 'occupied') && !emptyDraft(editor) &&
        route && route.path === providers[route.site].chat) ownSendPrompt = current.promptId;
    if (current?.stage !== 'waiting') return;
    if (route) trackRestoredPrompt(route.site, current, editor);
    if (promptId !== current.promptId || draft(editor) !== original) return;
    if (baseline) extendBaseline(baseline);
    sendAttempt = { editor, at: location.href, until: Date.now() + sendWait };
  }

  // A press starts the observation. The provider has accepted Send once its composer clears or moves to the chat.
  function sentOnPage() {
    if (!sendAttempt || Date.now() > sendAttempt.until) return false;
    if (emptyDraft(sendAttempt.editor)) return true;
    if (sendAttempt.editor.isConnected) return false;
    const page = surface(destination(location.href));
    return location.href !== sendAttempt.at || page.state === 'chat' && emptyDraft(page.editor);
  }

  async function observeSend(site: Site) {
    if (!sentOnPage()) return;
    promptSent = true;
    sendAttempt = undefined;
    const result = await sendTour('sent', { promptId });
    if (result.state !== 'owner_ok' || suspended || signal.aborted || !current) return;
    current.expires = result.value as number;
    if (!autoReadReply[site]) {
      current.stage = 'unread';
      unreadCard(site);
      return;
    }
    current.stage = 'sent';
    sentAt = Date.now();
    previousState = undefined;
    askingCard(site);
    void readAnswer(site);
  }

  // Ask in the owner already authorised this attempt. If the provider declines an automated press, the waiting
  // instruction remains until the person's Send actually leaves the composer.
  function sendPrompt(site: Site, editor: HTMLElement, since = performance.now()) {
    clearTimeout(sendTimer);
    sendTimer = setTimeout(async () => {
      sendTimer = undefined;
      const ready = () => !document.hidden && !signal.aborted && !suspended && !promptSent && !sendAttempt && current?.stage === 'waiting' &&
          Date.now() < (current.expires ?? 0) && editor.isConnected && stagedDraft?.editor === editor &&
          stagedDraft.href === location.href && draft(editor) === original && !document.querySelector(temporaryChat) && !location.search;
      if (!ready() || (await sendTour('send-access', { promptId })).state !== 'owner_ok' || !ready()) {
        if (!signal.aborted && !suspended) void paint();
        return;
      }
      const control = importSend(site, editor);
      if (control && !control.disabled && control.getAttribute('aria-disabled') !== 'true') {
        sending(editor);
        control.click();
        if (sentOnPage()) void paint();
        else sendTimer = setTimeout(() => { sendTimer = undefined; void paint(); }, humanPause);
      } else if (performance.now() - since < sendWait) sendPrompt(site, editor, since);
      else pressSend(site);
    }, performance.now() - since < humanPause ? humanPause : 250);
  }

  // The lock discards answer snapshots while retaining only the DOM baseline needed to recognise this request's reply.
  function suspend() {
    suspended = true;
    clearTimeout(answerTimer);
    clearTimeout(sendTimer);
    clearTimeout(draftTimer);
    answerTimer = sendTimer = draftTimer = undefined;
    watchAnswer(undefined);
    watchReply(undefined);
    if (current) {
      current = undefined;
      mark();
      if (controls.querySelector('.tour-card')) reset();
    }
  }

  async function recoverAnswer(id: unknown, until: number, href: unknown, language: 'en' | 'de') {
    const at = location.href;
    const route = destination(at);
    if (!route || !autoReadReply[route.site] || route.hash || !providers[route.site].route.test(route.path) || signal.aborted || Date.now() >= until) return;
    const originalDocument = id === promptId && baseline && original;
    const prompt = originalDocument || importPrompt(route.site, language);
    const sent = Boolean(originalDocument && (promptSent || sentOnPage()));
    if (!originalDocument && href !== at) return;
    const savedBaseline = !restored && originalDocument && baseline;
    const inScope = () => !signal.aborted && location.href === at && Date.now() < until && (!originalDocument || id === promptId);
    const findReply = () => savedBaseline
      ? recoverableReply(route.site, savedBaseline, prompt, sent)
      : findImportExchange(route.site, prompt)?.reply;
    const reply = findReply();
    if (originalDocument && sent && (!reply || stillWriting(route.site, reply))) return { working: true };
    if (!reply) {
      const page = surface(route);
      return originalDocument && !sent && page.state === 'chat' && draft(page.editor) === prompt ? { waiting: true } : undefined;
    }
    if (stillWriting(route.site, reply)) return;
    const boundary = savedBaseline || emptyBaseline();
    const answer = importAnswerText(route.site, reply, boundary);
    if (!answer) return;
    await new Promise(resolve => setTimeout(resolve, 1200));
    if (inScope() && findReply() === reply && !stillWriting(route.site, reply) &&
        importAnswerText(route.site, reply, boundary) === answer) return { answer };
  }

  async function skipStep() {
    clearTimeout(sendTimer);
    const staged = stagedDraft;
    if (current?.stage === 'waiting' && staged && staged.href === location.href && draft(staged.editor) === staged.text) {
      replaceDraftRange(staged.editor, staged.text, 0, staged.text.length, '');
    }
    if ((await sendTour('skip', { next: true, promptId: current?.promptId })).state !== 'opened') return;
    current = undefined;
    clearTimeout(answerTimer);
    clearTimeout(sendTimer);
    mark();
    reset();
  }
  function clearNotice() { controls.querySelector(':scope > .tour-card')?.remove(); }
  function card(title: string, line: string, action?: { label: string; run: () => void | Promise<void> }) {
    if (!mayPrompt()) return;
    controls.replaceChildren(tabPrompt(title, line, action));
  }
  function promptCard(title: string, line: string) {
    if (!mayPrompt()) return;
    const node = tabPrompt(title, line);
    node.classList.add('import-ask');
    controls.replaceChildren(node);
    return node.querySelector<HTMLElement>('.chat-ask-actions')!;
  }

  function askingCard(site: Site, long = false) {
    const name = nameOf(site);
    const state = long ? 'working' : current?.stage;
    if (previousState === state && controls.querySelector('.import-ask')) return;
    previousState = state;
    const line = long
      ? t(`${name} is still working on it. bleib adds your memories when it’s done.`, `${name} arbeitet noch daran. bleib fügt deine Erinnerungen hinzu, sobald es fertig ist.`)
      : current?.stage === 'waiting'
        ? t('bleib writes and sends the message for you.', 'bleib schreibt und sendet die Nachricht für dich.')
        : t(`It sent this message for you and adds ${name}’s answer to your bleib when it’s done.`,
          `bleib hat diese Nachricht für dich gesendet und fügt die Antwort deinem bleib hinzu, sobald sie fertig ist.`);
    const actions = promptCard(t(`bleib is asking ${name} for your memories…`, `bleib fragt ${name} nach deinen Erinnerungen …`), line);
    actions?.append(askButton(t('Stop', 'Stoppen'), skipStep));
  }

  function pressSend(site: Site) {
    if (previousState === 'manual' && controls.querySelector('.import-ask')) return;
    previousState = 'manual';
    const actions = promptCard(t(`Press Send to ask ${nameOf(site)}`, `Drück auf Senden, um ${nameOf(site)} zu fragen`),
      t('bleib wrote this message for you and adds the answer to your bleib.', 'bleib hat diese Nachricht für dich geschrieben und fügt die Antwort deinem bleib hinzu.'));
    actions?.append(askButton(t('Stop', 'Stoppen'), skipStep));
  }

  function unreadCard(site: Site) {
    if (previousState === 'unread' && controls.querySelector('.import-ask')) return;
    previousState = 'unread';
    const paste = async () => { await sendTour('open-answer', { promptId }); };
    const label = t('Paste the Answer in bleib…', 'Antwort in bleib einfügen …');
    if (!autoReadReply[site]) {
      promptCard(t('Copy the answer', 'Antwort kopieren'), nameOf(site))?.append(askButton(label, paste, true));
      return;
    }
    const actions = promptCard(t('bleib couldn’t read this answer.', 'bleib konnte diese Antwort nicht lesen.'),
      t('Add This Answer reads the last answer on this page again.', 'bleib kann es mit der Antwort oben noch einmal versuchen.'));
    if (!actions) return;
    const more = t('More', 'Mehr');
    const menu = menuButton(more, [
      { label: t('Copy Message', 'Nachricht kopieren'), run: () => navigator.clipboard.writeText(importPrompt(site, current!.language)) },
      { label, run: paste },
    ], more, 'more');
    actions.append(menu.root, askButton(t('Add This Answer', 'Diese Antwort hinzufügen'), () => {
      if (!baseline || !promptSent || retrying) return;
      retrying = true;
      answerSent = false;
      previousState = undefined;
      sentAt = Date.now();
      askingCard(site, true);
      void readAnswer(site);
    }, true));
  }
  function mark(node?: HTMLElement) {
    marked = node;
    placeGuideOutline(outline, marked);
  }

  function renderExport(site: Site) {
    const scope = site === 'chatgpt' ? '[role="dialog"], dialog[open]' : 'main, [role="main"]';
    const route = destination(location.href);
    const rightPlace = site === 'chatgpt' ? /^#settings\/datacontrols\/?$/iu.test(route?.hash ?? '') :
      site === 'claude' ? /^\/settings\/privacy\/?$/u.test(route?.path ?? '') : false;
    const targets = rightPlace ? [...document.querySelectorAll<HTMLElement>('button, [role="button"]')].filter(node =>
      node.closest(scope) && visible(node) && /^(?:export data|daten exportieren)$/iu.test((node.getAttribute('aria-label') ?? node.textContent ?? '').trim())) : [];
    mark(targets.length === 1 ? targets[0] : undefined);
    const state = marked ? 'export-pointer' : 'export-steps';
    if (state === previousState) return;
    previousState = state;
    if (!marked) { clearNotice(); return; }
    card(t(`Export from ${nameOf(site)}`, `Export aus ${nameOf(site)}`),
      t('Choose Export Data.', 'Wähle „Daten exportieren“.'));
  }

  // Wait for the composer to load. A sign-in page or a temporary chat ends this step.
  function readyChat(site: Site, page: ReturnType<typeof surface>, route: NonNullable<ReturnType<typeof destination>>) {
    const accountMissing = page.state === 'chat' && !signedIn(site);
    const waitedForAccount = performance.now() - (draftDeadline - 15_000) >= 4000;
    if (page.state !== 'chat' || accountMissing) {
      const signIn = accountMissing && waitedForAccount || /login|sign-in|auth/iu.test(route.path) || [...document.querySelectorAll<HTMLElement>('main a, main button, header a, header button')]
        .some(control => visible(control) && /^(?:sign in|log in|anmelden|einloggen)$/iu.test(control.textContent?.trim() ?? ''));
      const expired = performance.now() >= draftDeadline;
      if (!expired) watchDraft();
      const next = signIn ? 'sign-in' : expired ? 'slow' : 'loading';
      if (previousState === next) return false;
      previousState = next;
      clearNotice();
      if (signIn) void sendTour('signed-out', { promptId: current?.promptId });
      else if (expired) void sendTour('skip', { promptId: current?.promptId });
      return false;
    }
    const exampleElsewhere = current?.stage === 'example' && (route.path !== providers[site].chat || location.search);
    if (exampleElsewhere || !providers[site].route.test(route.path) || route.hash || document.querySelector(temporaryChat)) {
      if (previousState === 'normal') return false;
      previousState = 'normal';
      void sendTour('skip', { promptId: current?.promptId });
      return false;
    }
    return true;
  }

  function watchDraft() {
    if (!draftTimer) draftTimer = setTimeout(() => { draftTimer = undefined; void paint(); }, 200);
  }

  async function openEmptyChat(editor: HTMLElement, tour: Tour) {
    const href = location.href;
    const result = await sendTour('new-chat', { promptId: tour.promptId, href });
    if (signal.aborted || suspended || document.hidden) return;
    if (result.state !== 'owner_ok' || typeof result.value !== 'string' || location.href !== href ||
        !editor.isConnected || !emptyDraft(editor)) { watchDraft(); return; }
    current = undefined;
    location.assign(result.value);
  }

  async function writeDraft(site: Site, editor: HTMLElement, path: string) {
    const tour = current!;
    const example = tour.stage === 'example';
    const text = example ? tour.example ?? t(...fallbackExample) : importPrompt(site, tour.language);
    const href = location.href;
    // bleib's own question is never the person's words. ChatGPT and Gemini restore unsent drafts (real-site run, 14 Dec
    // 2026), so a question left from an earlier try, even by an older bleib, is replaced and sent, not called occupied.
    const present = draft(editor);
    const unchanged = present === text;
    const leftover = !example && !unchanged && ownImportQuestion(present);
    if (!unchanged) {
      if (!emptyDraft(editor) && !leftover) { await sendTour('occupied', { promptId: tour.promptId }); current = undefined; return false; }
      // The provider can empty the composer before it gives the person's Send a conversation address.
      if (!example && ownSendPrompt !== undefined && ownSendPrompt === tour.promptId && path === providers[site].chat) {
        watchDraft();
        return false;
      }
      if (!example && (path !== providers[site].chat || location.search)) {
        await openEmptyChat(editor, tour);
        return false;
      }
      if (leftover ? !replaceDraftRange(editor, present, 0, present.length, text) || draft(editor) !== text : !stageDraft(editor, text)) return false;
    }
    if (!example) stagedDraft = { editor, text, href };
    ownSendPrompt = undefined;
    clearTimeout(draftTimer);
    draftTimer = undefined;
    const drafted = await sendTour('drafted', { promptId: tour.promptId });
    if (drafted.state !== 'owner_ok' || suspended || signal.aborted) return false;
    tour.expires = drafted.value as number;
    if (!example) {
      trackPrompt(site, tour, text);
      sendPrompt(site, editor);
    }
    tour.stage = example ? 'practice' : 'waiting';
    return true;
  }

  async function paintStage(site: Site) {
    const route = destination(location.href);
    if (!route || !current || signal.aborted || suspended) return;
    if ((current.expires ?? Infinity) <= Date.now()) { suspend(); return; }
    // Reloading loses the DOM baseline. Only the recorded conversation with the exact last request qualifies.
    if (['sent', 'unread'].includes(current.stage) && current.promptId !== promptId && current.conversation === location.href) {
      trackPrompt(site, current, importPrompt(site, current.language));
      baseline = emptyBaseline();
      conversation = location.href;
      restored = promptSent = true;
      sentAt = Date.now();
    }
    if (current.stage === 'waiting' && sentOnPage()) { await observeSend(site); return; }
    // A reply can finish in a background tab. Never stage a new prompt there.
    if (document.hidden) {
      if (current.stage === 'sent' && promptSent) void readAnswer(site);
      return;
    }
    controls.lang = current.language;
    if (current.stage === 'unread') { if (!retrying) unreadCard(site); return; }
    if (current.stage === 'export') { renderExport(site); return; }
    const page = surface(route);
    if (current.stage === 'waiting' && page.state === 'chat') trackRestoredPrompt(site, current, page.editor);
    if (previousState === current.stage && current.stage !== 'occupied' && current.stage !== 'waiting' && controls.querySelector('.chat-card')) {
      if (current.stage === 'sent') void readAnswer(site);
      return;
    }
    if (['draft', 'occupied', 'example'].includes(current.stage)) {
      if (!readyChat(site, page, route) || page.state !== 'chat' || !await writeDraft(site, page.editor, route.path)) return;
    }
    // bleib's question left the box before any Send (a reused tab, the AI redrawing its composer): bleib writes it
    // again rather than wait in silence. A box the person emptied themselves stays theirs.
    if (current.stage === 'waiting' && page.state === 'chat' && emptyDraft(page.editor) && !sendTimer && !sendAttempt &&
        !promptSent && ownSendPrompt === undefined && !touched.has(page.editor) && rewritten !== current.promptId &&
        readyChat(site, page, route)) {
      rewritten = current.promptId;
      current.stage = 'draft';
      if (!await writeDraft(site, page.editor, route.path)) return;
    }
    if (current.stage === 'waiting') {
      // Give the unchanged request its authorised Send attempt before asking the person.
      if (page.state === 'chat' && original && draft(page.editor) === original && !sendTimer) pressSend(site);
      else if (sendTimer) askingCard(site);
      else clearNotice();
    } else if (current.stage === 'sent') {
      askingCard(site, Date.now() - sentAt > 15000);
      void readAnswer(site);
    } else if (current.stage === 'practice' && !completedPractice && page.state === 'chat') {
      previousState = current.stage;
      clearNotice();
      void offer(page.editor, draft(page.editor));
    }
  }

  // ChatGPT keeps a draft unless a person's own press sends it, so bleib's question can come back in the next new chat
  // (real-site run, 14 Dec 2026). With no import running, bleib's own question never stays in the box.
  function clearLeftover() {
    const route = destination(location.href);
    const page = surface(route);
    if (page.state !== 'chat') return;
    const text = draft(page.editor);
    // Only the exact question the AI kept from bleib's own send, and never in a box the person typed or pasted into
    // (Copy Message puts the same question on their clipboard).
    if (touched.has(page.editor) || route?.site === undefined) return;
    if ([importPrompt(route.site, 'en'), importPrompt(route.site, 'de')].includes(text)) replaceDraftRange(page.editor, text, 0, text.length, '');
  }

  async function paint() {
    if (pending || signal.aborted || suspended && !refreshNeeded) return;
    const route = destination(location.href);
    if (!route) return;
    pending = true;
    try {
      if (refreshNeeded || lastRoute !== location.href) {
        const refresh = refreshNeeded;
        refreshNeeded = false;
        lastRoute = location.href;
        watchAnswer = answerWatcher();
        watchReply = answerWatcher(3000);
        draftDeadline = performance.now() + 15_000;
        // ChatGPT gives a new chat its own address once the prompt is sent: the run's place in this tab carries over.
        if (refresh || !sendAttempt && (!promptSent || answerSent)) {
          previousState = undefined;
          mark();
          const result = await sendTour('status');
          current = !suspended && result.state === 'owner_ok' ? result.value as Tour : undefined;
          if (!current) controls.querySelector(':scope > .import-ask')?.remove();
        }
      }
      await paintStage(route.site);
      if (!current && !suspended && !document.hidden) clearLeftover();
    } finally { pending = false; if (refreshNeeded && !suspended) void paint(); }
  }
  signal.addEventListener('abort', () => { clearTimeout(draftTimer); clearTimeout(answerTimer); clearTimeout(sendTimer); clearTimeout(practiceTimer); mark(); }, { once: true });
  return {
    paint, sending, suspend, recoverAnswer,
    edited: (editor: HTMLElement) => {
      touched.add(editor);
      ownSendPrompt = undefined;
      if (stagedDraft?.editor === editor) {
        stagedDraft = undefined;
        if (!emptyDraft(editor)) sendAttempt = undefined;
      }
    },
    refresh: () => { suspended = false; refreshNeeded = true; void paint(); }, continued: (advance = true) => {
      // Undo keeps practice open. The next step is in the owner window, with the rest of the import.
      clearTimeout(practiceTimer);
      completedPractice = true;
      if (advance) practiceTimer = setTimeout(() => { if (!signal.aborted && current?.stage === 'practice') void skipStep(); }, 4000);
    },
    // The switch bleib is about to flip, or the one left for the person's own tap, outlined on the AI's settings page.
    point: (node?: HTMLElement) => mark(node),
    position: () => {
      placeGuideOutline(outline, marked);
      if (marked && !outline.hidden) placePopover(controls, marked);
    },
    ready: () => !pending && !refreshNeeded,
    practice: () => current?.stage === 'practice',
    blocking: () => current && current.stage !== 'practice',
  };
}

export function insertTourDraft(editor: HTMLElement, text: string) {
  if (!canHandOffContext(text)) return false;
  return document.visibilityState === 'visible' && insertDraft(editor, text);
}
