import styles from './design.css';
import { copy, language, statusText } from './copy';
import { detectPreference } from './detect';
import { actions, button, element } from './elements';
import { draft, emptyDraft, insertDraft } from './insert';
import { fromExtension, reportUrl, send } from './messages';
import { destination, memories, surface } from './providers';

type Page = ReturnType<typeof surface>;
type Target = { id: string; href: string; editor: HTMLElement };

function attach() {
  const host = element('div');
  const root = host.attachShadow({ mode: FIXTURE_ORIGIN ? 'open' : 'closed' });
  const stylesheet = new CSSStyleSheet();
  stylesheet.replaceSync(styles);
  root.adoptedStyleSheets = [stylesheet];
  const controls = element('aside', '', 'surface quiet');
  controls.lang = language;
  controls.setAttribute('aria-label', copy.pageLabel);
  root.append(controls);
  document.documentElement.append(host);
  return { controls, host };
}

function initialize() {
  const { controls, host } = attach();
  let page: Page = { state: 'paused' };
  let href = '';
  let target: Target | undefined;
  let capture: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;

  const request = (action: string, values: Record<string, unknown> = {}) =>
    send({ action, href: location.href, ...values });

  function paint() {
    if (!host.isConnected) document.documentElement.append(host);
    const now = location.href;
    const next = surface(destination(now));
    if (now === href && next.state === page.state &&
        (next.state !== 'chat' || (page.state === 'chat' && next.editor === page.editor)) &&
        (next.state !== 'memory' || (page.state === 'memory' && next.panel === page.panel))) return;
    href = now;
    target = undefined;
    page = next;
    resting();
  }

  function replace(nodes: HTMLElement[], quiet: boolean) {
    controls.classList.toggle('quiet', quiet);
    controls.replaceChildren(...nodes);
  }

  function card(title: string, ...content: HTMLElement[]) {
    const panel = element('section', '', 'card');
    panel.append(element('h1', title), ...content);
    replace([panel], false);
  }

  function notice(message: string, review = false) {
    const status = element('p', message, 'status');
    status.setAttribute('role', 'status');
    const controls = [button(copy.close, resting)];
    if (review) controls.unshift(button(copy.review, async () => {
      const result = await request('suggestions');
      if (result.state !== 'opened') notice(statusText(result.state));
    }, true));
    card('bleib', status, actions(...controls));
  }

  function resting() {
    capture = undefined;
    if (page.state === 'chat') {
      replace([button(copy.use, beginFill)], true);
    } else if (page.state === 'memory') {
      replace([button(copy.import, reviewImport)], true);
    } else {
      const link = element('a', copy.report, 'action');
      link.href = reportUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const status = element('p', copy.paused, 'status');
      status.setAttribute('role', 'status');
      card('bleib', status, link);
    }
  }

  async function beginFill() {
    if (page.state !== 'chat' || !emptyDraft(page.editor)) return notice(copy.changed);
    target = { id: crypto.randomUUID(), href: location.href, editor: page.editor };
    const outcome = await request('fill', { target: target.id });
    if (outcome.state !== 'opened') notice(statusText(outcome.state));
  }

  function reviewImport() {
    const route = destination(location.href);
    if (!route || page.state !== 'memory') return;
    const entries = memories(route.site, route);
    if (!entries) return notice(copy.paused);
    if (!entries.length) return notice(copy.emptyMemory);
    card(copy.importTitle, element('p', copy.importBody, 'secondary'),
      actions(button(copy.import, () => importEntries(entries), true), button(copy.cancel, resting)));
    controls.querySelector('button')?.focus();
  }

  async function importEntries(entries: string[]) {
    const route = destination(location.href);
    if (!route || location.href !== href || JSON.stringify(entries) !== JSON.stringify(memories(route.site, route))) {
      return notice(copy.paused);
    }
    const result = await request('import', { entries });
    if (location.href !== href) return;
    if (result.state === 'queued') notice(copy.queued(result.count ?? 0), true);
    else notice(statusText(result.state));
  }

  async function suggest(editor: HTMLElement, note: string, at: string) {
    if (at !== location.href || page.state !== 'chat' || page.editor !== editor || detectPreference(draft(editor)) !== note) return;
    if ((await request('claim')).state !== 'show' || at !== location.href || detectPreference(draft(editor)) !== note) return;
    capture = note;
    const excerpt = element('p', note);
    excerpt.dir = 'auto';
    card(copy.saveTitle, excerpt, actions(
      button(copy.save, async () => {
        const actual = surface(destination(at));
        if (capture !== note || at !== location.href || actual.state !== 'chat' || actual.editor !== editor ||
            detectPreference(draft(editor)) !== note) return;
        const result = await request('suggest', { note });
        if (at === location.href) notice(result.state === 'queued' ? copy.saved : statusText(result.state), result.state === 'queued');
      }, true),
      button(copy.notNow, resting),
      button(copy.never, async () => {
        if ((await request('mute')).state === 'muted') resting();
        else notice(copy.unavailable);
      }),
    ));
  }

  function onInput(event: Event) {
    if (!event.isTrusted || (event instanceof InputEvent && event.isComposing) || page.state !== 'chat' || event.target !== page.editor) return;
    clearTimeout(timer);
    if (capture) resting();
    const editor = page.editor;
    const note = detectPreference(draft(editor));
    const at = location.href;
    if (note) timer = setTimeout(() => { void suggest(editor, note, at); }, 850);
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!fromExtension(sender) || sender.tab || !target || message?.target !== target.id || message.href !== target.href ||
        target.href !== location.href || !['check', 'insert'].includes(String(message.action))) return;
    const actual = surface(destination(location.href));
    if (actual.state !== 'chat' || actual.editor !== target.editor || !emptyDraft(target.editor)) {
      return respond({ ok: false });
    }
    if (message.action === 'check') return respond({ ok: true });
    const editor = target.editor;
    target = undefined;
    const ok = typeof message.content === 'string' && message.content.length <= 4096 && insertDraft(editor, message.content);
    if (ok) notice(copy.inserted);
    return respond({ ok });
  });

  function schedulePaint() {
    if (renderTimer !== undefined) return;
    renderTimer = setTimeout(() => {
      renderTimer = undefined;
      paint();
    }, 200);
  }
  new MutationObserver(schedulePaint).observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, characterData: true,
    attributeFilter: ['class', 'hidden', 'aria-hidden', 'contenteditable', 'aria-label', 'disabled', 'readonly'],
  });
  document.addEventListener('input', onInput, true);
  document.addEventListener('compositionend', onInput, true);
  window.addEventListener('hashchange', schedulePaint);
  window.addEventListener('popstate', schedulePaint);
  paint();
}

if (destination(location.href)) initialize();
