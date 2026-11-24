import styles from './design.css';
import { copy, language, statusText } from './copy';
import { TypedDraft } from './typed-draft';
import { candidateFact } from './detect';
import { actions, button, element } from './elements';
import { draft, emptyDraft, prependDraft, undoPrefix } from './insert';
import { fromExtension, reportUrl, send } from './messages';
import { hasProviderConsent } from './provider-consent';
import { destination, memories, surface } from './providers';

type Target = { id: string; href: string; editor: HTMLElement };

function initialize() {
  const host = element('div');
  for (const [name, value] of Object.entries({ all: 'initial', position: 'fixed', inset: 'auto 16px 16px auto', margin: '0', padding: '0', border: '0', background: 'transparent', isolation: 'isolate', zIndex: '2147483647' })) {
    host.style.setProperty(name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()), value, 'important');
  }
  host.setAttribute('popover', 'manual');
  const shadow = host.attachShadow({ mode: FIXTURE_ORIGIN ? 'open' : 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];
  const controls = element('aside', '', 'surface quiet');
  controls.lang = language;
  controls.setAttribute('aria-label', copy.pageLabel);
  shadow.append(controls);
  document.documentElement.append(host);
  host.showPopover?.();
  let typed = new TypedDraft();
  let manualChange: { editor: HTMLElement; prefix: string; original: string } | undefined;
  let href = '';
  let page: ReturnType<typeof surface> = { state: 'paused' };
  let target: Target | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let rendering = false;
  let editing = false;
  let filled = false;
  let attempted = '';
  let imported = false;
  let lastCapture = '';

  const request = (action: string, values: Record<string, unknown> = {}) =>
    send({ action, href: location.href, ...values });

  function show(message: string, ...buttons: HTMLElement[]) {
    const label = element('p', message, 'status');
    label.setAttribute('role', 'status');
    controls.replaceChildren(label, ...buttons);
  }

  function resting() {
    if (page.state === 'chat') controls.replaceChildren(button(copy.use, manualFill));
    else if (page.state === 'memory') controls.replaceChildren(button(copy.import, () => importVisible(false)));
    else {
      const link = element('a', copy.report, 'action');
      link.href = reportUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      show(copy.paused, link);
    }
  }

  async function manualFill() {
    if (page.state !== 'chat' || !emptyDraft(page.editor)) return show(copy.changed);
    target = { id: crypto.randomUUID(), href, editor: page.editor };
    const result = await request('fill', { target: target.id });
    if (result.state !== 'opened') show(statusText(result.state));
  }

  async function importVisible(planned: boolean) {
    const route = destination(location.href);
    if (!route || page.state !== 'memory') return;
    const entries = memories(route.site, route);
    if (!entries) return show(copy.paused);
    if (!entries.length) return show(copy.emptyMemory);
    const at = href;
    const result = await request(planned ? 'import-complete' : 'import', { entries });
    if (href !== at) return;
    if (result.state === 'queued') {
      imported = true;
      show(copy.queued(result.count ?? 0), button(copy.review, async () => { await request('suggestions'); }));
    } else show(statusText(result.state));
  }

  function paint() {
    const next = surface(destination(location.href));
    const changed = href !== location.href || next.state !== page.state ||
      next.state === 'chat' && page.state === 'chat' && next.editor !== page.editor;
    if (changed) {
      href = location.href;
      page = next;
      target = undefined;
      filled = false;
      attempted = '';
      lastCapture = '';
      typed = new TypedDraft();
      manualChange = undefined;
      imported = false;
      resting();
    }
    if (next.state === 'memory' && !imported) {
      imported = true;
      void request('import-plan').then(result => {
        if (result.state === 'import') void importVisible(true);
      });
    }
  }

  async function saveFact(editor: HTMLElement, note: string, at: string) {
    if (note === lastCapture) return;
    lastCapture = note;
    const result = await request('capture', { note });
    if (at !== href || !editor.isConnected || draft(editor).trim() !== note) return;
    if (result.state === 'saved' && result.id) {
      show(copy.autoSaved, button(copy.undo, async () => {
        const outcome = await request('undo-save', { id: result.id });
        show(statusText(outcome.state));
      }));
    }
    if (result.state === 'duplicate') show(copy.autoSaved);
    if (['locked', 'unpaired', 'offline', 'host_missing'].includes(result.state)) {
      show(statusText(result.state), button(copy.wallet, async () => { await request('wallet'); }));
    }
    // Uncertain and sensitive candidates wait in the weekly review without an interruption.
  }

  const newChat = () => {
    const route = destination(href);
    return route && ['/', '/new', '/new/', '/app', '/app/'].includes(route.path);
  };

  async function quietFill(editor: HTMLElement, original: string, at: string) {
    if (filled || !newChat() || original === attempted || original.length < 3 || original.length > 500) return;
    attempted = original;
    const result = await request('quiet-fill', { request: original, language });
    const current = surface(destination(location.href));
    if (href !== at || location.href !== at || current.state !== 'chat' || current.editor !== editor ||
        page.state !== 'chat' || page.editor !== editor || draft(editor) !== original) return;
    if (result.state === 'approval_required' && result.approve_url) {
      show(copy.reviewNeeded, button(copy.request, async () => { await request('approval', { url: result.approve_url }); }),
        button(copy.check, async () => { attempted = ''; await quietFill(editor, original, at); }));
    } else if (result.state === 'released' && result.content) {
      const prefix = result.content + '\n';
      editing = true;
      const inserted = prependDraft(editor, original, prefix);
      editing = false;
      filled = true;
      if (!inserted) return show(copy.released_but_changed);
      show(copy.autoAdded, button(copy.removeDraft, () => {
        editing = true;
        const restored = undoPrefix(editor, original, prefix);
        editing = false;
        show(restored ? copy.draftRemoved : copy.changed);
      }));
    } else if (['locked', 'unpaired', 'offline', 'host_missing'].includes(result.state)) {
      show(statusText(result.state), button(copy.wallet, async () => { await request('wallet'); }));
    }
  }

  function onInput(event: Event) {
    if (editing || !event.isTrusted || page.state !== 'chat' || event.target !== page.editor ||
        event instanceof InputEvent && event.isComposing) return;
    clearTimeout(timer);
    const editor = page.editor;
    if (!(event instanceof InputEvent) || !typed.input(draft(editor), event.data, event.inputType, Date.now())) return;
    const at = href;
    timer = setTimeout(() => {
      const current = surface(destination(location.href));
      if (location.href !== at || current.state !== 'chat' || current.editor !== editor ||
          page.state !== 'chat' || page.editor !== editor) return;
      const text = typed.read(draft(editor), Date.now());
      if (text === undefined) return;
      const fact = candidateFact(text);
      if (fact) void saveFact(editor, fact, at);
      else void quietFill(editor, text, at);
    }, 1200);
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!fromExtension(sender) || sender.tab || !target || message?.target !== target.id || message.href !== target.href ||
        target.href !== location.href || !['check', 'insert'].includes(String(message.action))) return;
    const current = surface(destination(location.href));
    if (current.state !== 'chat' || current.editor !== target.editor || !emptyDraft(target.editor)) return respond({ ok: false });
    if (message.action === 'check') return respond({ ok: true });
    const editor = target.editor;
    target = undefined;
    editing = true;
    const content = typeof message.content === 'string' ? message.content : '';
    const original = typeof message.original === 'string' ? message.original : '';
    const prefix = original && content.endsWith(original) ? content.slice(0, -original.length) : '';
    const ok = prefix.endsWith('\n') && content.length <= 4096 && prependDraft(editor, '', content);
    editing = false;
    filled = ok;
    if (ok) {
      manualChange = { editor, prefix, original };
      show(copy.autoAdded, button(copy.removeDraft, () => {
        const restored = manualChange && undoPrefix(manualChange.editor, manualChange.original, manualChange.prefix);
        manualChange = undefined;
        show(restored ? copy.draftRemoved : copy.changed);
      }));
    }
    respond({ ok });
  });

  new MutationObserver(() => {
    if (rendering) return;
    rendering = true;
    setTimeout(() => { rendering = false; paint(); }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'aria-hidden', 'contenteditable', 'disabled', 'readonly'] });
  document.addEventListener('keydown', event => {
    if (!event.isTrusted || page.state !== 'chat' || event.target !== page.editor || event.isComposing) return;
    typed.key(event.key, draft(page.editor), Date.now(), event.ctrlKey || event.metaKey || event.altKey);
  }, true);
  document.addEventListener('input', onInput, true);
  document.addEventListener('compositionend', onInput, true);
  window.addEventListener('hashchange', paint);
  window.addEventListener('popstate', paint);
  paint();
}

void hasProviderConsent().then(allowed => {
  if (allowed && destination(location.href)) initialize();
}, () => {});
