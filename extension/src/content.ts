import styles from './design.css';
import { addedCard, card, complete, completeButton, pill, savedCard, shareCard, waitForCompletion } from './cards';
import { copy, language, statusText } from './copy';
import { TypedDraft } from './typed-draft';
import { candidateFact } from './detect';
import { actions, button, element } from './elements';
import { draft, emptyDraft, prependDraft, undoPrefix } from './insert';
import { fromExtension, reply, reportUrl, send, type Reply } from './messages';
import { isMemorySettings, memoryGuide, memoryState } from './memory-guide';
import { onConsentWithdrawn, providerTextAccess } from './provider-consent';
import { destination, memories, providers, surface } from './providers';

type Target = { id: string; href: string; editor: HTMLElement };

function initialize(signal: AbortSignal) {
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
  let href = '';
  let page: ReturnType<typeof surface> = { state: 'paused' };
  let target: Target | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let repaint: ReturnType<typeof setTimeout> | undefined;
  let editing = false;
  let filled = false;
  let attempted = '';
  let imported = false;
  let importCount: number | undefined;
  let observedMemory: ReturnType<typeof memoryState> | undefined;
  let lastCapture = '';
  let awaitingDraft = false;
  let activeOffer: { ticket: string; at: string } | undefined;

  const request = (action: string, values: Record<string, unknown> = {}) =>
    signal.aborted ? Promise.resolve(reply('consent_required')) : send({ action, href: location.href, ...values });

  function show(message: string, ...buttons: HTMLElement[]) {
    const label = element('p', message, 'status');
    label.setAttribute('role', 'status');
    controls.replaceChildren(label, ...buttons);
  }

  function resting() {
    const offer = activeOffer;
    activeOffer = undefined;
    if (offer?.at === location.href) void request('quiet-choice', { ticket: offer.ticket, mode: 'cancel', include: [] });
    awaitingDraft = false;
    const route = destination(href);
    if (route && (importCount !== undefined || isMemorySettings(route))) {
      observedMemory = isMemorySettings(route) ? memoryState(route.site) : 'unknown';
      const guide = memoryGuide(route.site, observedMemory, importCount !== undefined);
      if (importCount !== undefined) show(copy.queued(importCount), button(copy.review, async () => { await request('suggestions'); }), guide);
      else if (page.state === 'memory') controls.replaceChildren(button(copy.import, () => importVisible(false)), guide);
      else controls.replaceChildren(guide);
    } else if (page.state === 'chat') controls.replaceChildren(button(copy.use, manualFill));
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
    if (await providerTextAccess() !== 'allowed' || signal.aborted) return;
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
      importCount = result.count ?? 0;
      resting();
    } else show(statusText(result.state));
  }

  function paint() {
    const route = destination(location.href);
    const next = surface(route);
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
      imported = false;
      importCount = undefined;
      observedMemory = undefined;
      resting();
    } else if (route && isMemorySettings(route) && memoryState(route.site) !== observedMemory) resting();
    if (next.state === 'memory' && !imported) {
      imported = true;
      void request('import-plan').then(result => {
        if (result.state === 'import') void importVisible(true);
      });
    }
  }

  function sameDraft(editor: HTMLElement, original: string, at: string) {
    if (signal.aborted || location.href !== at || href !== at || draft(editor) !== original) return false;
    const current = surface(destination(at));
    return current.state === 'chat' && current.editor === editor;
  }

  async function saveFact(editor: HTMLElement, note: string, at: string) {
    if (note === lastCapture) return;
    lastCapture = note;
    const original = draft(editor);
    const result = await request('capture', { note });
    if (result.state === 'quiet' && lastCapture === note) lastCapture = '';
    const route = destination(at);
    if (!route || await providerTextAccess(route.site) !== 'allowed' || !sameDraft(editor, original, at)) return;
    if (result.state === 'saved' && result.id) {
      controls.replaceChildren(savedCard(note, result.kind, async () => {
        const outcome = await request('undo-save', { id: result.id });
        if (location.href === at && !signal.aborted) show(statusText(outcome.state), button(copy.use, manualFill));
      }));
    } else if (result.state === 'duplicate') {
      controls.replaceChildren(savedCard(note, result.kind));
    } else if (result.state === 'confirm_save' && result.ticket) {
      confirmSave(editor, original, note, result.ticket, result.kind, at);
    } else if (['locked', 'unpaired', 'offline', 'host_missing'].includes(result.state)) {
      show(statusText(result.state), button(copy.wallet, async () => { await request('wallet'); }));
    }
  }

  function confirmSave(editor: HTMLElement, original: string, note: string, ticket: string, kind: string | undefined, at: string) {
    const save = completeButton(copy.save, copy.autoSaved, async () => {
      if (!sameDraft(editor, original, at)) return resting();
      skip.disabled = true;
      const result = await request('capture', { note, ticket });
      if (!save.isConnected || !sameDraft(editor, original, at)) return;
      if (result.state !== 'saved' && result.state !== 'duplicate') return show(statusText(result.state));
      awaitingDraft = false;
      complete(save);
      skip.remove();
      title.textContent = copy.savedTo;
    });
    const skip = button(copy.notNow, () => { resting(); editor.focus(); });
    const offer = card(copy.saveTitle, actions(pill(note, kind)), actions(save, skip));
    const title = offer.querySelector('.chat-title-text')!;
    offer.querySelector('h2')?.setAttribute('aria-live', 'polite');
    awaitingDraft = true;
    controls.replaceChildren(offer);
  }

  const newChat = () => {
    const route = destination(href);
    return route && ['/', '/new', '/new/', '/app', '/app/'].includes(route.path) ? route : undefined;
  };

  async function quietFill(editor: HTMLElement, original: string, at: string) {
    const route = newChat();
    if (filled || !route || original === attempted || original.length < 3 || original.length > 500) return;
    attempted = original;
    const result = await request('quiet-fill', { request: original, language });
    if (await providerTextAccess(route.site) !== 'allowed' || !sameDraft(editor, original, at)) {
      if (attempted === original) attempted = '';
      if (result.ticket && location.href === at && !signal.aborted) {
        void request('quiet-choice', { ticket: result.ticket, mode: 'cancel', include: [] });
      }
      return;
    }
    if (result.state === 'suggested' && result.ticket && result.pills?.length) {
      const ticket = result.ticket;
      activeOffer = { ticket, at };
      const choose = (mode: string, include: number[] = []) => request('quiet-choice', { ticket, include, mode });
      const dismiss = async () => {
        activeOffer = undefined;
        await choose('dismiss');
        if (sameDraft(editor, original, at)) { resting(); editor.focus(); }
      };
      const release = async (include: number[], automatic = false) => {
        if (!sameDraft(editor, original, at)) { resting(); return; }
        const outcome = await choose(automatic ? 'automatic' : 'add', include);
        if (await providerTextAccess(route.site) !== 'allowed' || !sameDraft(editor, original, at)) return;
        return outcome;
      };
      if (result.automatic) {
        const outcome = await release(result.pills.map(item => item.index), true);
        if (!outcome) return;
        if (outcome.state === 'released') {
          const remove = insertChoice(editor, original, outcome);
          if (remove) controls.replaceChildren(addedCard(remove, true));
          return;
        }
      }
      const offer = shareCard(providers[route.site].name, result.pills, result.privateKinds ?? [], async include => {
        const outcome = await release(include);
        if (!outcome) return;
        if (outcome.state === 'approval_required' && outcome.grant_request_id) {
          showApproval(outcome.grant_request_id, () => release(include), reply => {
            if (!sameDraft(editor, original, at)) return;
            const remove = insertChoice(editor, original, reply);
            if (!remove) return;
            controls.replaceChildren(offer.card);
            offer.done(remove);
            offer.control.focus();
          }, dismiss);
          return;
        }
        return insertChoice(editor, original, outcome);
      }, index => { void choose('remove', [index]); }, () => { void dismiss(); });
      awaitingDraft = true;
      controls.replaceChildren(offer.card);
    } else if (['locked', 'unpaired', 'offline', 'host_missing'].includes(result.state)) {
      show(statusText(result.state), button(copy.wallet, async () => { await request('wallet'); }));
    }
  }

  function showApproval(id: string, recheck: () => Promise<Reply | undefined>,
    insert: (result: Reply) => void, dismiss: () => Promise<void>) {
    const check = completeButton(copy.check, copy.allowed, async () => {
      const result = await recheck();
      if (!result || !check.isConnected || result.state === 'approval_required') return;
      if (result.state !== 'released') { show(statusText(result.state)); return; }
      complete(check);
      await waitForCompletion(check);
      if (!check.isConnected) return;
      insert(result);
    });
    controls.replaceChildren(card(copy.reviewNeeded, actions(
      button(copy.request, async () => { await request('approval', { id }); }), check, button(copy.notNow, dismiss))));
    controls.querySelector<HTMLButtonElement>('button')?.focus();
  }

  function insertChoice(editor: HTMLElement, original: string, result: Reply) {
    awaitingDraft = false;
    activeOffer = undefined;
    if (result.state !== 'released' || !result.content) {
      show(statusText(result.state));
      return;
    }
    const prefix = result.content + '\n';
    const focusedControl = shadow.activeElement;
    editing = true;
    const inserted = prependDraft(editor, original, prefix);
    editing = false;
    filled = true;
    if (!inserted) {
      show(copy.released_but_changed);
      return;
    }
    if (focusedControl instanceof HTMLElement && focusedControl.isConnected && document.activeElement === editor) {
      focusedControl.focus({ preventScroll: true });
    }
    return draftRemoval(editor, prefix);
  }

  function draftRemoval(editor: HTMLElement, prefix: string) {
    return () => {
      const current = draft(editor);
      editing = true;
      const restored = current.startsWith(prefix) && undoPrefix(editor, current.slice(prefix.length), prefix);
      editing = false;
      show(restored ? copy.draftRemoved : copy.changed, button(copy.use, manualFill));
    };
  }

  function onInput(event: Event) {
    if (editing || page.state !== 'chat' || event.target !== page.editor ||
        event instanceof InputEvent && event.isComposing) return;
    if (awaitingDraft) resting();
    if (!event.isTrusted) return;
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

  function checkOrInsert(message: Record<string, unknown>) {
    if (signal.aborted || !target || message?.target !== target.id || message.href !== target.href ||
        target.href !== location.href || !['check', 'insert'].includes(String(message.action))) return false;
    const current = surface(destination(location.href));
    if (current.state !== 'chat' || current.editor !== target.editor || !emptyDraft(target.editor)) return false;
    if (message.action === 'check') return true;
    const editor = target.editor;
    target = undefined;
    editing = true;
    const content = typeof message.content === 'string' ? message.content : '';
    const original = typeof message.original === 'string' ? message.original : '';
    const prefix = original && content.endsWith(original) ? content.slice(0, -original.length) : '';
    const ok = prefix.endsWith('\n') && content.length <= 4096 && prependDraft(editor, '', content);
    editing = false;
    filled = ok;
    if (ok) controls.replaceChildren(addedCard(draftRemoval(editor, prefix)));
    return ok;
  }

  const onMessage: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
    if (!fromExtension(sender) || sender.tab) return;
    void providerTextAccess().then(access => respond({ ok: access === 'allowed' && checkOrInsert(message) }), () => respond({ ok: false }));
    return true;
  };
  chrome.runtime.onMessage.addListener(onMessage);

  const observer = new MutationObserver(() => {
    repaint ??= setTimeout(() => { repaint = undefined; paint(); }, 200);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'aria-hidden', 'aria-checked', 'aria-label', 'aria-labelledby', 'contenteditable', 'disabled', 'readonly'] });
  const listening = { capture: true, signal };
  document.addEventListener('keydown', event => {
    if (!event.isTrusted || page.state !== 'chat' || event.target !== page.editor || event.isComposing) return;
    typed.key(event.key, draft(page.editor), Date.now(), event.ctrlKey || event.metaKey || event.altKey);
  }, listening);
  document.addEventListener('input', onInput, listening);
  document.addEventListener('compositionend', onInput, listening);
  document.addEventListener('change', () => { if (isMemorySettings(destination(location.href))) paint(); }, listening);
  window.addEventListener('hashchange', paint, { signal });
  window.addEventListener('popstate', paint, { signal });
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    clearTimeout(repaint);
    observer.disconnect();
    chrome.runtime.onMessage.removeListener(onMessage);
    host.remove();
  }, { once: true });
  paint();
}

const lifetime = new AbortController();
const stopWatching = onConsentWithdrawn(() => lifetime.abort());
lifetime.signal.addEventListener('abort', stopWatching, { once: true });
void providerTextAccess().then(access => {
  if (access === 'allowed' && !lifetime.signal.aborted && destination(location.href)) initialize(lifetime.signal);
  else lifetime.abort();
}, () => lifetime.abort());
