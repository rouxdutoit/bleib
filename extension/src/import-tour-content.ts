import { canHandOffContext } from '../../wallet/src/draft-secrets';
import { importPrompt } from '../../wallet/src/provider-reply';
import { answerBaseline, answerWatcher, emptyBaseline, extendBaseline, findImportExchange, importAnswerText, newReply, recoverableReply, stillWriting, type AnswerBaseline } from './import-answer';
import { draft, emptyDraft, insertDraft } from './insert';
import { activeSwitch, memoryState, settledMemoryState, switchMemoryOff, type SwitchOutcome } from './memory-guide';
import { send } from './messages';
import { autoReadReply, destination, loginUrl, providers, signedIn, surface, visible, type Site } from './providers';
import { sendSelector } from './draft-check-view';
import { tabPrompt } from './ui/chat-ask';
import { composerFrame, placeGuideOutline, placePopover } from './ui/position';

// A temporary chat, as each AI marks it today: ChatGPT's button (its data-testid is gone, real-site run 30 Nov 2026,
// finding 30) flagged by data-state or aria-pressed, Gemini's button label that offers to turn it off, Claude's incognito.
const temporaryChat = [
  'button:is([data-testid="temporary-chat-button"], [aria-label="Temporary chat"]):is([data-state="on"], [data-state="active"], [data-state="checked"], [aria-pressed="true"])',
  '[aria-label="Incognito chat"][aria-pressed="true"]', 'button[aria-label="Turn off temporary chat"]', 'button[aria-label="Temporären Chat deaktivieren"]'].join(', ');
// bleib sends its question at a person's pace: the prompt shows in the box for a moment first.
const humanPause = 1200;
// How long bleib looks for the AI's Send button before it asks the person to press it.
const sendWait = 5000;
// How long the AI's page says its memory is off, with the switch in view, before the bleib window comes back.
const offShown = 2000;

type Tour = { stage: string; language: 'en' | 'de'; example?: string; promptId?: string; expires?: number };
// bleib's everyday asks, its restored-draft check and its saves wait only while the run acts on this AI's page: writing
// its request ('draft') or waiting beside the person's unsent message ('occupied'), sending it ('waiting'), reading the
// reply ('sent'), reading or switching off this AI's memory ('checking', 'settings'), pointing at its export ('export')
// and writing the practice task ('example'). They go ahead while the run waits on the person somewhere else: a reveal
// in the bleib window ('review'), a step whose answer bleib has read ('read', or 'empty' when it held nothing), the answer
// the person copies by hand ('unread': this AI's Copy card where bleib doesn't read replies, or an earlier AI's step),
// and the summary's Done ('done', live run F13: a finished import silenced bleib for up to 40 minutes). In 'practice'
// bleib's ask is the lesson. A restored draft is checked only when the person focuses the page in these stages; at
// 'done', which shows nothing on the page (guiding() is false), it is checked on every repaint too.
const pageFreeStages = ['practice', 'review', 'read', 'empty', 'unread', 'done'];
const sendTour = (action: string, args: Record<string, unknown> = {}) => send({ action: 'tour-' + action, ...args });
// The built-in practice task, used only when nothing the person brought in fits a better one.
const fallbackExample = ['Plan a weekend in Lisbon.', 'Plane ein Wochenende in Lissabon.'] as const;

// The AI's own Send button for this composer: in its form, or beside it, as each AI draws it.
function sendButton(editor: HTMLElement) {
  let scope: HTMLElement | null = composerFrame(editor, sendSelector);
  for (let depth = 0; scope && depth < 6; depth++, scope = scope.parentElement) {
    const found = [...scope.querySelectorAll<HTMLButtonElement>(sendSelector)].find(node => visible(node) && !node.disabled && node.getAttribute('aria-disabled') !== 'true');
    if (found) return found;
  }
  return undefined;
}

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
  let promptId: string | undefined;
  let conversation: string | undefined;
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
  let settingsSince = performance.now();
  let settingsTimer: ReturnType<typeof setTimeout> | undefined;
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
    if (!autoReadReply[site] || reading || answerSent || signal.aborted || suspended || current?.stage !== 'sent' || !promptSent || !baseline) return;
    reading = true;
    try {
      if ((await sendTour('read-access', { promptId })).state !== 'owner_ok' || suspended || signal.aborted) return;
      const at = destination(location.href);
      if (at && at.path !== providers[site].chat && conversation !== location.href && original && findImportExchange(site, original)) {
        conversation = location.href;
        void sendTour('conversation', { promptId, href: conversation });
      }
      const reply = newReply(site, baseline);
      const writing = reply ? stillWriting(site, reply) : false;
      const found = reply && !writing ? importAnswerText(site, reply, baseline) : undefined;
      const settled = watchAnswer(found);
      // A finished reply without a clean import block goes to the existing paste step.
      const finished = reply && !writing ? watchReply(reply.textContent?.trim() || undefined) : watchReply(undefined);
      clearTimeout(answerTimer);
      if (!settled && !(finished && !found)) {
        if (reply) answerTimer = setTimeout(() => { answerTimer = undefined; void readAnswer(site); }, 400);
        return;
      }
      answerSent = true;
      const result = settled ? await sendTour('answer', { text: settled, promptId }) : await sendTour('unreadable', { promptId });
      watchAnswer(undefined);
      watchReply(undefined);
      if (result.state !== 'opened') { answerSent = false; return; }
      if (suspended || signal.aborted) return;
      if (current) current.stage = settled ? 'read' : 'unread';
      previousState = undefined;
      clearNotice();
    } finally { reading = false; }
  }

  function trackPrompt(site: Site, tour: Tour, text: string) {
    original = text;
    promptId = tour.promptId;
    conversation = undefined;
    baseline = autoReadReply[site] ? answerBaseline() : undefined;
    sendAttempt = undefined;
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
      clearNotice();
      return;
    }
    current.stage = 'sent';
    previousState = 'sent';
    clearNotice();
    void readAnswer(site);
  }

  // Continue in the owner already authorised this attempt. If the provider declines an automated press, the waiting
  // instruction remains until the person's Send actually leaves the composer.
  function sendPrompt(site: Site, editor: HTMLElement, since = performance.now()) {
    clearTimeout(sendTimer);
    sendTimer = setTimeout(async () => {
      sendTimer = undefined;
      const ready = () => !signal.aborted && !suspended && !promptSent && !sendAttempt && current?.stage === 'waiting' &&
          Date.now() < (current.expires ?? 0) && editor.isConnected && stagedDraft?.editor === editor &&
          stagedDraft.href === location.href && draft(editor) === original && !document.querySelector(temporaryChat) && !location.search;
      if (!ready() || (await sendTour('send-access', { promptId })).state !== 'owner_ok' || !ready()) {
        if (!signal.aborted && !suspended) void paint();
        return;
      }
      const control = sendButton(editor);
      if (control) {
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
    clearTimeout(settingsTimer);
    checking = false;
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
    const savedBaseline = originalDocument && baseline;
    const inScope = () => !signal.aborted && location.href === at && Date.now() < until && (!originalDocument || id === promptId);
    const findReply = () => savedBaseline
      ? recoverableReply(route.site, savedBaseline, prompt, sent)
      : findImportExchange(route.site, prompt)?.reply;
    const reply = findReply();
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
    if ((await sendTour('skip', { next: true })).state !== 'opened') return;
    current = undefined;
    mark();
    reset();
  }
  function clearNotice() { controls.querySelector(':scope > .tour-card')?.remove(); }
  function card(title: string, line: string, action?: { label: string; run: () => void | Promise<void> }) {
    if (!mayPrompt()) return;
    controls.replaceChildren(tabPrompt(title, line, action));
  }
  function pressSend(site: Site) {
    card(t(`Press Send in ${nameOf(site)}`, `Sende in ${nameOf(site)}`),
      t('bleib takes it from there.', 'Danach übernimmt bleib.'));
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

  // The quiet check after an empty answer: the switch's state, read with no click, then the next AI (founder).
  let checking = false;
  async function checkEmpty(site: Site) {
    if (checking) return;
    checking = true;
    clearNotice();
    const state = await settledMemoryState(site);
    if (!signal.aborted) await sendTour('memory-checked', { state });
  }

  // Switch Off was the person's tap in the reveal (founder, 30 Nov: visible, one tap). The background brought this tab to
  // the front; here bleib highlights the AI's own switch, flips it at a person's pace with a one-line card, answers
  // Claude's question with Pause memory, and reads it back. Verified off, the card says so for a moment before the bleib
  // window comes back. Anything else, a changed page or a switch that won't move, is never guessed at: the card points at
  // the switch for the person's own tap, and bleib carries on once it reads off.
  let switchTried = false;
  let switchOutcome: SwitchOutcome | 'unknown' | undefined;
  function trySwitch(site: Site) {
    switchTried = true;
    clearNotice();
    void switchMemoryOff(site, document, control => mark(control)).then(async outcome => {
      switchOutcome = outcome;
      previousState = undefined;
      if (signal.aborted) return;
      renderSettings(site);
      if (outcome === 'off') await new Promise(resolve => setTimeout(resolve, offShown));
      if (!signal.aborted) await sendTour('switched', { outcome });
    });
  }
  function renderSettings(site: Site) {
    if (!switchTried && memoryState(site) !== 'unknown') { trySwitch(site); return; }
    if (!switchTried && performance.now() - settingsSince < 6000) {
      if (!settingsTimer) settingsTimer = setTimeout(() => { settingsTimer = undefined; if (!signal.aborted) renderSettings(site); }, 300);
      return;
    }
    if (!switchTried) {
      switchTried = true;
      switchOutcome = 'unknown';
      void sendTour('switched', { outcome: 'unknown' });
    }
    if (!switchOutcome) return;
    mark(switchOutcome === 'off' ? undefined : activeSwitch(site));
    const shown = switchOutcome === 'off' ? 'off' : memoryState(site);
    if (previousState === shown) return;
    previousState = shown;
    if (shown === 'off') {
      clearNotice();
      // The person switched it off where bleib couldn't: bleib sees it and carries the run on after a moment.
      if (switchOutcome !== 'off') setTimeout(() => { if (!signal.aborted && memoryState(site) === 'off') void sendTour('continue', { off: true }); }, 1500);
      return;
    }
    if (marked) card(t(`Memory in ${nameOf(site)}`, `Gedächtnis in ${nameOf(site)}`),
      t('Switch it off here.', 'Schalte es hier aus.'));
    // bleib can't see the switch on this page, so it can't tell when it is off: the person switches it off and says Done,
    // which bleib believes (import-checklist.ts), and the run goes on. bleib's window says it couldn't switch it off.
    else card(t(`Memory in ${nameOf(site)}`, `Gedächtnis in ${nameOf(site)}`),
      t('Switch it off here, then choose Done.', 'Schalte es hier aus und wähle dann Fertig.'),
      { label: t('Done', 'Fertig'), run: async () => { await sendTour('continue', { off: memoryState(site) === 'off' }); } });
  }

  // The import's own chat: signed in, the composer there, a regular new chat with nothing else in it. Until then the card
  // says what is happening, with one way forward.
  function readyChat(site: Site, page: ReturnType<typeof surface>, route: NonNullable<ReturnType<typeof destination>>) {
    const accountMissing = page.state === 'chat' && !signedIn(site);
    const waitedForAccount = performance.now() - (draftDeadline - 15_000) >= 4000;
    if (page.state !== 'chat' || accountMissing) {
      const signIn = accountMissing ? waitedForAccount : /login|sign-in|auth/iu.test(route.path) || [...document.querySelectorAll<HTMLElement>('main a, main button, header a, header button')]
        .some(control => visible(control) && /^(?:sign in|log in|anmelden|einloggen)$/iu.test(control.textContent?.trim() ?? ''));
      const expired = performance.now() >= draftDeadline;
      if (!expired) watchDraft();
      const next = signIn ? 'sign-in' : expired ? 'slow' : 'loading';
      if (previousState === next) return false;
      previousState = next;
      if (signIn) card(t(`Sign in to ${nameOf(site)}`, `Bei ${nameOf(site)} anmelden`),
        t('bleib resumes after sign-in.', 'Danach macht bleib weiter.'),
        { label: t('Log In', 'Anmelden'), run: () => { location.assign(loginUrl(site)); } });
      else clearNotice();
      return false;
    }
    const exampleElsewhere = current?.stage === 'example' && (route.path !== providers[site].chat || location.search);
    if (exampleElsewhere || !providers[site].route.test(route.path) || route.hash || document.querySelector(temporaryChat)) {
      if (previousState === 'normal') return false;
      previousState = 'normal';
      // One click opens the regular new chat the import needs; bleib never asks in a temporary chat.
      card(t('A regular chat is needed', 'Ein normaler Chat ist nötig'),
        t('Open one for the import.', 'Öffne ihn für den Import.'),
        { label: t('New Chat', 'Neuer Chat'), run: () => { location.assign(providers[site].origin + providers[site].chat); } });
      return false;
    }
    return true;
  }

  function watchDraft() {
    if (!draftTimer) draftTimer = setTimeout(() => { draftTimer = undefined; void paint(); }, 200);
  }

  async function waitForDraft(site: Site, tour: Tour) {
    if (tour.stage === 'draft') {
      if ((await sendTour('occupied', { promptId: tour.promptId })).state !== 'owner_ok' || suspended || signal.aborted) return;
      tour.stage = 'occupied';
    }
    watchDraft();
    if (previousState === 'occupied' && controls.querySelector('.tour-card')) return;
    previousState = 'occupied';
    card(t(`Unsent message in ${nameOf(site)}`, `Ungesendete Nachricht in ${nameOf(site)}`),
      t('Send or clear it, then bleib asks.', 'Sende oder lösche sie, dann fragt bleib.'));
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
    const unchanged = draft(editor) === text &&
      (example || stagedDraft?.editor === editor && stagedDraft.href === href && stagedDraft.text === text);
    if (!unchanged) {
      if (!emptyDraft(editor)) { await waitForDraft(site, tour); return false; }
      // The provider can empty the composer before it gives the person's Send a conversation address.
      if (!example && ownSendPrompt !== undefined && ownSendPrompt === tour.promptId && path === providers[site].chat) {
        watchDraft();
        return false;
      }
      if (!example && (path !== providers[site].chat || location.search)) {
        await openEmptyChat(editor, tour);
        return false;
      }
      if (!stageDraft(editor, text)) return false;
      if (!example) stagedDraft = { editor, text, href };
    }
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
    if (current.stage === 'waiting' && sentOnPage()) { await observeSend(site); return; }
    // A reply finishes in a background tab too (spike, 29 Nov 2026): bleib reads it while the tab is hidden. Nothing else
    // happens there; Switch Off waits until its page is in front.
    if (document.hidden) {
      if (current.stage === 'sent' && promptSent) void readAnswer(site);
      return;
    }
    controls.lang = current.language;
    if (current.stage === 'unread' && !autoReadReply[site]) {
      card(t(`Copy the answer in ${nameOf(site)}`, `Antwort in ${nameOf(site)} kopieren`),
        t('Then return to bleib.', 'Geh dann zurück zu bleib.'));
      return;
    }
    if (['read', 'empty', 'unread'].includes(current.stage)) { clearNotice(); return; }
    if (current.stage === 'export') { renderExport(site); return; }
    if (current.stage === 'settings') { renderSettings(site); return; }
    if (current.stage === 'checking') { void checkEmpty(site); return; }
    const page = surface(route);
    if (current.stage === 'waiting' && page.state === 'chat') trackRestoredPrompt(site, current, page.editor);
    if (previousState === current.stage && current.stage !== 'occupied' && controls.querySelector('.chat-card')) {
      if (current.stage === 'sent') void readAnswer(site);
      return;
    }
    if (['draft', 'occupied', 'example'].includes(current.stage)) {
      if (!readyChat(site, page, route) || page.state !== 'chat' || !await writeDraft(site, page.editor, route.path)) return;
    }
    previousState = current.stage;
    if (current.stage === 'waiting') {
      // Give the unchanged request its authorised Send attempt before asking the person.
      if (page.state === 'chat' && original && draft(page.editor) === original && !sendTimer) pressSend(site);
      else clearNotice();
    } else if (current.stage === 'sent') {
      clearNotice();
      void readAnswer(site);
    } else if (current.stage === 'practice' && !completedPractice && page.state === 'chat') {
      clearNotice();
      void offer(page.editor, draft(page.editor));
    }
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
        settingsSince = performance.now();
        switchTried = false;
        switchOutcome = undefined;
        checking = false;
        draftDeadline = performance.now() + 15_000;
        // ChatGPT gives a new chat its own address once the prompt is sent: the run's place in this tab carries over.
        if (refresh || !sendAttempt && (!promptSent || answerSent)) {
          previousState = undefined;
          mark();
          const result = await sendTour('status');
          current = !suspended && result.state === 'owner_ok' ? result.value as Tour : undefined;
        }
      }
      await paintStage(route.site);
    } finally { pending = false; if (refreshNeeded && !suspended) void paint(); }
  }
  signal.addEventListener('abort', () => { clearTimeout(draftTimer); clearTimeout(answerTimer); clearTimeout(settingsTimer); clearTimeout(sendTimer); clearTimeout(practiceTimer); mark(); }, { once: true });
  return {
    paint, sending, suspend, recoverAnswer,
    edited: (editor: HTMLElement) => {
      ownSendPrompt = undefined;
      if (stagedDraft?.editor === editor) stagedDraft = undefined;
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
    blocking: () => current && !pageFreeStages.includes(current.stage),
    // The run may still show a card or outline here. A finished run leaves the page to the person until Done.
    guiding: () => current !== undefined && current.stage !== 'done',
  };
}

export function insertTourDraft(editor: HTMLElement, text: string) {
  if (!canHandOffContext(text)) return false;
  return document.visibilityState === 'visible' && insertDraft(editor, text);
}
