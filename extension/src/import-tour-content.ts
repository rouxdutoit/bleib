import { exportGuides } from './export-guide-data';
import { importPrompt } from './import-format';
import { draft, emptyDraft, insertDraft } from './insert';
import { memoryGuide, memorySettingsUrl, memoryState, memorySwitches } from './memory-guide';
import { send } from './messages';
import { destination, providers, surface, visible, type Site } from './providers';
import { actions, button, element, link } from './ui/elements';
import { chatPanel, status } from './ui/layout';
import { placeGuideOutline, placePopover } from './ui/position';
import { menuButton } from './ui/menu';
import { complete, completeButton } from './ui/button-state';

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
  const skip = (label = t('Skip tour', 'Tour überspringen'), next = false) => button(label, () => skipTour(next));
  async function full() {
    if ((await sendTour('full')).state === 'opened' && current && destination(location.href)?.site === 'gemini') {
      current.stage = 'export';
      await paintStage('gemini');
    }
  }
  const show = (node: HTMLElement) => {
    node.classList.add('tour-card');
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
    const done = completeButton(t('Done', 'Fertig'), t('Off', 'Aus'), async () => {
      await sendTour('continue', { off: memoryState(site) === 'off' });
    });
    if (state === 'off') {
      complete(done);
      const name = providers[site].name;
      card(t(`${name} doesn't keep new memories anymore.`, `${name} merkt sich nichts Neues mehr.`),
        element('p', t('Your bleib does, so do you.', 'Dein bleib behält deine Erinnerungen, und du auch.')), actions(
        done, button(t('Continue', 'Weiter'), async () => { await sendTour('continue', { off: true }); })));
    } else show(memoryGuide(site, state, true, current?.language,
      undefined, actions(...(state === 'unknown' ? [done] : []), skip()), true));
  }

  async function paintStage(site: Site) {
    const route = destination(location.href);
    if (!route || !current || signal.aborted || document.hidden) return;
    controls.lang = current.language;
    if (current.stage === 'export') { renderExport(site); return; }
    if (current.stage === 'settings') { renderSettings(site); return; }
    const page = surface(route);
    if (previousState === current.stage && controls.querySelector('.chat-card')) {
      if (review?.isConnected && page.state === 'chat') review.disabled = draft(page.editor) === original;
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
        if (signIn) card(t('Sign in, and bleib will pick up from here.', 'Melde dich an. Danach macht bleib hier weiter.'),
          actions(skip(t('Choose another AI', 'Andere KI wählen'), true), skip()));
        else if (expired) card(t('The message box didn’t open.', 'Das Nachrichtenfeld hat sich nicht geöffnet.'),
          actions(button(t('Try again', 'Erneut versuchen'), () => location.reload(), true), skip()));
        else card(t(`Opening a chat in ${name}…`, `bleib öffnet einen Chat in ${name} …`));
        return;
      }
      if (route.path !== providers[site].chat || route.hash || new URL(location.href).search ||
          document.querySelector('[data-testid="temporary-chat-button"][aria-pressed="true"], [aria-label="Temporary chat"][aria-pressed="true"], [aria-label="Incognito chat"][aria-pressed="true"]')) {
        if (previousState === 'normal') return;
        previousState = 'normal';
        card(t('Open a regular new chat to continue.', 'Öffne einen neuen normalen Chat, um fortzufahren.'), actions(skip()));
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
        card(t('Your draft is still here.', 'Dein Entwurf ist noch da.'), actions(skip(t('Choose another AI', 'Andere KI wählen'), true), skip()));
        return;
      }
      if ((await sendTour('drafted')).state !== 'owner_ok' || signal.aborted) return;
      if (!example) original = text;
      current.stage = example ? 'practice' : 'sent';
    }
    previousState = current.stage;
    if (current.stage === 'sent') {
      review = button(t('Review the answer', 'Antwort ansehen'), async () => { await sendTour('review'); }, true);
      review.classList.add('soft-disabled');
      review.disabled = page.state === 'chat' && draft(page.editor) === original;
      card(current.returning ? t('Send the import request.', 'Sende die Anfrage zum Import.') :
        t('bleib wrote this for you. Press Send.', 'bleib hat das für dich geschrieben. Drücke auf Senden.'),
        element('p', t('Copy the answer when it’s ready, then review it in bleib.', 'Kopiere die fertige Antwort und prüfe sie dann in bleib.')),
        actions(review, menuButton(t('More', 'Mehr'), [
          { label: t('Get everything', 'Alles mitnehmen'), run: full },
          { label: t('Skip tour', 'Tour überspringen'), run: () => skipTour() },
        ], t('More import options', 'Mehr Importoptionen'), 'plain').root));
    } else if (current.stage === 'memory') {
      card(t(`Your memories are in bleib. Turn off ${name}’s Memory?`, `Deine Erinnerungen sind in bleib. Memory in ${name} ausschalten?`),
        element('p', t(`Saved memories stay in ${name} until you remove them in its settings.`, `Gespeicherte Erinnerungen bleiben in ${name}, bis du sie dort in den Einstellungen entfernst.`)),
        actions(button(t('Turn off', 'Ausschalten'), async () => { await sendTour('settings'); }, true),
          button(t('Not now', 'Nicht jetzt'), async () => { await sendTour('continue'); })),
        actions(link(t(`Delete what ${name} saved…`, `Löschen, was ${name} gespeichert hat …`), memorySettingsUrl(site), true, 'text'), skip()));
    } else if (current.stage === 'practice' && !completedPractice) {
      card(t('Now try it: ask anything.', 'Probier es aus: Frag, was du möchtest.'),
        element('p', t('bleib can bring the way you like answers to your other AIs, too.', 'bleib kann deine Antwortvorlieben auch zu deinen anderen KI-Diensten mitnehmen.')),
        actions(button(t('Show what bleib can add', 'Zeig, was bleib hinzufügen kann'), async () => {
          if (page.state === 'chat') await offer(page.editor, draft(page.editor));
        }, true), skip(t('Continue', 'Weiter'), true)));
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
      return skip(t('Continue tour', 'Tour fortsetzen'), true);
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
