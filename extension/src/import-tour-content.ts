import { exportGuides } from './export-guide-data';
import { importPrompt } from '../../wallet/src/provider-reply';
import { draft, emptyDraft, insertDraft } from './insert';
import { memoryGuide, memoryState, memorySwitches } from './memory-guide';
import { send } from './messages';
import { destination, providers, surface, visible, type Site } from './providers';
import { actions, button, element } from './ui/elements';
import { chatPanel, status } from './ui/layout';
import { placeGuideOutline, placePopover } from './ui/position';
import { drawTick } from './ui/icons';
import { noticeClose } from './ui/bleib-card';

type Tour = { stage: string; language: 'en' | 'de'; example?: string; returning?: boolean };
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

  function renderSettings(site: Site) {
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
      notice.append(drawTick(), element('span', t('Your bleib does, so do you.', 'Dein bleib behält sie – und du auch.')));
      card(t(`${name} won’t keep new memories.`, `${name} behält keine neuen Erinnerungen mehr.`), notice, actions(done));
      // bleib sees the switch flip, so it carries on by itself after a moment, as Setup Assistant does.
      setTimeout(() => { if (!signal.aborted && memoryState(site) === 'off' && done.isConnected) void advance(); }, 2000);
    } else {
      // One way out (Not Now, which carries the tour on) and, where bleib can't see the switch to confirm it, a way
      // forward once the person has switched Memory off themselves (loop 3 P2-5).
      const later = button(t('Not Now', 'Nicht jetzt'), async () => { await sendTour('continue', {}); });
      later.classList.add('plain');
      const forward = state === 'unknown' ? [button(t('Done', 'Fertig'), async () => { await sendTour('continue', { off: false }); }, true)] : [];
      show(memoryGuide(site, state, true, current?.language, undefined, actions(later, ...forward), true), null);
    }

  }

  async function paintStage(site: Site) {
    const route = destination(location.href);
    if (!route || !current || signal.aborted || document.hidden) return;
    controls.lang = current.language;
    if (current.stage === 'export') { renderExport(site); return; }
    if (current.stage === 'settings') { renderSettings(site); return; }
    const page = surface(route);
    if (previousState === current.stage && controls.querySelector('.chat-card')) {
      if (review?.isConnected && page.state === 'chat') {
        review.disabled = draft(page.editor) === original;
        // Once the prompt is sent, the card says the next step instead of "Press Send" (journey A P1-5).
        const card = review.closest('.chat-card');
        const title = card?.querySelector('.chat-title-text');
        if (!review.disabled && title && card && !card.hasAttribute('data-sent')) {
          card.setAttribute('data-sent', '');
          const name = providers[site].name;
          title.textContent = t(`Copy ${name}’s answer when it’s ready.`, `Kopiere die Antwort von ${name}, sobald sie fertig ist.`);
          const hint = card.querySelector('p');
          if (hint) hint.textContent = t('Then choose Review the Answer.', 'Wähle dann „Antwort prüfen“.');
        }
      }
      return;
    }
    const name = providers[site].name;
    if (current.stage === 'draft' || current.stage === 'example') {
      if (page.state !== 'chat') {
        const signIn = /login|sign-in|auth/iu.test(route.path) || [...document.querySelectorAll<HTMLElement>('main a, main button, header a, header button')]
          .some(control => visible(control) && /^(?:sign in|log in|anmelden|einloggen)$/iu.test(control.textContent?.trim() ?? ''));
        const expired = performance.now() >= draftDeadline;
        if (!expired && !draftTimer) draftTimer = setTimeout(() => { draftTimer = undefined; void paint(); }, 200);
        const next = signIn ? 'sign-in' : expired ? 'slow' : 'loading';
        if (previousState === next) return;
        previousState = next;
        if (signIn) card(t('Sign in, and bleib will pick up from here.', 'Melde dich an. Danach macht bleib hier weiter.'));
        else if (expired) card(t('The message box didn’t open.', 'Das Nachrichtenfeld hat sich nicht geöffnet.'),
          actions(button(t('Try Again', 'Noch einmal versuchen'), () => location.reload(), true)));
        else card(t(`Opening a chat in ${name}…`, `bleib öffnet einen Chat in ${name} …`));
        return;
      }
      if (route.path !== providers[site].chat || route.hash || new URL(location.href).search ||
          document.querySelector('[data-testid="temporary-chat-button"][aria-pressed="true"], [aria-label="Temporary chat"][aria-pressed="true"], [aria-label="Incognito chat"][aria-pressed="true"]')) {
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
      if (!example) original = text;
      current.stage = example ? 'practice' : 'sent';
    }
    previousState = current.stage;
    if (current.stage === 'sent') {
      review = button(t('Review the Answer', 'Antwort prüfen'), async () => { await sendTour('review'); }, true);
      review.classList.add('soft-disabled');
      review.disabled = page.state === 'chat' && draft(page.editor) === original;
      card(current.returning ? t(`Press Send to ask ${name}.`, `Drück auf Senden, um ${name} zu fragen.`) :
        t('bleib wrote this for you. Press Send.', 'bleib hat das für dich geschrieben. Drück auf Senden.'),
        element('p', t('Copy the answer when it’s ready, then come back to your bleib.', 'Kopiere die Antwort, sobald sie fertig ist, und komm dann zurück zu deinem bleib.')),
        actions(review));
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
  signal.addEventListener('abort', () => { clearTimeout(draftTimer); mark(); }, { once: true });
  return {
    paint, skip, continued: () => {
      completedPractice = true;
      const next = skip(t('Continue Tour', 'Tour fortsetzen'), true);
      next.dataset.nextStep = '';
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
