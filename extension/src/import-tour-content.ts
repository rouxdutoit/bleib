import { exportGuides } from './export-guide-data';
import { importPrompt } from '../../wallet/src/provider-reply';
import { answerBaseline, answerWatcher, extendBaseline, importAnswerText, newReply, stillWriting, type AnswerBaseline } from './import-answer';
import { draft, emptyDraft, insertDraft } from './insert';
import { memoryGuide, memoryState, memorySwitches, settledMemoryState, switchMemoryOff } from './memory-guide';
import { send } from './messages';
import { destination, loginUrl, providers, signedIn, surface, visible, type Site } from './providers';
import { actions, button, element, setLines } from './ui/elements';
import { chatPanel, status } from './ui/layout';
import { placeGuideOutline, placePopover } from './ui/position';
import { drawTick } from './ui/icons';
import { noticeClose } from './ui/bleib-card';

// A temporary chat, as each AI marks it today (spike, 29 Nov 2026): ChatGPT's data-state, Gemini's button label that
// offers to turn it off, and the older aria-pressed.
const temporaryChat = ['[data-testid="temporary-chat-button"]:is([data-state="on"], [data-state="active"], [data-state="checked"], [aria-pressed="true"])',
  '[aria-label="Temporary chat"][aria-pressed="true"]', '[aria-label="Incognito chat"][aria-pressed="true"]',
  'button[aria-label="Turn off temporary chat"]', 'button[aria-label="Temporären Chat deaktivieren"]'].join(', ');

type Tour = { stage: string; language: 'en' | 'de'; example?: string; position?: number; total?: number };
const sendTour = (action: string, args: Record<string, unknown> = {}) => send({ action: 'tour-' + action, ...args });
const sample = {
  flight: ['Plan a flight.', 'Plane einen Flug.'],
  dinner: ['What should I cook tonight?', 'Was soll ich heute Abend kochen?'],
  work: ['Write an email.', 'Schreib eine E-Mail.'],
  weekend: ['Plan a weekend in Lisbon.', 'Plane ein Wochenende in Lissabon.'],
} as const;

export function importTourContent(controls: HTMLElement, outline: HTMLElement, signal: AbortSignal,
  stageDraft: (editor: HTMLElement, text: string) => boolean,
  offer: (editor: HTMLElement, text: string) => Promise<void>, reset: () => void) {
  let current: Tour | undefined;
  let lastRoute = '';
  let pending = false;
  let marked: HTMLElement | undefined;
  let previousState: string | undefined;
  let review: HTMLButtonElement | undefined;
  let original: string | undefined;
  let draftDeadline = 0;
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let newTabRequested = false;
  let completedPractice = false;
  // bleib reads its own answer block once the AI has finished writing it, so nobody copies it (journey loop 4 P1-1), and
  // only from the reply the AI wrote after Send (loop 5 security P1-2): the page as it was when the prompt was written,
  // and again at Send, is the baseline nothing in which is ever read.
  let settingsSince = performance.now();
  let settingsTimer: ReturnType<typeof setTimeout> | undefined;
  let watchAnswer = answerWatcher();
  let watchReply = answerWatcher(3000);
  let baseline: AnswerBaseline | undefined;
  let promptSent = false;
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  let answerSent = false;
  let pasteOffered = false;
  async function readAnswer(site: Site) {
    if (answerSent || signal.aborted || current?.stage !== 'sent' || !promptSent || !baseline) return;
    const reply = newReply(site, baseline);
    const writing = reply ? stillWriting(site, reply) : false;
    const found = reply && !writing ? importAnswerText(site, reply, baseline) : undefined;
    const settled = watchAnswer(found);
    // A finished reply with no clean bleib-import block: the person copies it and pastes it into bleib instead.
    const finished = reply && !writing ? watchReply(reply.textContent?.trim() || undefined) : watchReply(undefined);
    clearTimeout(answerTimer);
    if (reply && !settled) answerTimer = setTimeout(() => { answerTimer = undefined; void readAnswer(site); }, 400);
    if (!settled) { if (finished && !found) offerPaste(site); return; }
    answerSent = true;
    if ((await sendTour('answer', { text: settled })).state !== 'opened') answerSent = false;
  }
  function offerPaste(site: Site) {
    const card = review?.closest('.chat-card');
    const title = card?.querySelector('.chat-title-text');
    if (pasteOffered || !review || !card || !title) return;
    pasteOffered = true;
    const name = providers[site].name;
    title.textContent = t(`bleib couldn’t find the list in ${name}’s answer.`, `bleib hat die Liste in der Antwort von ${name} nicht gefunden.`);
    const hint = card.querySelector('p');
    if (hint) setLines(hint, t('Copy the answer, then paste it into bleib.', 'Kopiere die Antwort und füge sie dann in bleib ein.'));
    review.textContent = t('Paste Answer', 'Antwort einfügen');
  }
  // The person's own Send (a trusted click or Return): the prompt leaves now, so anything on the page is not its answer.
  function sending(site: Site, editor: HTMLElement) {
    if (current?.stage !== 'sent' || !baseline || promptSent || draft(editor) !== original) return;
    extendBaseline(baseline);
    promptSent = true;
    void readAnswer(site);
  }

  const t = (en: string, de: string) => current?.language === 'de' ? de : en;
  async function skipTour(next = false) {
    if ((await sendTour('skip', { next })).state !== 'opened') return;
    current = undefined;
    mark();
    reset();
  }
  const skip = (label = t('Skip Tour', 'Tour überspringen'), next = false) => button(label, () => skipTour(next));
  // `dismiss: null` leaves the card without its ×, where the card's own Not Now is the one way out (loop 3 P2-5).
  const show = (node: HTMLElement, dismiss: (() => void) | null = () => skipTour(true), label = t('Skip Tour', 'Tour überspringen')) => {
    node.classList.add('tour-card');
    if (dismiss) {
      const close = noticeClose(label, dismiss);
      close.classList.add('tip-dismiss');
      node.querySelector('h2')?.append(close);
    }
    controls.replaceChildren(node);
  };
  const card = (title: string, ...nodes: HTMLElement[]) => show(chatPanel(title, ...nodes));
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
    const steps = element('ol', '', 'memory-steps');
    steps.append(...exportGuides[site].instructions.map(([en, de]) => element('li', t(en, de))));
    card(t(`Waiting for your ${providers[site].name} export`, `Dein Export von ${providers[site].name} steht noch aus`),
      ...(marked ? [status(t('Choose the highlighted Export Data button.', 'Wähle die markierte Schaltfläche „Daten exportieren“.'))] : [steps]),
      element('p', t('The download link arrives by email.', 'Der Downloadlink kommt per E-Mail.')), actions(skip(t('Done', 'Fertig'))));
  }

  // The quiet check after an empty answer: the switch's state, read with no click, then the next AI (founder, loop 5).
  let checking = false;
  async function checkEmpty(site: Site) {
    if (checking) return;
    checking = true;
    card(t(`Checking ${providers[site].name}’s memory…`, `bleib prüft das Gedächtnis von ${providers[site].name} …`));
    const state = await settledMemoryState(site);
    if (!signal.aborted) await sendTour('memory-checked', { state });
  }

  // Switch Off was the person's tap in bleib: bleib flips the switch here itself and confirms it (founder, loop 5).
  // When the page doesn't confirm it, the guide points at the switch and says bleib couldn't.
  let switchTried = false;
  let switchFailed = false;
  function renderSettings(site: Site) {
    if (!switchTried && memoryState(site) === 'on') {
      switchTried = true;
      card(t(`Switching off ${providers[site].name}’s memory…`, `bleib schaltet das Gedächtnis von ${providers[site].name} aus …`));
      void switchMemoryOff(site).then(outcome => { switchFailed = outcome !== 'off'; previousState = undefined; if (!signal.aborted) renderSettings(site); });
      return;
    }
    if (!switchTried && memoryState(site) === 'unknown' && performance.now() - settingsSince < 6000) {
      if (!settingsTimer) settingsTimer = setTimeout(() => { settingsTimer = undefined; if (!signal.aborted) renderSettings(site); }, 300);
      return;
    }
    const state = memoryState(site);
    const active = memorySwitches(site).filter(control =>
      control instanceof HTMLInputElement ? control.checked : control.getAttribute('aria-checked') === 'true');
    mark(active.length === 1 ? active[0] : undefined);
    if (previousState === state) return;
    previousState = state;
    const off = state === 'off';
    const advance = async () => { await sendTour('continue', { off: memoryState(site) === 'off' }); };
    // Continue is the primary only once Memory is off; until then the person can leave with Not Now (journey A P1-6).
    const done = button(off ? t('Continue', 'Weiter') : t('Not Now', 'Nicht jetzt'), advance, off);
    if (!off) done.classList.add('plain');
    if (off) {
      const name = providers[site].name;
      const notice = element('p', '', 'setup-success done');
      notice.setAttribute('role', 'status');
      // Decision 4: the founder's line, split as the headline and the ticked line. Switching Memory off stops new
      // memories; what the AI already saved stays there, so the headline says only that (journey A P1-7).
      notice.append(drawTick(), element('span', t('Your bleib keeps your memories, and so do you.', 'Dein bleib behält deine Erinnerungen – und du auch.')));
      card(t(`${name} won’t keep new memories.`, `${name} behält keine neuen Erinnerungen mehr.`), notice, actions(done));
      // bleib sees the switch flip, so it carries on by itself after a moment, as Setup Assistant does.
      setTimeout(() => { if (!signal.aborted && memoryState(site) === 'off' && done.isConnected) void advance(); }, 2000);
    } else {
      // One way out (Not Now, which carries the tour on) and, where bleib can't see the switch to confirm it, a way
      // forward once the person has switched Memory off themselves (loop 3 P2-5).
      const later = button(t('Not Now', 'Nicht jetzt'), async () => { await sendTour('continue', {}); });
      later.classList.add('plain');
      const forward = state === 'unknown' ? [button(t('Done', 'Fertig'), async () => { await sendTour('continue', { off: false }); }, true)] : [];
      const guide = memoryGuide(site, state, true, current?.language, undefined, actions(later, ...forward), true, true);
      // Said plainly: bleib tried and the page didn't confirm it; the outlined switch is the person's.
      if (switchFailed) guide.querySelector('h2')?.after(element('p', t(`bleib couldn’t switch off ${providers[site].name}’s memory here. Switch off the outlined switch.`,
        `bleib konnte das Gedächtnis von ${providers[site].name} hier nicht ausschalten. Schalte den markierten Schalter aus.`), 'secondary'));
      show(guide, null);
    }

  }

  async function paintStage(site: Site) {
    const route = destination(location.href);
    if (!route || !current || signal.aborted) return;
    // A reply finishes in a background tab too (spike, 29 Nov 2026): bleib reads it there, so the person comes back to a
    // finished result and the next AI can follow. Nothing else is drawn while the tab is hidden.
    if (document.hidden) {
      if (current.stage === 'sent' && previousState === 'sent') void readAnswer(site);
      return;
    }
    controls.lang = current.language;
    if (current.stage === 'export') { renderExport(site); return; }
    if (current.stage === 'settings') { renderSettings(site); return; }
    if (current.stage === 'checking') { void checkEmpty(site); return; }
    const page = surface(route);
    if (previousState === current.stage && controls.querySelector('.chat-card')) {
      if (review?.isConnected && page.state === 'chat') {
        review.disabled = draft(page.editor) === original;
        // A Send bleib didn't see (a provider's own shortcut): the prompt left the composer, and the baseline from when
        // it was written still holds everything that was there before.
        if (!review.disabled && current.stage === 'sent') promptSent ||= Boolean(baseline);
        // Once the prompt is sent, the card says the next step instead of "Press Send" (journey A P1-5).
        const card = review.closest('.chat-card');
        const title = card?.querySelector('.chat-title-text');
        if (!review.disabled && title && card && !card.hasAttribute('data-sent')) {
          card.setAttribute('data-sent', '');
          const name = providers[site].name;
          title.textContent = t(`bleib reads ${name}’s answer when it’s ready.`, `bleib liest die Antwort von ${name}, sobald sie fertig ist.`);
          const hint = card.querySelector('p');
          if (hint) setLines(hint, t('Your bleib opens by itself.', 'Dein bleib öffnet sich von selbst.'));
        }
      }
      if (current.stage === 'sent') void readAnswer(site);
      return;
    }
    const name = providers[site].name;
    if (current.stage === 'draft' || current.stage === 'example') {
      // Signed-out ChatGPT and Gemini still show a message box, so bleib drafts only once the page's own account control
      // is there; it usually appears within a second (spike, 29 Nov 2026).
      const accountMissing = page.state === 'chat' && !signedIn(site);
      const waitedForAccount = performance.now() - (draftDeadline - 15_000) >= 4000;
      if (page.state !== 'chat' || accountMissing) {
        const signIn = accountMissing ? waitedForAccount : /login|sign-in|auth/iu.test(route.path) || [...document.querySelectorAll<HTMLElement>('main a, main button, header a, header button')]
          .some(control => visible(control) && /^(?:sign in|log in|anmelden|einloggen)$/iu.test(control.textContent?.trim() ?? ''));
        const expired = performance.now() >= draftDeadline;
        if (!expired && !draftTimer) draftTimer = setTimeout(() => { draftTimer = undefined; void paint(); }, 200);
        const next = signIn ? 'sign-in' : expired ? 'slow' : 'loading';
        if (previousState === next) return;
        previousState = next;
        // One way forward: the AI's own sign-in page; bleib carries on by itself once the chat box is back.
        if (signIn) card(t('Sign in, and bleib will pick up from here.', 'Melde dich an. Danach macht bleib hier weiter.'),
          actions(button(t('Log In', 'Anmelden'), () => { location.assign(loginUrl(site)); }, true)));
        else if (expired) card(t('The message box didn’t open.', 'Das Nachrichtenfeld hat sich nicht geöffnet.'),
          actions(button(t('Try Again', 'Noch einmal versuchen'), () => location.reload(), true)));
        else card(t(`Opening a chat in ${name}…`, `bleib öffnet einen Chat in ${name} …`));
        return;
      }
      if (route.path !== providers[site].chat || route.hash || new URL(location.href).search ||
          document.querySelector(temporaryChat)) {
        if (previousState === 'normal') return;
        previousState = 'normal';
        // One click opens the regular new chat the import needs, instead of saying where to find it.
        card(t('The import continues in a regular new chat.', 'Der Import geht in einem neuen normalen Chat weiter.'),
          actions(button(t('New Chat', 'Neuer Chat'), () => { location.assign(providers[site].origin + providers[site].chat); }, true)));
        return;
      }
      const example = current.stage === 'example';
      const key = current.example && Object.hasOwn(sample, current.example) ? current.example as keyof typeof sample : 'weekend';
      const text = example ? t(sample[key][0], sample[key][1]) : importPrompt(site, current.language);
      if (draft(page.editor) !== text && (!emptyDraft(page.editor) || !stageDraft(page.editor, text))) {
        if (!example && !emptyDraft(page.editor) && !newTabRequested) {
          newTabRequested = true;
          if ((await sendTour('fresh-chat')).state === 'opened') { current = undefined; reset(); return; }
        }
        if (previousState === 'occupied') return;
        previousState = 'occupied';
        card(t('Your draft is still here.', 'Dein Entwurf ist noch da.'));
        return;
      }
      if ((await sendTour('drafted')).state !== 'owner_ok' || signal.aborted) return;
      if (!example) { original = text; baseline = answerBaseline(); promptSent = false; pasteOffered = false; }
      current.stage = example ? 'practice' : 'sent';
    }
    previousState = current.stage;
    if (current.stage === 'sent') {
      review = button(t('Review the Answer', 'Antwort prüfen'), async () => { await sendTour('review'); }, true);
      review.classList.add('soft-disabled');
      review.disabled = page.state === 'chat' && draft(page.editor) === original;
      // Between AIs the card says where the import is ("2 of 3"), as the checklist did, so no stop is needed there.
      const step = current.position && current.total && current.total > 1
        ? [status(t(`${current.position} of ${current.total} · ${name}`, `${current.position} von ${current.total} · ${name}`))] : [];
      // One coach line for every AI (loop 5 journey P2-14); the step line says which AI it is.
      card(t('bleib wrote this for you. Press Send.', 'bleib hat das für dich geschrieben. Drück auf Senden.'), ...step,
        element('p', t('bleib reads the answer when it’s ready.', 'bleib liest die Antwort, sobald sie fertig ist.')),
        actions(review));
      void readAnswer(site);
    } else if (current.stage === 'practice' && !completedPractice) {
      card(t('Now try it: ask anything.', 'Probier es aus: Frag, was du möchtest.'),
        element('p', t('bleib can bring the way you like answers to your other AIs, too.', 'bleib kann deine Antwortvorlieben auch zu deinen anderen KIs mitnehmen.')),
        actions(button(t('Show What bleib Can Add', 'Zeig, was bleib hinzufügen kann'), async () => {
          if (page.state === 'chat') await offer(page.editor, draft(page.editor));
        }, true)));
      // Show the ask at once, as AutoFill does when the field gets focus; the button stays for a retry.
      if (page.state === 'chat') void offer(page.editor, draft(page.editor));
    }
  }

  async function paint() {
    if (pending || signal.aborted) return;
    const route = destination(location.href);
    if (!route) return;
    pending = true;
    try {
      if (lastRoute !== location.href) {
        lastRoute = location.href;
        watchAnswer = answerWatcher();
        watchReply = answerWatcher(3000);
        settingsSince = performance.now();
        switchTried = false;
        switchFailed = false;
        checking = false;
        answerSent = false;
        pasteOffered = false;
        draftDeadline = performance.now() + 15_000;
        newTabRequested = false;
        previousState = undefined;
        mark();
        const result = await sendTour('status');
        current = result.state === 'owner_ok' ? result.value as Tour : undefined;
      }
      await paintStage(route.site);
    } finally { pending = false; }
  }
  signal.addEventListener('abort', () => { clearTimeout(draftTimer); clearTimeout(answerTimer); clearTimeout(settingsTimer); mark(); }, { once: true });
  return {
    paint, skip, sending, continued: (auto = true) => {
      completedPractice = true;
      const next = skip(t('Continue Tour', 'Tour fortsetzen'), true);
      next.dataset.nextStep = '';
      // After the Added moment the tour carries on by itself, as it does once Memory is off; Continue only gets there
      // first. After Undo it waits for the person, who may want to try again.
      if (auto) setTimeout(() => { if (next.isConnected && !signal.aborted && current) void skipTour(true); }, 4000);
      return next;
    },
    position: () => {
      placeGuideOutline(outline, marked);
      if (marked && !outline.hidden) placePopover(controls, marked);
    },
    practice: () => current?.stage === 'practice',
    blocking: () => current && !['practice', 'review'].includes(current.stage),
  };
}

export function insertTourDraft(editor: HTMLElement, text: string) {
  return document.visibilityState === 'visible' && insertDraft(editor, text);
}
