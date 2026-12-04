import { canHandOffContext } from '../../wallet/src/draft-secrets';
import { exportGuides } from './export-guide-data';
import { importPrompt } from '../../wallet/src/provider-reply';
import { copyAnswerLine, occupiedDraftLine } from './import-progress';
import { answerBaseline, answerWatcher, emptyBaseline, extendBaseline, findImportExchange, importAnswerText, newReply, recoverableReply, stillWriting, type AnswerBaseline } from './import-answer';
import { draft, emptyDraft, insertDraft } from './insert';
import { activeSwitch, memoryGuide, memoryOffLine, memoryState, memorySwitches, pauseAdvice, settledMemoryState, switchMemoryOff, tapSwitchLine, type SwitchOutcome } from './memory-guide';
import { send } from './messages';
import { autoReadReply, destination, loginUrl, providers, signedIn, surface, visible, type Site } from './providers';
import { sendSelector } from './draft-check-view';
import { actions, button, element } from './ui/elements';
import { chatPanel, status } from './ui/layout';
import { composerFrame, placeGuideOutline, placePopover } from './ui/position';
import { noticeClose } from './ui/bleib-card';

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
  offer: (editor: HTMLElement, text: string) => Promise<void>, reset: () => void) {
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
      paintPast(site);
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
      paintPast(site);
      return;
    }
    current.stage = 'sent';
    previousState = 'sent';
    card(t(`Reading ${nameOf(site)}’s answer…`, `bleib liest die Antwort von ${nameOf(site)} …`));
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
      if (!ready() || (await sendTour('send-access', { promptId })).state !== 'owner_ok' || !ready()) return;
      const control = sendButton(editor);
      if (control) {
        sending(editor);
        control.click();
        void paint();
      } else if (performance.now() - since < sendWait) sendPrompt(site, editor, since);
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
  // An AI asked earlier keeps one line about its answer until the person closes it; closing it changes nothing else.
  function dismissPast() {
    current = undefined;
    controls.replaceChildren();
    reset();
  }
  const skip = (label: string) => button(label, () => skipStep());
  // `dismiss: null` leaves the card without its ×, where the card's own Not Now is the one way out. While
  // bleib asks an AI, its × leaves that AI out and the run goes on.
  const show = (node: HTMLElement, dismiss: (() => void) | null = () => skipStep(), label = t('Skip This AI', 'Diese KI überspringen')) => {
    node.classList.add('tour-card');
    if (dismiss) {
      const close = noticeClose(label, dismiss);
      close.classList.add('tip-dismiss');
      node.querySelector('h2')?.append(close);
    }
    controls.replaceChildren(node);
  };
  // One line of what is happening, and at most one button (findings 4, 5, 24).
  const card = (title: string, ...nodes: HTMLElement[]) => show(chatPanel(title, ...nodes));
  function mark(node?: HTMLElement) {
    marked = node;
    placeGuideOutline(outline, marked);
  }

  function paintPast(site: Site) {
    if (previousState === current?.stage) return;
    previousState = current?.stage;
    const name = nameOf(site);
    const line = current?.stage === 'unread'
      ? autoReadReply[site] ? t(`bleib couldn’t read ${name}’s answer. You can paste it in bleib.`, `bleib konnte die Antwort von ${name} nicht lesen. Du kannst sie in bleib einfügen.`)
        : copyAnswerLine(current.language, site)
      : current?.stage === 'empty' ? t(`${name} remembers nothing about you.`, `${name} weiß nichts über dich.`)
      : t(`${name}’s answer is in bleib.`, `Die Antwort von ${name} ist in bleib.`);
    show(chatPanel(line), dismissPast, t('Close', 'Schließen'));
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
    const steps = element('ol', '', 'memory-steps');
    steps.append(...exportGuides[site].instructions.map(([en, de]) => element('li', t(en, de))));
    show(chatPanel(t(`Waiting for your ${nameOf(site)} export`, `Dein Export von ${nameOf(site)} steht noch aus`),
      ...(marked ? [status(t('Choose the highlighted Export Data button.', 'Wähle die markierte Schaltfläche „Daten exportieren“.'))] : [steps]),
      element('p', t('The download link arrives by email.', 'Der Downloadlink kommt per E-Mail.')), actions(skip(t('Done', 'Fertig')))),
    () => skipStep(), t('Skip Tour', 'Tour überspringen'));
  }

  // The quiet check after an empty answer: the switch's state, read with no click, then the next AI (founder).
  let checking = false;
  async function checkEmpty(site: Site) {
    if (checking) return;
    checking = true;
    card(t(`Checking ${nameOf(site)}’s memory…`, `bleib prüft das Gedächtnis von ${nameOf(site)} …`));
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
    card(t(`Switching off ${nameOf(site)}’s memory…`, `bleib schaltet das Gedächtnis von ${nameOf(site)} aus …`));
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
      show(chatPanel(nameOf(site), memoryOffLine(site, current!.language)), null);
      // The person switched it off where bleib couldn't: bleib sees it and carries the run on after a moment.
      if (switchOutcome !== 'off') setTimeout(() => { if (!signal.aborted && memoryState(site) === 'off') void sendTour('continue', { off: true }); }, 1500);
      return;
    }
    // One way out (Not Now, which carries the run on) and, where bleib can't see the switch to confirm it, a way forward
    // once the person has switched it off themselves.
    const later = button(t('Not Now', 'Nicht jetzt'), async () => { await sendTour('continue', {}); });
    later.classList.add('plain');
    const forward = shown === 'unknown' ? [button(t('Done', 'Fertig'), async () => { await sendTour('continue', { off: memoryState(site) === 'off' }); }, true)] : [];
    const guide = memoryGuide(site, shown, true, current?.language, undefined, actions(later, ...forward), true, true);
    // Said plainly: Claude asked something bleib won't answer for you, the outlined switch is the person's to tap, or
    // bleib couldn't find the switch on this page.
    const language = current?.language ?? 'en';
    const single = shown === 'on' && memorySwitches(site).length === 1;
    const why = switchOutcome === 'unsafe' && site === 'claude' ? pauseAdvice[language]
      : marked ? single ? undefined : tapSwitchLine(site, language)
      : t(`bleib couldn’t switch off ${nameOf(site)}’s memory here.`, `bleib konnte das Gedächtnis von ${nameOf(site)} hier nicht ausschalten.`);
    if (why) guide.querySelector('h2')?.after(element('p', why, 'secondary'));
    show(guide, null);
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
      // One way forward: the AI's own sign-in page; bleib carries on by itself once the chat box is back.
      if (signIn) card(t('Sign in, and bleib will pick up from here.', 'Melde dich an. Danach macht bleib hier weiter.'),
        actions(button(t('Log In', 'Anmelden'), () => { location.assign(loginUrl(site)); }, true)));
      else if (expired) card(t('The message box didn’t open.', 'Das Nachrichtenfeld hat sich nicht geöffnet.'),
        actions(button(t('Try Again', 'Noch einmal versuchen'), () => location.reload(), true)));
      else card(t(`Opening a chat in ${nameOf(site)}…`, `bleib öffnet einen Chat in ${nameOf(site)} …`));
      return false;
    }
    const exampleElsewhere = current?.stage === 'example' && (route.path !== providers[site].chat || location.search);
    if (exampleElsewhere || !providers[site].route.test(route.path) || route.hash || document.querySelector(temporaryChat)) {
      if (previousState === 'normal') return false;
      previousState = 'normal';
      // One click opens the regular new chat the import needs; bleib never asks in a temporary chat.
      card(t('The import continues in a regular new chat.', 'Der Import geht in einem neuen normalen Chat weiter.'),
        actions(button(t('New Chat', 'Neuer Chat'), () => { location.assign(providers[site].origin + providers[site].chat); }, true)));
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
    card(occupiedDraftLine(tour.language, site));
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
    if (['read', 'empty', 'unread'].includes(current.stage)) { paintPast(site); return; }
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
      card(autoReadReply[site]
        ? t(`Press Send, and bleib reads ${nameOf(site)}’s answer.`, `Drück auf Senden. Dann liest bleib die Antwort von ${nameOf(site)}.`)
        : t(`Press Send in ${nameOf(site)}.`, `Drück in ${nameOf(site)} auf Senden.`));
    } else if (current.stage === 'sent') {
      if (!autoReadReply[site]) { card(copyAnswerLine(current.language, site)); return; }
      card(t(`Reading ${nameOf(site)}’s answer…`, `bleib liest die Antwort von ${nameOf(site)} …`));
      void readAnswer(site);
    } else if (current.stage === 'practice' && !completedPractice) {
      show(chatPanel(t('Now try it: ask anything.', 'Probier es aus: Frag, was du möchtest.'),
        actions(button(t('Show What bleib Can Add', 'Zeig, was bleib hinzufügen kann'), async () => {
          if (page.state === 'chat') await offer(page.editor, draft(page.editor));
        }, true))), () => skipStep(), t('Close', 'Schließen'));
      // Show the ask at once, as AutoFill does when the field gets focus; the button stays for a retry.
      if (page.state === 'chat') void offer(page.editor, draft(page.editor));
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
  signal.addEventListener('abort', () => { clearTimeout(draftTimer); clearTimeout(answerTimer); clearTimeout(settingsTimer); clearTimeout(sendTimer); mark(); }, { once: true });
  return {
    paint, sending, suspend, recoverAnswer,
    edited: (editor: HTMLElement) => {
      ownSendPrompt = undefined;
      if (stagedDraft?.editor === editor) stagedDraft = undefined;
    },
    refresh: () => { suspended = false; refreshNeeded = true; void paint(); }, continued: (auto = true) => {
      completedPractice = true;
      const next = skip(t('Continue', 'Weiter'));
      next.dataset.nextStep = '';
      // After the Added moment practice ends by itself, as Setup Assistant moves on; Continue only gets there first.
      // After Undo it waits for the person, who may want to try again.
      if (auto) setTimeout(() => { if (next.isConnected && !signal.aborted && current) void skipStep(); }, 4000);
      return next;
    },
    // The switch bleib is about to flip, or the one left for the person's own tap, outlined on the AI's settings page.
    point: (node?: HTMLElement) => mark(node),
    position: () => {
      placeGuideOutline(outline, marked);
      if (marked && !outline.hidden) placePopover(controls, marked);
    },
    ready: () => !pending && !refreshNeeded,
    practice: () => current?.stage === 'practice',
    blocking: () => current && !['practice', 'review', 'read', 'empty', 'unread'].includes(current.stage),
  };
}

export function insertTourDraft(editor: HTMLElement, text: string) {
  if (!canHandOffContext(text)) return false;
  return document.visibilityState === 'visible' && insertDraft(editor, text);
}
