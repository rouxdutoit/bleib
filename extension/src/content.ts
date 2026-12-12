import { canHandOffContext } from '../../wallet/src/draft-secrets';
import { recordTipEvent, tipActionPerformed } from './ui/tips';
import { visitEvent } from './tip-catalog';
import { askButton, chatAsk, composerUse, tabPrompt } from './ui/chat-ask';
import { composerSendControl, draftCheck, isSendControl, sendSelector } from './draft-check-view';
import { inspectDraft } from './draft-secrets';
import { writeInScope } from './composer-release';
import { currentRecipient, matchesChat, observeAccount, type AccountWatch, type ChatScope } from './chat-scope';
import { chatShadow } from './ui/shadow';
import { clippedHeading, composerAnchor, composerFrame, guideOutline } from './ui/position';
import { chatTells } from './ui/chat-tells';
import { automaticContext } from './automatic-context';
import { chatSurface, type ChatSurface } from './chat-surface';
import { compactPills } from './ui/compact-pills';
import { watchChatFeedback, type ChatFeedback } from './chat-feedback';
import { appendCardPill, cardPills, exactPill, noticeClose, pillRemove } from './ui/bleib-card';
import { everydayAskReady, guardHost, watchEverydayAsk } from './ui/click-guard';
import { compactLabel, shortLabel } from './short-label';
import { categoryName, moreDetails, pill, shareCard, type AskExclusion } from './cards';
import { privateAskFrame, privateAskNonce } from './private-ask-frame';
import { privateSettle, type ButtonBox } from './private-ask-view';
import { announcer, cardSentence } from './ui/announcer';
import { composerDescription, focusKeysLabel, makeToolbar, moveInToolbar, toolbarControls } from './ask-toolbar';
import { menuButton, type MenuEntry } from './ui/menu';
import { composerSearch } from './ui/composer-search';
import { mark } from './ui/icons';
import { symbolPill } from './ui/forms';
import type { TabStatus } from './tab-status';
import { chatPanel as card, notification, status } from './ui/layout';
import { copy, language, languageKey, loadLanguage, statusPlace, statusText, useLanguage } from './copy';
import { TypedDraft } from './typed-draft';
import { composerKey, matchesKeyedBeforeInput, matchesKeyedInput, type ComposerKey } from './keyed-input';
import { inputPayload } from './draft-provenance';
import { candidateFact, looksLikeCode, taskFacts } from './detect';
import { actions, button, element, setLines } from './ui/elements';
import { confirmedPrefix, draft, draftAfterPrefix, draftSelection, emptyDraft, prependDraftSettled, replaceDraftRangeSettled, selectedDeletion, undoPrefixSettled, type DeleteGesture } from './insert';
import { fromExtension, reply, send, type Reply } from './messages';
import { challengePage } from './page-challenge';
import { activeSwitch, isMemorySettings, memoryState, settledMemoryState, switchMemoryOff } from './memory-guide';
import { onConsentWithdrawn } from './provider-consent';
import { importTourContent, insertTourDraft } from './import-tour-content';
import { destination, providers, surface, type Site } from './providers';
import { ruleCandidate } from '../../wallet/src/rule-learning';
import { aboutFacts, aboutLine } from '../../wallet/src/about-line';
import { workingRuleAsk, type RuleOffer } from './working-rule-ask';
import { activityReporter } from './vault-activity';
import { cycleChoices, detailKey, nextCycleStep, shortcutAction, tabAdds, watchTabAdds } from './ask-keys';
import { watchTabStatus } from './tab-status';
import { claimTab, openShadow, orphanHosts } from './content-instance';
import { afterPaint } from './after-paint';
import { typingPauses } from './typing-pause';

type Target = { id: string; href: string; editor: HTMLElement };
// How long bleib's private frame has to pair with the worker before it loads once more, and then gives way.
const privatePairing = 1200;
type InsertedPart = { text: string; receipt?: string; index: number; automaticIndex?: number };
// A receipt for text bleib put in this draft: its memories' sentences in receipt order, or the whole line.
type InsertedReceipt = { id: string; facts?: string[]; line: string; removed?: Set<number> };
type Insertion = { editor: HTMLElement; prefix: string; tickets: string[]; parts?: InsertedPart[]; receipts: InsertedReceipt[] };
type SentReceipt = { id: string; kept?: number[] };
// A message seen to go: its draft as it was at Send or Return, where it was written, the fact it states and the
// receipts whose text it still held.
type SentDraft = { editor: HTMLElement; text: string; at: string; recipient?: string; fact?: string; facts?: string[]; receipts?: SentReceipt[] };

function initialize(signal: AbortSignal, muted: boolean, documentKey: string, stableAccount: (recipient?: string) => boolean) {
  const initialRoute = destination(location.href)!;
  const mutedKey = `muted:${initialRoute.site}`;
  const label = (en: string, de: string) => language === 'de' ? de : en;
  let feedback: ChatFeedback = 'logo';
  const shows = (kind: ChatSurface) => chatSurface(muted ? 'quiet' : 'allowed', feedback, kind);
  let latestAutomatic: ReturnType<typeof automaticContext> | undefined;
  const muteChanged: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'local' && changes[mutedKey]) {
      muted = changes[mutedKey].newValue === true;
      if (muted) {
        discardKeyedInput();
        cancelKeyedEdit();
        clearTimeout(timer);
        clearTimeout(ruleTimer);
        privacy.reset();
        tells.clear();
        tour.suspend();
        resting();
      } else tour.refresh();
    }

  };
  chrome.storage.onChanged.addListener(muteChanged);
  signal.addEventListener('abort', () => chrome.storage.onChanged.removeListener(muteChanged), { once: true });
  const { host, shadow } = chatShadow(signal);
  const controls = element('aside', '', 'surface quiet');
  controls.lang = language;
  controls.setAttribute('aria-label', copy.pageLabel);
  const outline = guideOutline();
  const badge = () => { void send({ action: 'chat-tell-badge' }); };
  // Rule 7 and P1-1: one polite status, mounted before anything shows, speaks each ask and tell once; the composer's
  // description names the key path to them (ask-toolbar.ts).
  const live = announcer();
  live.node.lang = language;
  const keysLabel = focusKeysLabel(language);
  const composerKeys = composerDescription(host);
  composerKeys.node.lang = language;
  const tells = chatTells(label('bleib notifications', 'bleib-Mitteilungen'), signal, badge, card => {
    positionBanner();
    if (card === latestAutomatic?.root) {
      if (tells.region.hasAttribute('data-no-room')) latestAutomatic.collapse();
      live.say(`${copy.addedDetails}. ${copy.keysNotice(keysLabel)}`);
    } else live.say([cardSentence(card), card.querySelector('.pill-remove') ? copy.keysUndo(keysLabel) : ''].filter(Boolean).join(' '));
  });
  tells.region.lang = language;
  const anchor = composerAnchor(controls, tells.region);
  // When the whole ask cannot fit beside the composer, keep the existing Open bleib key in the space
  // a small control needs. The hidden preview is never added by a key press; a Private ask opens its same owned window.
  const noRoom = element('div', '', 'surface quiet composer-no-room');
  noRoom.lang = language;
  noRoom.hidden = true;
  const noRoomUse = composerUse(copy.wallet, 'Alt+Shift+U', openNoRoom);
  noRoom.append(noRoomUse);
  const noRoomAnchor = composerAnchor(noRoom);
  shadow.append(anchor.proxy, noRoomAnchor.proxy, controls, noRoom, outline, tells.region, live.node);
  document.documentElement.append(host);
  host.showPopover?.();
  guardHost(host);
  if (!isMemorySettings(initialRoute)) void recordTipEvent('chat-visit').then(() => recordTipEvent(visitEvent(initialRoute.site)));
  let typed = new TypedDraft();
  let pendingInput: InputEvent | undefined;
  let claudeKey: ComposerKey | undefined;
  let pendingKey: { key: ComposerKey; before: InputEvent } | undefined;
  let href = '';
  let page: ReturnType<typeof surface> = { state: 'paused' };
  let target: Target | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let ruleTimer: ReturnType<typeof setTimeout>;
  let repaint: ReturnType<typeof setTimeout> | undefined;
  let editing = false;
  let removalQueue = Promise.resolve();
  const writeAcknowledgments = new Map<string, Promise<Reply>>();
  let filled = false;
  let automaticRemovedFromDraft = false;
  // Whether this chat session (this page, until it reloads) already showed a capped teaching tip.
  let attempted = '';
  let restoreEligible = true;
  let observedMemory: ReturnType<typeof memoryState> | undefined;
  let lastCapture = '';
  // A typed fact waits here until its message is sent, and goes the moment the draft changes.
  let heldFact: { editor: HTMLElement; text: string; note: string } | undefined;
  let lastSend: { at: string; time: number; editor?: HTMLElement; recipient?: string } = { at: '', time: 0 };
  let awaitingDraft = false;
  let shortcutAdd: ((picked?: boolean) => Promise<void>) | undefined;
  let shortcutDraft: { editor: HTMLElement; text: string; at: string } | undefined;
  // L4: the last keyboard add, which Alt+Shift+U cycles while its draft is untouched, and the choice being re-added.
  type KeyCycle = { editor: HTMLElement; original: string; at: string; choices: string[][]; step: number };
  let keyCycle: KeyCycle & { added: Insertion } | undefined;
  let cycleChoice: KeyCycle | undefined;
  let tabEnabled = true;
  const afterInput = afterPaint();
  const pauses = typingPauses();
  let insertion: Insertion | undefined;
  type DeletionTrace = { added: Insertion; prefix: string; spans: { part: InsertedPart; start: number; end: number }[] };
  let deletionTrace: DeletionTrace | undefined;
  let deletion: { trace: DeletionTrace; text: string; at: string; selection: { start: number; end: number }; gesture: DeleteGesture } | undefined;
  let activeOffer: { ticket: string; at: string; restored?: boolean } | undefined;
  // From the click on Add until its text is in the draft: what the draft was, so typing on at its end neither loses
  // the Add nor counts as a new draft. bleib's text goes at the start, so later keys never meet it.
  let adding: { editor: HTMLElement; base: string } | undefined;
  const typedOn = (editor: HTMLElement, base: string) => adding?.editor === editor && adding.base === base && draft(editor).startsWith(base);
  let dismissOffer: (() => Promise<void>) | undefined;
  // The ask for this chat, in bleib's frame or its window, answering the worker's questions about the draft.
  type PrivateSession = {
    id: string;
    open: () => Promise<void>;
    close: () => void;
    paired: (nonce: unknown) => void;
    fit: (height: number) => void;
    check: (button: ButtonBox | undefined, windowed: boolean) => Record<string, unknown>;
    released: (outcome: Reply, include: number[]) => Promise<boolean>;
    remove: (index: number, done: boolean) => Promise<boolean>;
    dismiss: () => void;
    leave: (back: boolean) => void;
  };
  let privateSession: PrivateSession | undefined;
  // The private share waiting on an approval in the bleib window, if any.
  let approvalWait: { id: string; run: () => Promise<void>; dismiss: () => Promise<void> } | undefined;
  let resumeAfterUnlock: (() => Promise<void>) | undefined;
  // A locked rule save runs again in its own card once bleib is open.
  let retryRule: (() => Promise<void>) | undefined;
  const dismissed = new Map<string, Set<string>>();
  const scopeOf = (at: string) => {
    const { origin, pathname } = new URL(at);
    return origin + pathname + (currentRecipient() ?? '');
  };

  const request = (action: string, values: Record<string, unknown> = {}) =>
    signal.aborted ? Promise.resolve(reply('consent_required')) : send({ action, href: location.href, document: documentKey, recipient: currentRecipient(), ...values });
  async function registerPrivateFrame(id: string, nonce = privateAskNonce()) {
    return (await request('private-ask-frame', { id, nonce })).state === 'ready' ? nonce : undefined;
  }
  async function openNoRoom() {
    if (privateSession) await privateSession.open();
    else await request('wallet');
  }
  // L3: the tab's status (active, paused here, needs access, page changed, locked) for the status mark at the composer.
  let tabStatus: TabStatus | undefined;
  const tabState = watchTabStatus(signal, request, status => {
    controls.dataset.status = status;
    tabStatus = status;
    if (status === 'active') paint();
    else if (activeOffer?.restored) resting();
  });

  // The keyboard command opens a menu at the composer. Searching all of bleib stays the last item.
  type Pick = { id: string; kind: string; category: string; detail?: string; private: boolean };
  const pickEntries: MenuEntry[] = [];
  const picksMenu = menuButton('', pickEntries, copy.use, 'plain');
  picksMenu.trigger.classList.remove('plain');
  picksMenu.trigger.classList.add('composer-use');
  picksMenu.trigger.setAttribute('aria-keyshortcuts', 'Alt+Shift+U');
  picksMenu.trigger.title = copy.use;
  picksMenu.trigger.replaceChildren(mark());
  picksMenu.trigger.addEventListener('pointerdown', event => event.preventDefault());
  picksMenu.root.classList.add('composer-status-anchor');
  const pickRow = (pick: Pick) => pick.private ? { id: pick.id, label: copy.privatePick(categoryName(pick.category).name) }
    : { id: pick.id, label: shortLabel(pick.detail!, pick.kind, language).text, preview: pick.detail };
  function loadPicks(result: Reply) {
    const picks = result.state === 'picks' ? (result as Reply & { picks?: Pick[] }).picks ?? [] : [];
    pickEntries.splice(0, pickEntries.length, ...(!picks.length ? [] : [
      { heading: copy.fromBleib },
      ...picks.map(pick => ({ ...pickRow(pick), name: true, run: () => usePick(pick.id) })),
      'separator' as const,
      { label: copy.searchBleib, run: () => searchSheet.open(picksMenu.trigger) },
    ]));
  }
  // Search Your bleib searches in place, in a sheet at the key: a result is offered exactly as a pick is.
  const searchSheet = composerSearch(copy.search, {
    async find(query) {
      const result = await request('composer-search', { query });
      if (result.state === 'picks') {
        const { picks = [], privateHidden } = result as Reply & { picks?: Pick[]; privateHidden?: boolean };
        return { rows: picks.map(pickRow), ...(privateHidden && { note: copy.search.privateHidden }) };
      }
      if (['locked', 'storage_lost', 'storage_full'].includes(result.state)) walletUnavailable(result.state, async () => searchSheet.open(picksMenu.trigger));
      else showStatus(result.state);
    },
    choose: id => { void usePick(id); },
    closed: () => clearClosedPicker(),
  });
  picksMenu.root.append(searchSheet.panel);
  // Alt+Shift+U at an empty composer opens the same menu at the key; with nothing to list, the search window.
  async function openPicks(siteQuiet = false) {
    if (page.state !== 'chat') return;
    if (siteQuiet || switchedOff() || pausedHere()) {
      const site = destination(href)?.site;
      if (!site) return;
      const disconnected = switchedOff();
      const label = disconnected ? copy.offFor(providers[site].name) : copy.pausedHere;
      statusMark.trigger.dataset.status = disconnected ? 'disconnected' : 'paused-on-site';
      statusMark.trigger.setAttribute('aria-label', label);
      statusMark.trigger.title = label;
      const resume = async () => {
        if (siteQuiet || muted) await request('open-place', { place: 'ais' });
        else await request('ask-exclude', { change: { type: 'restore-site', host: new URL(providers[site].origin).host } });
      };
      statusEntries.splice(0, statusEntries.length, { heading: label },
        disconnected ? { label: copy.turnOn, run: turnOn } : { label: copy.resumeHere, run: resume }, 'separator',
        { label: copy.wallet, run: async () => { await request('wallet'); } });
      controls.replaceChildren(statusMark.root);
      positionBanner();
      statusMark.open(false);
      return;
    }
    const { editor } = page;
    const at = href;
    const result = await request('composer-picks');
    if (!sameEditor(editor, at) || !emptyDraft(editor)) return;
    loadPicks(result);
    if (!pickEntries.length) { await manualFill(); return; }
    if (!picksMenu.root.isConnected) { controls.replaceChildren(picksMenu.root); positionBanner(); }
    picksMenu.open(false);
    void tipActionPerformed('manual-fill');
  }
  let picking = false;
  async function usePick(id: string) {
    const site = destination(href)?.site;
    if (picking) return;
    if (!site || page.state !== 'chat' || !emptyDraft(page.editor)) { show(copy.changed); return; }
    picking = true;
    try { await offerPick(site, page.editor, id); } finally { picking = false; }
  }
  async function offerPick(site: Site, editor: HTMLElement, id: string) {
    const at = href;
    const recipient = currentRecipient();
    const result = await request('composer-pick', { entry: id, language });
    if (at !== href || signal.aborted || !emptyDraft(editor)) return;
    if (result.state === 'suggested' && result.ticket && result.pills?.length) {
      await offerChoice(site, editor, '', at, recipient, result);
      // A manual first share or a Private detail keeps its approval step.
      if (!result.first && !result.pills.some(item => item.privateDetail) && emptyDraft(editor)) await shortcutAdd?.(true);
    } else if (['locked', 'storage_lost', 'storage_full'].includes(result.state)) walletUnavailable(result.state, () => usePick(id));
    else showStatus(result.state);
  }
  // The same command on a paused or disconnected site offers to resume or reconnect it.
  const statusEntries: MenuEntry[] = [];
  const statusMark = menuButton('', statusEntries, copy.pausedHere, 'plain');
  statusMark.trigger.classList.remove('plain');
  statusMark.trigger.classList.add('composer-use', 'composer-status');
  statusMark.trigger.replaceChildren(mark());
  statusMark.trigger.dataset.status = 'disconnected';
  statusMark.trigger.addEventListener('pointerdown', event => event.preventDefault());
  statusMark.root.classList.add('composer-status-anchor');
  const pausedHere = () => tabStatus === 'paused-on-site' || muted;
  // An AI disconnected in Settings says so at the composer and turns back on from there.
  const switchedOff = () => tabStatus === 'disconnected';
  let offTold = false;
  // Turn On asks bleib's own window, where one click reconnects; the chat follows when it does.
  async function turnOn() {
    const result = await request('reconnect-site');
    if (result.state === 'opened') return;
    if (result.state !== 'ready') return showStatus(result.state);
    await turnedOn();
  }
  async function turnedOn() {
    const site = destination(href)?.site;
    if (!site) return;
    await tabState.refresh();
    if (switchedOff()) return;
    attempted = '';
    if (page.state === 'chat' && !emptyDraft(page.editor)) resting();
    tells.show(notification(copy.onFor(providers[site].name)));
    if (page.state !== 'chat') return;
    const original = typed.read(draft(page.editor));
    if (original) void quietFill(page.editor, original, href);
  }
  async function offerTurnOn() {
    await tabState.refresh();
    const site = destination(href)?.site;
    if (!switchedOff() || offTold || page.state !== 'chat' || !site) return;
    offTold = true;
    show(copy.offFor(providers[site].name), button(copy.turnOn, turnOn, true));
    positionBanner();
  }
  let codeSeen = false;
  function clearClosedPicker() {
    const shown = [statusMark.root, picksMenu.root].find(item => item.isConnected);
    if (shown && (page.state !== 'chat' || shown === picksMenu.root && !emptyDraft(page.editor) ||
        !shown.contains(shadow.activeElement) && !pickerOpen(shown))) {
      shown.remove();
      positionBanner();
    }
  }

  function pickerOpen(picker: HTMLElement) {
    return Boolean(picker.querySelector(':popover-open, .anchored-popover:not([popover],[hidden])'));
  }

  const tour = importTourContent(controls, outline, signal, (editor, text) => {
    afterInput.settle();
    editing = true;
    try { return insertTourDraft(editor, text); } finally { editing = false; }
  }, (editor, text) => quietFill(editor, text, location.href), resting, () => shows('tab-action'));

  // A failed step that names a place shows the button that opens it.
  function showStatus(state: string) {
    const place = statusPlace(state);
    show(statusText(state), ...(place ? [button(place.label, async () => { await request(place.action, place.values); })] : []));
  }

  function show(message: string, ...buttons: HTMLElement[]) {
    const commands = buttons.length ? [actions(...buttons)] : [];
    const node = notification(message, ...commands);
    if (page.state === 'chat' && !buttons.length) tells.show(node);
    else controls.replaceChildren(node);
  }

  function showRoutineTell(node: HTMLElement, merge?: string, keep = false) {
    if (!shows('manual-added')) return;
    node.dataset.routineTell = '';
    tells.show(node, merge, keep);
  }

  const privacy = draftCheck(signal, language, (node, resolved) => {
    if (resolved) { resting(); tells.show(node); void tipActionPerformed('draft-replaced'); }
    else {
      controls.replaceChildren(node);
      positionBanner();
      askUsed(node, 'warning-used');
    }
  }, node => {
    if (node.parentElement === tells.region) tells.clear();
    else resting();
  }, request);

  // A locked bleib offers Unlock in place, in the compact ask row, and runs the same draft again once it opens,
  // so nothing is retyped.
  function walletUnavailable(state: string, resume: () => Promise<void>) {
    if (state !== 'locked') {
      show(statusText(state), button(copy.wallet, async () => { await request('wallet'); }));
      return;
    }
    resumeAfterUnlock = resume;
    const editor = page.state === 'chat' ? page.editor : undefined;
    const dismiss = async () => {
      resumeAfterUnlock = undefined;
      resting();
      editor?.focus({ preventScroll: true });
    };
    const ask = chatAsk(copy.lockedChat, copy.notNow, dismiss, true);
    ask.row.classList.add('chat-locked');
    ask.addAction(askButton(copy.unlock, async () => {
      const result = await request('unlock-from-chat');
      if (result.state === 'ready') await resumeNow();
    }, true));
    controls.replaceChildren(ask.row);
    dismissOffer = dismiss;
    positionBanner();
  }

  async function resumeNow() {
    const resume = resumeAfterUnlock;
    resumeAfterUnlock = undefined;
    if (!resume || signal.aborted) return;
    resting();
    await resume();
  }

  // Using an ask in any way (a pill's ×, Add, Escape) retires that ask's own tip only, as TipKit's
  // invalidate(reason: .actionPerformed); the other moments still teach when they first come. The
  // listeners go on once per card, however often the tip engine asks for a presentation. A click, not the press
  // before it, retires the tip, so the card never changes under the pointer and the first Add always lands.
  function askUsed(ask: HTMLElement, ...events: string[]) {
    const done = new AbortController();
    const used = () => {
      done.abort();
      for (const event of events) void tipActionPerformed(event);
    };
    for (const type of ['click', 'keydown']) ask.addEventListener(type, used, { capture: true, signal: done.signal });
  }

  // Once the message is sent, the Added tell and its undo no longer apply.
  function retireSentTell() {
    automaticRemovedFromDraft = false;
    if (!insertion) return;
    insertion = undefined;
    writeAcknowledgments.clear();
    retireAutomaticTell();
    if (tells.region.querySelector('.pill-remove')) tells.clear();
  }

  function retireAutomaticTell() {
    if (!latestAutomatic) return;
    const { root } = latestAutomatic;
    latestAutomatic = undefined;
    if (tells.discard(card => card === root) && !tells.region.firstElementChild) live.say('');
  }

  // Passwords offers to save after you submit, never while you type (§16): bleib acts on a message only once it is seen
  // to go, when the composer empties after Send or Return.
  function watchSend() {
    if (muted || page.state !== 'chat' || tour.blocking()) return;
    afterInput.settle();
    const editor = page.editor;
    const text = draft(editor);
    if (!text.trim()) return;
    const typedText = heldFact?.editor === editor && heldFact.text === text ? undefined : typed.read(text);
    // Facts told on the way to a task are offered one by one.
    const facts = typedText ? taskFacts(typedText, language) : [];
    const fact = heldFact?.editor === editor && heldFact.text === text ? heldFact.note : facts.length ? undefined : typedText && candidateFact(typedText);
    const sent: SentDraft = { editor, text, at: href, recipient: currentRecipient(), fact, facts, receipts: sentReceipts(editor, text) };
    lastSend = { at: href, time: Date.now(), editor, recipient: sent.recipient };
    void composerEmptied(editor).then(gone => { if (gone && !signal.aborted) afterSend(sent); });
  }

  // Send updates the receipt only for the details still in the message. Every original detail stays in memory
  // history because the page could already read it when it was added.
  function sentReceipts(editor: HTMLElement, text: string): SentReceipt[] {
    if (insertion?.editor !== editor) return [];
    return insertion.receipts.flatMap(receipt => {
      const kept = keptFacts(receipt, text);
      return !kept.length ? [] : kept.length === (receipt.facts?.length ?? 1) ? [{ id: receipt.id }] : [{ id: receipt.id, kept }];
    });
  }

  // Which of a receipt's sentences the draft still holds; a receipt without sentences counts as one line.
  function keptFacts({ facts, line, removed }: InsertedReceipt, text: string) {
    const kept = (fact: string) => {
      if (text.includes(fact)) return true;
      const body = fact.replace(/[\p{P}\s]+$/u, '');
      if (!body) return false;
      return text.split(body).slice(1).some(tail => /^\s*(?:$|[\p{P}\n])/u.test(tail));
    };
    if (!facts) return kept(line) ? [0] : [];
    return facts.flatMap((fact, index) => !removed?.has(index) && kept(fact) ? [index] : []);
  }

  function composerEmptied(editor: HTMLElement) {
    return new Promise<boolean>(resolve => {
      let finished = false;
      const finish = (gone: boolean) => {
        if (finished) return;
        finished = true;
        observer.disconnect();
        editor.removeEventListener('input', check, true);
        editor.removeEventListener('beforeinput', cancelEdit, true);
        editor.removeEventListener('cut', cancelEdit, true);
        signal.removeEventListener('abort', cancel);
        clearInterval(poll);
        clearTimeout(timeout);
        resolve(gone);
      };
      const cancel = () => finish(false);
      const cancelEdit = (event: Event) => {
        if (event.isTrusted && (event.type === 'cut' || event instanceof InputEvent && event.inputType.startsWith('delete'))) finish(false);
      };
      const check = () => {
        if (signal.aborted) finish(false);
        // Keep the existing replaced-composer fallback after a trusted Send.
        else if (!editor.isConnected || emptyDraft(editor)) finish(true);
      };
      // Observe the brief empty state before a person's next event can fill it again. The local input listener also
      // handles a textarea's value, which does not create a DOM mutation; polling remains a bounded provider fallback.
      const observer = new MutationObserver(check);
      observer.observe(editor, { childList: true, subtree: true, characterData: true });
      editor.addEventListener('input', check, true);
      editor.addEventListener('beforeinput', cancelEdit, true);
      editor.addEventListener('cut', cancelEdit, true);
      signal.addEventListener('abort', cancel, { once: true });
      const poll = setInterval(check, 50);
      const timeout = setTimeout(() => finish(false), 2000);
      check();
    });
  }

  function afterSend(sent: SentDraft) {
    heldFact = undefined;
    restoreEligible = false;
    if (tabStatus === 'active') void requestFrom(sent, 'restored-draft-clear');
    startOver();
    retireSentTell();
    if (sent.receipts?.length) void requestFrom(sent, 'composer-sent', { receipts: sent.receipts });
    if (sent.fact) void saveFact(sent, sent.fact);
    else if (sent.facts?.length) void (async () => { for (const note of sent.facts!) await saveFact(sent, note); })();
  }

  // Requests about a sent message carry the address it was sent from, which a new chat may since have left.
  const requestFrom = (sent: SentDraft, action: string, values: Record<string, unknown> = {}) => signal.aborted
    ? Promise.resolve(reply('consent_required'))
    : send({ action, href: sent.at, document: documentKey, recipient: sent.recipient, sent: true, ...values });

  // Lets go of the add ask's ticket, which belongs to the old draft, but leaves the row on screen until the
  // new draft has been checked.
  function holdAsk() {
    const offer = activeOffer;
    activeOffer = undefined;
    if (offer?.at === location.href) void request('quiet-choice', { ticket: offer.ticket, mode: 'cancel', include: [] });
    awaitingDraft = false;
    shortcutAdd = undefined;
    dismissOffer = undefined;
    const held = controls.querySelector<HTMLElement>(':scope > .chat-add');
    if (held) { held.setAttribute('data-refreshing', ''); held.inert = true; }
  }

  function resting() {
    controls.lang = language;
    if (FIREFOX && privateSession) {
      privateSession.close();
      privateSession = undefined;
    }
    const offer = activeOffer;
    activeOffer = undefined;
    if (offer?.at === location.href) void request('quiet-choice', { ticket: offer.ticket, mode: 'cancel', include: [] });
    awaitingDraft = false;
    shortcutAdd = undefined;
    dismissOffer = undefined;
    const route = destination(href);
    if (route && isMemorySettings(route)) {
      observedMemory = document.hidden ? undefined : memoryState(route.site);
      if (!autoOffAsked) {
        autoOffAsked = true;
        void autoSwitchOff(route.site);
      }
      // During an import the tour paints its own card here and carries on once Memory is off; the plain guide would
      // cover that card and stop the tour (seen with the AI tab in view).
      if (tour.blocking()) return;
      if (observedMemory === 'off') tour.point();
      // A Switch It Off prompt stays until the person chooses Done or Memory is off: the page repaints for reasons
      // of its own (a slower machine repaints after the prompt is up), and the prompt is all that tells them.
      if (switchPrompt && observedMemory !== 'off') { controls.replaceChildren(switchPrompt); positionControls(); return; }
      switchPrompt = undefined;
      controls.replaceChildren();
      if (observedMemory === 'off') void send({ action: 'tour-memory-off' });
    } else { switchPrompt = undefined; controls.replaceChildren(); }
  }

  // Switch It Off from bleib opened this page, in front: bleib switches the memory off here in view and confirms it, or
  // outlines the switch for the person's own tap.
  let autoOffAsked = false;
  let switchPrompt: HTMLElement | undefined;
  async function autoSwitchOff(site: Site) {
    if ((await request('memory-auto-off')).state !== 'ready') return;
    await settledMemoryState(site);
    await switchOffHere(site);
  }
  // The same switch-off the import uses, from the guide's Switch Off or from Switch It Off in bleib: bleib flips the
  // switches itself and answers Claude's question with Pause memory. The guide then says the AI's memory is off, with Done, or
  // a tell says why bleib couldn't.
  async function switchOffHere(site: Site) {
    const outcome = await switchMemoryOff(site, document, control => tour.point(control));
    observedMemory = memoryState(site);
    resting();
    if (outcome === 'off') { void send({ action: 'tour-memory-off' }); return; }
    const left = activeSwitch(site);
    // Switch Off is something the person asked for, so where bleib is paused it still says what happened (J39 second review).
    if (!shows('tab-action') && !shows('requested')) return;
    tour.point(left);
    const name = providers[site].name;
    const title = label(`Memory in ${name}`, `Gedächtnis in ${name}`);
    // The person asked for this in bleib and nothing else tells them it didn't happen: a switch bleib can't find is
    // theirs to turn off here (decision 17's two-line prompt), with Done to put the prompt away.
    if (!left && outcome !== 'unsafe') {
      switchPrompt = tabPrompt(title, label('bleib couldn’t switch it off. Turn it off here.', 'bleib konnte es nicht ausschalten. Schalte es hier aus.'),
        { label: label('Done', 'Fertig'), run: () => { switchPrompt = undefined; controls.replaceChildren(); } });
      controls.replaceChildren(switchPrompt);
      positionControls();
      return;
    }
    const line = outcome === 'unsafe' ? label('Confirm the switch here.', 'Bestätige die Änderung hier.')
      : label('Switch it off here.', 'Schalte es hier aus.');
    switchPrompt = tabPrompt(title, line);
    controls.replaceChildren(switchPrompt);
    positionControls();
  }

  async function manualFill() {
    if (page.state !== 'chat' || !emptyDraft(page.editor)) { show(copy.changed); return false; }
    target = { id: crypto.randomUUID(), href, editor: page.editor };
    const result = await request('fill', { target: target.id });
    if (result.state !== 'opened') showStatus(result.state);
    else void tipActionPerformed('manual-fill');
    return result.state === 'opened';
  }

  function paint() {
    const route = destination(location.href);
    const next = surface(route);
    const changed = href !== location.href || next.state !== page.state ||
      next.state === 'chat' && page.state === 'chat' && next.editor !== page.editor;
    if (changed) {
      discardKeyedInput();
      // A settings route can change without replacing its document; let the new route check for its own request.
      if (href !== location.href) autoOffAsked = false;
      // Sending the first message moves a new chat to its own address; what bleib says about that message stays.
      const sentRoute = lastSend.at ? destination(lastSend.at) : undefined;
      const carried = Date.now() - lastSend.time < 10_000 && sentRoute?.site === route?.site;
      const newChatPath = sentRoute && [providers[sentRoute.site].chat, '/'].includes(sentRoute.path.replace(/\/$/u, '') || '/');
      // A late first-message URL acknowledgement can arrive during the next message. Keep only tracking that already
      // proves this entire draft, in the same editor/account; never infer ownership from a later page read.
      const keepTyped = Boolean(carried && newChatPath && href === lastSend.at && sentRoute?.path !== route?.path &&
        page.state === 'chat' && next.state === 'chat' && page.editor === next.editor && next.editor === lastSend.editor &&
        lastSend.recipient !== undefined && lastSend.recipient === currentRecipient() && typed.read(draft(next.editor)) !== undefined);
      const saveOffer = carried ? controls.querySelector<HTMLElement>(':scope > .save-offer') : null;
      clearTimeout(ruleTimer);
      // Eager route observation can beat composerEmptied's afterSend callback. Retire this sent insertion while its
      // identity is still available; Saved feedback about the first message can keep following the composer.
      if (carried) retireSentTell();
      if (!carried) { tells.clear(); live.say(''); }
      latestAutomatic = undefined;
      resumeAfterUnlock = undefined;
      heldFact = undefined;
      href = location.href;
      page = next;
      target = undefined;
      insertion = undefined;
      automaticRemovedFromDraft = false;
      writeAcknowledgments.clear();
      shortcutDraft = undefined;
      keyCycle = undefined;
      cycleChoice = undefined;
      filled = false;
      attempted = '';
      lastCapture = '';
      restoreEligible = !carried;
      if (!keepTyped) typed = new TypedDraft();
      privacy.reset(keepTyped);
      observedMemory = undefined;
      resting();
      if (saveOffer) { controls.replaceChildren(saveOffer); awaitingDraft = true; }
      if (keepTyped && next.state === 'chat') {
        const editor = next.editor;
        const recipient = lastSend.recipient;
        queueDraftCheck(editor, () => true,
          () => recipient !== undefined && recipient === currentRecipient() && typed.read(draft(editor)) !== undefined);
      }
    } else if (route && isMemorySettings(route) && !document.hidden && !tour.blocking() && memoryState(route.site) !== observedMemory) resting();
    // A chat route without its composer means the page changed, unless a dialog or settings simply cover it.
    if (route && providers[route.site].route.test(route.path) && !document.hidden) {
      if (next.state === 'chat') tabState.observe(true);
      else if (!/^#settings/iu.test(route.hash) && !document.querySelector('[role="dialog"], dialog[open]') && !challengePage()) tabState.observe(false);
    }
    if (latestAutomatic && insertion && !editing && !adding && !draft(insertion.editor).startsWith(insertion.prefix)) {
      // A provider redraw can remove staged text without a trusted deletion. Retire the mark without learning from it.
      retireAutomaticTell();
    }
    if (changed || placement() !== placedFor) positionControls();
    void tour.paint().then(() => {
      if (touring()) positionControls();
      else checkRestoredDraft();
    });
  }

  // Placing bleib's layer writes styles and costs the page a frame, so a repaint only places it again when the
  // composer or the window moved, and the guide outline only while a tour runs.
  let placedFor = '';
  function placement() {
    const frame = page.state === 'chat' ? composerFrame(page.editor, sendSelector, destination(href)?.site).getBoundingClientRect() : undefined;
    return frame ? [frame.top, frame.left, frame.width, frame.height, innerWidth, innerHeight].join() : '';
  }

  function positionControls() {
    placedFor = placement();
    positionBanner();
    if (touring()) tour.position();
  }

  const touring = () => tour.blocking() !== undefined || !outline.hidden;

  function positionBanner() {
    const frame = page.state === 'chat' ? composerFrame(page.editor, sendSelector, destination(href)?.site) : undefined;
    anchor.place(frame);
    const hiddenAsk = controls.hasAttribute('data-no-room') && controls.querySelector(':scope > .chat-card');
    const hiddenMark = latestAutomatic?.root.isConnected && tells.region.hasAttribute('data-no-room');
    noRoom.hidden = !hiddenAsk && !hiddenMark;
    noRoomAnchor.place(noRoom.hidden ? undefined : frame);
    // Resizing or growing the composer can replace a visible preview with Open bleib without changing its children.
    // Its description and announcement must follow that placement change too.
    describeControls();
  }

  function composerIsRtl(editor: HTMLElement) {
    return getComputedStyle(composerFrame(editor, sendSelector, destination(href)?.site)).direction === 'rtl';
  }

  function sameDraft(editor: HTMLElement, original: string, at: string) {
    return draft(editor) === original && sameEditor(editor, at);
  }

  function sameEditor(editor: HTMLElement, at: string) {
    if (signal.aborted || location.href !== at || href !== at) return false;
    const current = surface(destination(at));
    return current.state === 'chat' && current.editor === editor;
  }

  async function offerWorkingRule(editor: HTMLElement, original: string, at: string) {
    if (!shows('permission') || activeOffer || awaitingDraft || privacy.visible() || tour.blocking() || !sameDraft(editor, original, at)) return;
    const result = await request('working-rule-observe', { draft: original });
    if (result.state !== 'suggested' || activeOffer || awaitingDraft || privacy.visible() || !sameDraft(editor, original, at)) return;
    const unlockRule = async (retry: () => Promise<void>) => {
      retryRule = retry;
      if ((await request('unlock-from-chat')).state !== 'ready') return;
      retryRule = undefined;
      await retry();
    };
    const ask = workingRuleAsk(language, result.value as RuleOffer, fields => request('working-rule-choice', fields), () => {
      const showing = ask.card.isConnected;
      if (showing) {
        const focused = ask.card.contains(shadow.activeElement);
        resting();
        if (focused && sameEditor(editor, at)) editor.focus({ preventScroll: true });
      }
    }, unlockRule, true);
    awaitingDraft = true;
    dismissOffer = ask.dismiss;
    controls.replaceChildren(ask.card);
    positionBanner();
    askUsed(ask.card, 'rule-ask-used');
  }

  async function saveFact(sent: SentDraft, note: string) {
    if (!shows('permission') || note === lastCapture || inspectDraft(note).length) return;
    lastCapture = note;
    const result = await requestFrom(sent, 'capture', { note, draft: sent.text });
    if (result.state === 'quiet' && lastCapture === note) lastCapture = '';
    if (signal.aborted || (await send({ action: 'chat-access-status' })).state !== 'allowed') return;
    if (result.state === 'confirm_save' && result.ticket) {
      if (!result.everyday && !result.replaces) await confirmPrivateSave(sent, note, result.ticket, result.kind);
      else confirmSave(sent, note, result.ticket, result.kind, result.replaces);
    } else if (['locked', 'storage_lost', 'storage_full'].includes(result.state)) lastCapture = '';
  }

  const focusDraft = () => { if (page.state === 'chat') page.editor.focus({ preventScroll: true }); };

  async function dismissSave() {
    resting();
    focusDraft();
  }

  async function confirmPrivateSave(sent: SentDraft, note: string, ticket: string, kind?: string) {
    if (page.state !== 'chat' || currentRecipient() !== sent.recipient) return;
    const { editor } = page;
    const at = href;
    const site = destination(at)?.site;
    if (!site || !sameEditor(editor, at)) return;
    const nonce = FIREFOX ? undefined : privateAskNonce();
    const opened = await request('private-save-open', { ticket, note, kind, sentHref: sent.at, rtl: composerIsRtl(editor), nonce });
    if (opened.state !== 'ready') return;
    const { id, url } = opened.value as { id: string; url?: string };
    const close = () => { void request('private-ask-close', { id }); };
    if (!sameEditor(editor, at)) { void close(); return; }
    let paired = false;
    let fallback: HTMLElement | undefined;
    const ask = nonce ? privateAskFrame([{ index: 0, privateDetail: true }], providers[site].name, url, nonce,
      () => ({ text: '', kind: 'private' }), () => {
        if (fallback?.isConnected) return;
        if (privateSession === session) privateSession = undefined;
        void close();
      }, true) : undefined;
    const dismiss = async () => {
      if (privateSession === session) privateSession = undefined;
      ask?.stop();
      close();
      await dismissSave();
    };
    const session: PrivateSession = {
      id, close,
      async open() { await request('private-ask-window', { id }); },
      paired(source) { if (source === nonce) paired = true; },
      fit(height) { ask?.fit(height); positionBanner(); },
      check(button, windowed) {
        const shown = ask ? ask.card.isConnected || Boolean(windowed && fallback?.isConnected) : windowed;
        const ok = sameEditor(editor, at) && currentRecipient() === sent.recipient && shown;
        return { ok, draft: '', ...(ok && !windowed && ask?.check(button)) };
      },
      async released() {
        const saved = await requestFrom(sent, 'capture', { note, draft: sent.text, ticket });
        if (saved.state !== 'saved' && saved.state !== 'duplicate') return false;
        if (privateSession === session) await dismiss();
        return true;
      },
      async remove() { await dismiss(); return true; },
      dismiss() { void dismiss(); },
      leave() { focusDraft(); },
    };
    privateSession = session;
    awaitingDraft = true;
    dismissOffer = dismiss;
    if (!ask) {
      controls.replaceChildren();
      positionBanner();
      await session.open();
      return;
    }
    ask.card.classList.remove('chat-add');
    ask.card.classList.add('save-offer');
    ask.raise(host);
    controls.replaceChildren(ask.card);
    askUsed(ask.card, 'save-ask-used');
    positionBanner();
    setTimeout(() => {
      if (paired || privateSession !== session || !ask.card.isConnected) return;
      const row = chatAsk(copy.saveTitle, undefined, dismiss, true, undefined, copy.privateAsk.needsOk);
      row.addAction(askButton(copy.showWindow, session.open, true));
      row.addAction(askButton(copy.notNow, dismiss));
      fallback = row.row;
      ask.card.replaceWith(fallback);
      positionBanner();
    }, privatePairing * 2);
  }

  // Save to bleib? for a private fact asks once its message is sent, as Passwords asks after you submit.
  // A new home offers to update the old one in the same card: "Update “I live in Berlin.” → Hamburg".
  function confirmSave(sent: SentDraft, note: string, ticket: string, kind: string | undefined, replaces?: string) {
    const label = compactLabel(note, kind, language);
    const save = askButton(replaces ? copy.update : copy.save, async () => {
      skip.disabled = true;
      const result = await requestFrom(sent, 'capture', { note, ticket, draft: sent.text });
      if (!save.isConnected) return;
      skip.disabled = false;
      if (result.state !== 'saved' && result.state !== 'duplicate') {
        setLines(error, statusText(result.state));
        return;
      }
      awaitingDraft = false;
      resting();
      focusDraft();
    }, true);
    // An Update names the memory it replaces in its approval line ("Replaces Berlin"); the preview keeps both sentences.
    const approval = replaces ? copy.replaces(compactLabel(replaces, kind, language).text) : copy.privateAsk.needsOk;
    const ask = chatAsk(replaces ? copy.update : copy.saveTitle, undefined, dismissSave, true, undefined, approval);
    const skip = noticeClose(copy.notNow, dismissSave);
    const error = status('');
    const preview = replaces ? copy.updateTitle(replaces, note) : note;
    ask.info.append(cardPills(exactPill(pill('', kind, label), preview)), error);
    ask.addAction(skip);
    ask.addAction(save);
    const offer = ask.row;
    offer.classList.add('save-offer');
    dismissOffer = dismissSave;
    awaitingDraft = true;
    controls.replaceChildren(offer);
    positionBanner();
    askUsed(offer, 'save-ask-used');
  }

  // Any chat asks, a new one or a conversation already under way: people start new tasks mid-conversation too
  // (real-site run, 0.9.11; it asked only in new chats before).
  const chatRoute = () => {
    const route = destination(href);
    return route && providers[route.site].route.test(route.path) ? route : undefined;
  };

  function checkRestoredDraft() {
    if (!restoreEligible || !tour.ready() || tour.blocking() || muted || signal.aborted || tabStatus !== 'active' || document.hidden ||
        page.state !== 'chat' || !sameEditor(page.editor, href) || filled || editing) return;
    const text = draft(page.editor);
    if (!text.trim()) return;
    restoreEligible = false;
    // Provider-restored text can get an offer. It does not establish trusted typing or permission to add anything.
    if (!candidateFact(text) || taskFacts(text, language).length) void quietFill(page.editor, text, href, false, true);
  }

  async function quietFill(editor: HTMLElement, original: string, at: string, requested = false, restored = false) {
    if (inspectDraft(original).length) return;
    const route = chatRoute();
    // bleib's line taken out by hand leaves nothing filled, however the page emptied the box.
    if (automaticRemovedFromDraft && !requested) return;
    if (filled && !(insertion?.editor === editor && original.startsWith(insertion.prefix))) startOver();
    if (filled || !route || original === attempted || original.length < 3 || original.length > 500) return;
    attempted = original;
    const recipient = currentRecipient();
    const result = await request('quiet-fill', { request: original, language, restored, manual: requested });
    if ((await send({ action: 'chat-access-status' })).state !== 'allowed' || !sameDraft(editor, original, at) || recipient !== currentRecipient() ||
        restored && (muted || tabStatus !== 'active' || tour.blocking())) {
      if (attempted === original) attempted = '';
      if (result.ticket && location.href === at && !signal.aborted) {
        void request('quiet-choice', { ticket: result.ticket, mode: 'cancel', include: [] });
      }
      return;
    }
    if (result.state === 'suggested' && result.ticket && result.pills?.length) {
      await offerChoice(route.site, editor, original, at, recipient, result, undefined, restored);
    } else if (['locked', 'storage_lost', 'storage_full'].includes(result.state)) {
      if (attempted === original) attempted = '';
      if (!restored && requested) walletUnavailable(result.state, () => quietFill(editor, draft(editor), at, requested));
    } else if (result.state === 'denied' && !restored && requested) void offerTurnOn();
    if (shortcutDraft?.editor === editor && shortcutDraft.text === original) shortcutDraft = undefined;
  }

  async function offerChoice(site: NonNullable<ReturnType<typeof chatRoute>>['site'], editor: HTMLElement,
    original: string, at: string, recipient: string | undefined, result: Reply,
    waiting?: { open: () => Promise<void>; placed: (card: HTMLElement) => void }, restored = false) {
    const ticket = result.ticket!;
    activeOffer = { ticket, at, restored };
    const choose = (mode: string, include: number[] = []) => request('quiet-choice', { ticket, include, mode, draft: expected });
    let expected = original;
    const matches = () => !signal.aborted && !muted && (!restored || tabStatus === 'active') && (sameDraft(editor, expected, at) || sameEditor(editor, at) && typedOn(editor, expected)) &&
      recipient === currentRecipient();
    const scope = scopeOf(at);
    const keyOf = (item: NonNullable<Reply['pills']>[number]) => item.privateDetail ? 'private' : item.kind;
    const rememberDismissal = (keys: string[]) => {
      if (!matches()) return;
      const known = dismissed.get(scope) ?? new Set<string>();
      for (const key of keys) known.add(key);
      if (dismissed.size >= 32 && !dismissed.has(scope)) dismissed.delete(dismissed.keys().next().value!);
      dismissed.set(scope, known);
      void request('restored-draft-dismiss', { draft: expected, kinds: keys });
    };
    const dismiss = async () => {
      rememberDismissal(pills.map(keyOf));
      activeOffer = undefined;
      await choose('dismiss');
      if (matches()) { resting(); editor.focus(); }
    };
    const release = async (include: number[], mode: string) => {
      if (!matches() || activeOffer?.ticket !== ticket) { resting(); return; }
      afterInput.settle();
      adding = { editor, base: expected };
      try {
        const outcome = await choose(mode, include);
        if (!matches() || activeOffer?.ticket !== ticket) return;
        if (outcome.state !== 'released') return outcome;
        const write = await request('claim-composer-release', {
          writeTicket: outcome.writeTicket, stableAccount: mode === 'automatic' && stableAccount(recipient),
        });
        if (!matches() || activeOffer?.ticket !== ticket) return;
        // What the person typed on meanwhile stays where they typed it; bleib's line goes in before it.
        afterInput.settle();
        expected = draft(editor);
        if (mode === 'automatic' && typed.read(expected) === undefined) return;
        return { ...outcome, ...write };
      } finally { adding = undefined; }
    };
    let pills = result.pills!.filter(item => !dismissed.get(scope)?.has(keyOf(item)));
    if (result.automaticIndices?.length && result.automaticIndices.every(index => pills.some(item => item.index === index))) {
      const auto = result.automaticIndices;
      const outcome = await release(auto, 'automatic');
      const drop = outcome?.state === 'released' && await insertChoice(editor, expected, outcome, auto, recipient, true);
      if (!drop) {
        if (activeOffer?.ticket === ticket) resting();
        if (!signal.aborted && !muted && sameDraft(editor, expected, at) && attempted === original &&
            (outcome && 'state' in outcome && outcome.state === 'ask_required' || !stableAccount(recipient))) {
          attempted = '';
          await quietFill(editor, expected, at);
        }
        return;
      }
      showAutomatic(pills.filter(item => auto.includes(item.index)), outcome?.facts, drop);
      expected = draft(editor);
      pills = pills.filter(item => !auto.includes(item.index));
    }

    function showAutomatic(items: NonNullable<Reply['pills']>, exact: string[] | undefined, drop: (index: number) => Promise<boolean>) {
      const notice = automaticContext(items, exact, site, {
        changed(expanded, fromUser) {
          positionBanner();
          if (expanded && tells.region.hasAttribute('data-no-room')) {
            notice.collapse();
            if (fromUser) void openNoRoom();
          }
        },
        leave: focusDraft,
        remove: drop,
        set: async change => (await request('ask-exclude', { change })).state === 'updated',
        open: () => request('open-place', { place: 'suggestions' }),
      });
      latestAutomatic = notice;
      if (shows('automatic-added')) {
        notice.update(feedback === 'full' ? 'full' : 'logo');
        tells.show(notice.root, undefined, true);
      }
    }

    const cycling = cycleChoice?.editor === editor && cycleChoice.original === original && cycleChoice.at === at ? cycleChoice : undefined;
    cycleChoice = undefined;
    if (cycling) pills = pills.filter(item => cycling.choices[cycling.step]?.includes(detailKey(item)));
    if (!pills.length) {
      resting();
      if (filled) controls.replaceChildren();
      return;
    }
    if (pills.some(item => item.privateDetail)) {
      await offerPrivate();
      return;
    }
    const offer = shareCard(pills, Boolean(result.first), providers[site].name, !restored && stableAccount(recipient) && !filled,
      async (include, mode) => {
      if (clippedHeading(controls) || mode === 'introduce' && !everydayAskReady(offer.card)) return;
      const outcome = await release(include, mode);
      if (!outcome) return;
      if (outcome.state === 'approval_required' && outcome.grant_request_id) {
        shortcutAdd = undefined;
        const added = async (reply: Reply, indices: number[]) => {
          if (!matches()) return;
          const remove = await insertChoice(editor, expected, reply, indices, recipient);
          if (!remove) return;
          const fromRow = controls.contains(shadow.activeElement);
          if (tour.practice()) tour.continued();
          offer.done({ remove });
          if (fromRow) offer.focusResult();
          return true;
        };
        // Not Now on the Private detail declines only that detail: the everyday ones still go in.
        const declined = async () => {
          const everyday = include.filter(index => !pills.find(item => item.index === index)?.privateDetail);
          const rest = everyday.length ? await release(everyday, mode) : undefined;
          if (rest?.state === 'released' && await added(rest, everyday)) { rememberDismissal(['private']); return; }
          await dismiss();
        };
        showApproval(outcome.grant_request_id, () => release(include, mode), async reply => { await added(reply, include); }, declined);
        return;
      }
      const remove = await insertChoice(editor, expected, outcome, include, recipient);
      if (!remove) return;
      if (mode === 'introduce') void tipActionPerformed('always-add-chosen');
      void tipActionPerformed('chat-added');
      if (tour.practice()) tour.continued();
      return { remove, extra: afterAdd(site, outcome, recipient) };
    }, index => {
      const removed = pills.find(item => item.index === index);
      if (removed) rememberDismissal([keyOf(removed)]);
      pills = pills.filter(item => item.index !== index);
      void choose('remove', [index]);
    }, () => { void dismiss(); }, (node, keyboard) => {
      awaitingDraft = false;
      shortcutAdd = undefined;
      dismissOffer = undefined;
      activeOffer = undefined;
      const focused = controls.contains(shadow.activeElement);
      controls.replaceChildren();
      const question = node.querySelector<HTMLElement>('.added-question');
      if (question && !tour.practice()) tells.show(question);
      else showRoutineTell(node, undefined, true);
      if ((keyboard || focused) && sameEditor(editor, at)) editor.focus({ preventScroll: true });
      positionControls();
    }, change => { void excludeFromAsk(change, dismiss); });
    // A keyboard add (Alt+Shift+U or Tab) can be cycled while the draft stays as bleib left it.
    const addByKey = async (picked = false) => {
      positionBanner();
      if (controls.hasAttribute('data-no-room') || !offer.card.checkVisibility({ visibilityProperty: true })) {
        await openNoRoom();
        return;
      }
      // Choosing a named memory from bleib's picker was already an explicit action on that detail.
      if (!everydayAskReady(offer.card, !picked)) return;
      const before = insertion;
      await offer.shortcut();
      const added = insertion;
      if (!added || added === before || !sameEditor(editor, at) ||
          draftAfterPrefix(editor, draft(editor), added.prefix, site) !== original) return;
      const { choices, step } = cycling ?? { choices: cycleChoices(pills.map(detailKey)), step: 0 };
      keyCycle = { editor, original, at, added, choices, step };
    };
    // The hint (shortcut and privacy note) goes on before the ask shows, so showing it costs the page one frame,
    // and only once typing pauses. A draft typed on meanwhile keeps the held ask for its own check.
    const hint = await request('share-hint');
    await pauses.settled();
    if (activeOffer?.ticket !== ticket || !matches()) {
      if (activeOffer?.ticket === ticket) activeOffer = undefined;
      void request('quiet-choice', { ticket, mode: 'cancel', include: [] });
      return;
    }
    if (hint.state === 'ready') offer.hint({ ...hint.value as Parameters<typeof offer.hint>[0], tab: tabEnabled });
    awaitingDraft = true;
    dismissOffer = dismiss;
    shortcutAdd = addByKey;
    controls.replaceChildren(offer.card);
    if (waiting) {
      const line = askButton(copy.showWindow, waiting.open);
      line.setAttribute('aria-label', copy.privateWaiting);
      line.classList.add('private-waiting');
      offer.card.querySelector('.chat-ask-actions')?.prepend(line);
      waiting.placed(offer.card);
    }
    positionBanner();
    watchEverydayAsk(offer.card, controls, privateSettle, positionBanner);
    const always = offer.card.hasAttribute('data-always-add');
    if (always) void recordTipEvent('always-add-offered');
    askUsed(offer.card, 'add-ask-used', ...always ? ['always-used'] : []);
    if (cycling || shortcutDraft?.editor === editor && shortcutDraft.text === original && shortcutDraft.at === at) {
      shortcutDraft = undefined;
      await addByKey();
    }

    // The ask's words reach bleib's frame or window from the worker. Share there is the person's consent.
    // The frame counts once the worker says it paired. A frame that doesn't (it never loaded, or the worker couldn't open
    // the ask) never leaves silence (LOOPFIX 8, P0): the everyday details are offered as always, with a way to share the
    // Private detail in bleib's own window.
    async function offerPrivate() {
      let nonce = FIREFOX ? undefined : privateAskNonce();
      const opened = await request('private-ask-open', { ticket, draft: expected, rtl: composerIsRtl(editor), nonce });
      await pauses.settled();
      const openedId = (opened.value as { id?: unknown } | undefined)?.id;
      if (activeOffer?.ticket !== ticket || !matches()) {
        if (activeOffer?.ticket === ticket) { activeOffer = undefined; void request('quiet-choice', { ticket, mode: 'cancel', include: [] }); }
        void request('private-ask-close', { id: openedId });
        return;
      }
      if (opened.state !== 'ready') {
        void request('private-ask-close', { id: openedId });
        await waitingForBleib(undefined);
        return;
      }
      const { url, id } = opened.value as { url?: string; id: string };
      const close = () => { void request('private-ask-close', { id }); };
      let undo: ((index: number) => Promise<boolean>) | undefined;
      let left = pills.length;
      let paired = false;
      // The everyday ask that stands in for a frame that never paired, while the Private detail waits in bleib's window.
      let fallback: HTMLElement | undefined;
      const ask = nonce ? privateAskFrame(pills, providers[site].name, url, nonce, item => ({ kind: item.kind ?? 'preferences', text: item.detail ?? '', slot: item.slot }), () => {
        if (fallback) return;
        if (privateSession === session) privateSession = undefined;
        void close();
      }) : undefined;
      const session: PrivateSession = {
        id, close,
        async open() {
          if ((await request('private-ask-window', { id })).state !== 'opened') await request('wallet');
        },
        paired(source) { if (source === nonce) paired = true; },
        fit(height) { ask?.fit(height); positionBanner(); },
        check(button, windowed) {
          const shown = ask ? fallback?.isConnected ?? ask.card.isConnected : windowed;
          if (!matches() || activeOffer?.ticket !== ticket || !shown) return { ok: false };
          if (fallback && !windowed) return { ok: false };
          return { ok: true, draft: expected, ...(!windowed && ask?.check(button)) };
        },
        async released(outcome, include) {
          if (!matches() || activeOffer?.ticket !== ticket) return false;
          afterInput.settle();
          adding = { editor, base: expected };
          let write: Reply | undefined;
          try {
            if (outcome.state === 'released') write = await request('claim-composer-release', { writeTicket: outcome.writeTicket, stableAccount: false });
            if (!matches()) return false;
            afterInput.settle();
            expected = draft(editor);
          } finally { adding = undefined; }
          undo = await insertChoice(editor, expected, { ...outcome, ...write }, include, recipient);
          if (!undo) return false;
          left = include.length;
          awaitingDraft = false;
          shortcutAdd = undefined;
          dismissOffer = undefined;
          activeOffer = undefined;
          tells.clear();
          if (!shows('manual-added')) {
            fallback = undefined;
            privateSession = undefined;
            ask?.stop();
            controls.replaceChildren();
            // The worker is awaiting this insertion before it can retire the sealed view.
            void close();
          } else if (!ask || fallback) {
            // Shared from bleib's window: the Added tell lists what went in, each with its undo.
            fallback = undefined;
            controls.replaceChildren();
            showRoutineTell(addedTell(include), undefined, true);
            if (privateSession === session) privateSession = undefined;
          } else {
            // The same notice says it's done and stays, as the Added tell does, until Send or the next edit.
            ask.done();
            const moved = await ask.moveTo(tells.region, async () => {
              const fresh = await registerPrivateFrame(id);
              return privateSession === session ? fresh : undefined;
            });
            if (privateSession !== session) return true;
            controls.replaceChildren();
            if (moved) showRoutineTell(ask.card, undefined, true);
            else {
              ask.stop();
              privateSession = undefined;
              showRoutineTell(addedTell(include), undefined, true);
              void close();
            }
          }
          positionControls();
          void tipActionPerformed('chat-added');
          return true;
        },
        async remove(index, done) {
          if (done) {
            if (!await undo?.(index)) return false;
            ask?.removed(index);
            if (--left <= 0) tells.clear();
            return true;
          }
          const removed = pills.find(item => item.index === index);
          if (!removed || activeOffer?.ticket !== ticket || fallback) return false;
          // Leaving out the last detail is Not Now; leaving out the last Private one leaves an everyday ask.
          if (pills.length === 1) { void dismiss(); return true; }
          rememberDismissal([keyOf(removed)]);
          pills = pills.filter(item => item.index !== index);
          ask?.removed(index);
          void choose('remove', [index]);
          if (!pills.some(item => item.privateDetail)) {
            ask?.stop();
            privateSession = undefined;
            void close();
            void offerChoice(site, editor, expected, at, recipient, { ...result, pills, automaticIndices: [] }, undefined, restored);
          } else ask?.raise(host);
          return true;
        },
        dismiss() { void dismiss(); },
        leave() { if (sameEditor(editor, at)) editor.focus({ preventScroll: true }); },
      };
      privateSession = session;
      awaitingDraft = true;
      dismissOffer = dismiss;
      if (!ask) {
        shortcutAdd = undefined;
        controls.replaceChildren();
        positionBanner();
        await session.open();
        return;
      }
      // Tab or the add shortcut at the message only brings the keyboard to Share; Return there is the person's own press.
      shortcutAdd = async () => {
        ask.focus();
        await request('private-ask-key');
      };
      ask.raise(host);
      controls.replaceChildren(ask.card);
      positionBanner();
      // Paired, or loaded once more from this script's own address, or else the everyday ask with bleib's window.
      const waiting = () => privateSession === session && activeOffer?.ticket === ticket && matches();
      for (const again of [true, false]) {
        await new Promise(resolve => { setTimeout(resolve, privatePairing); });
        if (paired || !waiting()) return;
        if (!again) break;
        nonce = privateAskNonce();
        const fresh = await registerPrivateFrame(id, nonce);
        if (!waiting()) return;
        if (!fresh) break;
        ask.raise(host);
        ask.retry(fresh);
      }
      ask.stop();
      ask.card.remove();
      fallback = await waitingForBleib(id, card => { fallback = card; });
      if (!fallback && privateSession === session) { privateSession = undefined; void close(); }
      // Once the stand-in ask goes (Add, Not Now, a new draft), so does the ask waiting in bleib's window.
      const gone = setInterval(() => {
        if (fallback?.isConnected && privateSession === session) return;
        clearInterval(gone);
        if (privateSession === session) { privateSession = undefined; void close(); }
      }, 500);

      function addedTell(include: number[]) {
        const added = cardPills();
        for (const item of pills.filter(entry => include.includes(entry.index))) {
          const detail = item.privateDetail ? { text: copy.privateDetail, symbol: 'lock' as const } : compactLabel(item.detail ?? '', item.kind, language, item.slot);
          const node = pill(item.privateDetail ? '' : item.detail ?? '', item.privateDetail ? 'private' : item.kind, detail);
          const entry = appendCardPill(added, node);
          pillRemove(node, copy.undoDetail(detail.text), async () => {
            if (!await undo?.(item.index)) return;
            entry.remove();
            if (--left <= 0) tells.clear();
          });
        }
        compactPills(added, moreDetails);
        const done = card(copy.added, added);
        done.querySelector('h2')?.classList.add('done');
        return done;
      }
    }

    // The ask without its frame: the everyday details as always (Add puts in just those), and one line that opens the
    // same ask in bleib's own window, where Share puts in all of it. With no everyday detail, the line alone.
    async function waitingForBleib(id: unknown, placed?: (card: HTMLElement) => void) {
      const openBleib = async () => {
        let askId = id;
        if (askId === undefined) {
          const again = await request('private-ask-open', { ticket, draft: expected, rtl: composerIsRtl(editor) });
          askId = again.state === 'ready' ? (again.value as { id?: unknown } | undefined)?.id : undefined;
        }
        if (askId === undefined || (await request('private-ask-window', { id: askId })).state !== 'opened') await request('wallet');
      };
      const everyday = pills.filter(item => !item.privateDetail);
      if (everyday.length) {
        await offerChoice(site, editor, expected, at, recipient, { ...result, pills: everyday, automaticIndices: [] },
          { open: openBleib, placed: card => placed?.(card) }, restored);
        return controls.querySelector<HTMLElement>(':scope > .chat-add') ?? undefined;
      }
      const fallback = chatAsk(copy.shareTitle, undefined, dismiss, true, undefined, copy.privateAsk.needsOk);
      const line = askButton(copy.showWindow, openBleib, true);
      line.setAttribute('aria-label', copy.privateWaiting);
      fallback.addAction(line);
      const lone = fallback.row;
      lone.classList.add('chat-add', 'private-waiting');
      awaitingDraft = true;
      dismissOffer = dismiss;
      controls.replaceChildren(lone);
      positionBanner();
      placed?.(lone);
      return lone;
    }
  }

  // After repeated adds of a category, a reliably identified account can offer Always Add.
  function afterAdd(site: Site, outcome: Reply, recipient: string | undefined) {
    const offer = outcome.alwaysOffer;
    if (!offer || !stableAccount(recipient)) return;
    const dismiss = () => {
      tells.discard(card => card === question.row);
      focusDraft();
    };
    const answer = (accept: boolean) => async () => {
      for (const control of question.row.querySelectorAll('button')) control.disabled = true;
      await request('always-offer', { ticket: offer.ticket, accept });
      dismiss();
    };
    const name = categoryName(offer.category).name;
    // The approval line names the AI and that bleib adds them by itself from now on; the pill names the category.
    const question = chatAsk(label('Always add these?', 'Diese immer hinzufügen?'), undefined, dismiss, true, undefined,
      copy.alwaysScope(providers[site].name));
    question.row.classList.add('added-question');
    question.row.dataset.question = 'always';
    question.info.append(cardPills(pill('', undefined, { text: name, symbol: categoryName(offer.category).symbol })));
    question.addAction(noticeClose(label('Close', 'Schließen'), dismiss));
    question.addAction(askButton(copy.notNow, answer(false)));
    question.addAction(askButton(copy.alwaysAdd, answer(true), true));
    return question.row;
  }

  // L4: "Not on This Site" and "Don't Suggest {Kind}" stick (Settings → Suggestions lists them). The ask goes, and a
  // tell says what changed; its pill's × undoes it, as every bleib tell does.
  async function excludeFromAsk(choice: AskExclusion, dismiss: () => Promise<void>) {
    const site = destination(href)?.site;
    if (!site) return;
    const result = await request('ask-exclude', { change: choice.type === 'not-on-site' ? { type: 'not-on-site', site } : choice });
    if (result.state !== 'updated') { showStatus(result.state); return; }
    await dismiss();
    const undo = (result.value as { undo?: unknown } | undefined)?.undo;
    const kind = choice.type === 'not-this-kind' ? categoryName(choice.kind) : undefined;
    const detailName = kind?.name ?? new URL(providers[site].origin).host;
    const detail = symbolPill(detailName, kind?.symbol ?? 'language');
    const kindName = kind && language === 'en' ? kind.name.toLocaleLowerCase('en') : kind?.name;
    const tell = card(kindName ? copy.notKind(kindName) : copy.notHere, cardPills(detail));
    if (undo) pillRemove(detail, copy.undoDetail(detailName), async () => {
      if ((await request('ask-exclude', { change: undo })).state !== 'updated') return;
      tells.clear();
      if (page.state === 'chat') page.editor.focus({ preventScroll: true });
      tells.show(notification(copy.undone));
    });
    showRoutineTell(tell);
  }

  // A private share waits for the person in their bleib. Approving there returns them to this tab and adds the detail by
  // itself: the worker says so, and coming back to the tab checks once more, so there is no Check Again.
  function showApproval(id: string, recheck: () => Promise<Reply | undefined>,
    insert: (result: Reply) => void | Promise<void>, dismiss: () => Promise<void>) {
    let running = false;
    const run = async () => {
      if (running || !ask.row.isConnected) return;
      running = true;
      try {
        const result = await recheck();
        if (!result || !ask.row.isConnected || result.state === 'approval_required') return;
        if (approvalWait?.id === id) approvalWait = undefined;
        if (result.state !== 'released') { showStatus(result.state); return; }
        await insert(result);
      } finally { running = false; }
    };
    // Add already said yes: the small approval window opens at once with the device's own verification, and this row
    // only waits for it, with the window one click away if it went behind.
    const ask = chatAsk(copy.approveWaiting, copy.notNow, dismiss, true);
    const review = askButton(copy.showWindow, async () => { await request('approval', { id }); }, true);
    ask.addAction(review);
    void request('approval', { id });
    approvalWait = { id, run, dismiss: async () => {
      if (approvalWait?.id === id) approvalWait = undefined;
      if (ask.row.isConnected) await dismiss();
    } };
    // The approval row never takes the keyboard from the draft; a keyboard user already in the row moves on.
    const fromRow = controls.contains(shadow.activeElement);
    controls.replaceChildren(ask.row);
    positionBanner();
    if (fromRow) review.focus({ preventScroll: true });
  }

  async function insertChoice(editor: HTMLElement, original: string, result: Reply, indices: number[], recipient: string | undefined, automatic = false) {
    if (editing) return;
    afterInput.settle();
    awaitingDraft = false;
    shortcutAdd = undefined;
    dismissOffer = undefined;
    if (result.state !== 'released' || !result.content) {
      if (!automatic) showStatus(result.state);
      return;
    }
    const at = href;
    const authorized = () => !signal.aborted && !muted && sameEditor(editor, at) &&
      writeInScope(recipient, currentRecipient(), result.writeUntil) && (!automatic || stableAccount(recipient));
    if (!authorized() || !sameDraft(editor, original, at)) {
      if (!automatic) show(copy.released_but_changed);
      return;
    }
    const site = destination(at)?.site;
    const previous = insertion?.editor === editor && original.startsWith(insertion.prefix) ? insertion : undefined;
    const userDraft = previous ? draftAfterPrefix(editor, original, previous.prefix, site)! : original;
    // Each memory goes in as its stored sentence. The second receipt covers the new details; the
    // already shared ones stay in the same line.
    const facts = result.facts?.length === indices.length ? result.facts : aboutFacts(result.content, indices.length);
    const earlier = previous?.parts?.map(part => part.text);
    const prefix = (previous ? earlier && facts ? aboutLine(language, [...earlier, ...facts])
      : previous.prefix.trimEnd() + ' ' + result.content.slice(result.content.indexOf(': ') + 2) : result.content) + '\n';
    if (!canHandOffContext(prefix)) {
      show(label('bleib kept a possible credential out of this draft.', 'bleib hat mögliche Zugangsdaten aus diesem Entwurf herausgehalten.'));
      return;
    }
    const focusedControl = shadow.activeElement;
    editing = true;
    let inserted: string | false = false;
    try {
      const ready = !previous || await undoPrefixSettled(editor, userDraft, previous.prefix, document, authorized, site);
      inserted = ready && await prependDraftSettled(editor, userDraft, prefix, document, authorized, site);
    } finally { editing = false; }
    if (inserted && focusedControl instanceof HTMLElement && focusedControl.isConnected && document.activeElement === editor) {
      focusedControl.focus({ preventScroll: true });
    }
    if (!inserted || !authorized() || confirmedPrefix(editor, userDraft, prefix, site) !== inserted) {
      if (!automatic) show(copy.released_but_changed);
      return;
    }
    filled = true;
    const acknowledged = request('composer-inserted', { writeTicket: result.writeTicket });
    if (previous) privacy.changePrefix(original, previous.prefix, inserted, inserted + userDraft);
    else privacy.shiftPrefix(original, inserted);
    const tickets = [...(previous?.tickets ?? []), ...(!automatic && result.undo ? [result.undo] : [])];
    const newParts: InsertedPart[] = facts?.map((text, index) => ({ text, index, receipt: result.receipt_id,
      ...(automatic && { automaticIndex: indices[index] }) })) ?? [];
    const selectable = (!previous || previous.parts) && newParts.length;
    // Receipts for text still in the draft stay with it until the message goes, whichever add came first.
    const kept = insertion?.editor === editor ? insertion.receipts : [];
    const receipt = result.receipt_id ? [{ id: result.receipt_id, facts, line: result.content.slice(result.content.indexOf(': ') + 2) }] : [];
    trackInsertion(editor, inserted, tickets, selectable ? [...(previous?.parts ?? []), ...newParts] : undefined, [...kept, ...receipt]);
    if (result.receipt_id) writeAcknowledgments.set(result.receipt_id, acknowledged);
    return async (index: number) => {
      const part = newParts[indices.indexOf(index)];
      return part && insertion?.editor === editor ? removeInserted(insertion, part) : false;
    };
  }

  function trackInsertion(editor: HTMLElement, prefix: string, tickets: string[], parts: InsertedPart[] | undefined, receipts: InsertedReceipt[]) {
    const added: Insertion = { editor, prefix, tickets, parts, receipts };
    insertion = added;
    badge();
    return added;
  }

  function removeInserted(added: Insertion, part?: InsertedPart) {
    const operation = removalQueue.then(() => removeInsertedNow(added, part));
    removalQueue = operation.then(() => {}, () => {});
    return operation;
  }

  async function removeInsertedNow(added: Insertion, part?: InsertedPart) {
    if (editing) return false;
    afterInput.settle();
    const { editor, prefix, tickets, parts } = added;
    if (part && !parts?.includes(part)) return false;
    const current = draft(editor);
    const site = destination(href)?.site;
    const userDraft = draftAfterPrefix(editor, current, prefix, site);
    const rest = part ? parts!.filter(item => item !== part) : [];
    const separator = prefix.match(/\n+$/u)?.[0] ?? '\n';
    const revised = rest.length ? aboutLine(language, rest.map(item => item.text)) + separator : '';
    const at = href;
    const intact = () => insertion === added && !signal.aborted && page.state === 'chat' && page.editor === editor &&
      href === at && location.href === at;
    editing = true;
    let restored = false;
    try {
      restored = intact() && userDraft !== undefined && (revised
          ? await replaceDraftRangeSettled(editor, current, 0, prefix.length - separator.length, revised.slice(0, -separator.length), document, intact)
          : await undoPrefixSettled(editor, userDraft, prefix, document, intact, site));
    } finally { editing = false; }
    if (!restored) { removalFailed(); return false; }
    privacy.changePrefix(current, prefix, revised, draft(editor));
    const removed = (part ? [part] : parts ?? []).filter(item => item.automaticIndex !== undefined);
    recordRemoved(removed, Boolean(part || userDraft?.trim()));
    if (removed.length) automaticRemovedFromDraft = true;
    if (!rest.length) {
      for (const ticket of tickets) void request('undo-add', { ticket });
      insertion = undefined;
      resting();
      // Undo removes the detail, never the way on: the tour's next step stays in the tell.
      if (tour.practice()) tour.continued(false);
      tells.discard(node => node.matches('.automatic-add-notice, [data-routine-tell]'));
    } else {
      added.parts = rest;
      added.prefix = revised;
      positionControls();
    }
    return true;
  }

  function recordRemoved(parts: readonly InsertedPart[], learn: boolean) {
    const byReceipt = new Map<string, number[]>();
    for (const { receipt, index, automaticIndex } of parts) {
      if (automaticIndex !== undefined) latestAutomatic?.remove(automaticIndex);
      if (!receipt) continue;
      byReceipt.set(receipt, [...byReceipt.get(receipt) ?? [], index]);
      const staged = insertion?.receipts.find(item => item.id === receipt);
      if (staged) (staged.removed ??= new Set()).add(index);
    }
    const at = href;
    for (const [id, indices] of byReceipt) {
      void (writeAcknowledgments.get(id) ?? Promise.resolve(reply('ready'))).then(() => {
        if (at === href && location.href === at) return request('composer-removed', { id, indices, learn });
      });
    }
  }

  function captureDraftRemoval(editor: HTMLElement, gesture: DeleteGesture) {
    const added = insertion;
    if (muted || editing || privacy.mutating() || href !== location.href || added?.editor !== editor ||
        !added.parts?.some(part => part.automaticIndex !== undefined)) return;
    const text = draft(editor);
    let trace = deletionTrace;
    if (text.startsWith(added.prefix)) {
      let offset = added.prefix.indexOf(': ') + 2;
      const spans = added.parts.flatMap(part => {
        const start = added.prefix.indexOf(part.text, offset);
        if (start < 0) return [];
        offset = start + part.text.length;
        return part.automaticIndex === undefined ? [] : [{ part, start, end: offset }];
      });
      trace = { added, prefix: added.prefix, spans };
    }
    if (!trace || trace.added !== added || !text.startsWith(trace.prefix)) return;
    const selection = draftSelection(editor, text);
    if (!selection || selection.start > (trace.spans.at(-1)?.end ?? 0)) return;
    const pending = { trace, text, at: href, selection, gesture };
    deletion = pending;
    // Provider models may handle a trusted delete key or cut entirely in their own event handler.
    setTimeout(() => { if (deletion === pending) finishDraftRemoval(); }, 0);
  }

  function finishDraftRemoval() {
    const pending = deletion;
    deletion = undefined;
    if (!pending || insertion !== pending.trace.added || !sameEditor(insertion.editor, pending.at)) return;
    const { trace, text } = pending;
    const { editor, prefix, parts } = insertion;
    const current = draft(editor);
    const range = selectedDeletion(text, current, pending.selection, pending.gesture);
    if (!range) return;
    const task = text.slice(trace.prefix.length);
    const remainder = current.slice(0, Math.max(0, trace.prefix.length -
      Math.min(range.size, Math.max(0, trace.prefix.length - range.start))));
    const shift = (offset: number) => offset - Math.min(range.size, Math.max(0, offset - range.start));
    const spans = trace.spans.map(({ part, start, end }) => ({ part, start: shift(start), end: shift(end) }));
    const remaining = spans.filter(({ start, end }) => start < end);
    const removed = spans.filter(({ start, end }) => start === end).map(({ part }) => part);
    deletionTrace = { added: insertion, prefix: remainder, spans: remaining };
    if (!removed.length) return;
    const preservesTask = range.start + range.size <= trace.prefix.length && Boolean(task.trim());
    recordRemoved(removed, preservesTask);
    if (removed.some(item => item.automaticIndex !== undefined)) automaticRemovedFromDraft = true;
    const kept = parts!.filter(part => !removed.includes(part));
    insertion.parts = kept;
    if (!kept.length) {
      insertion = undefined;
      deletionTrace = undefined;
      retireAutomaticTell();
    } else {
      const separator = prefix.match(/\n+$/u)?.[0] ?? '\n';
      const revised = aboutLine(language, kept.map(part => part.text)) + separator;
      // Reclaim the prefix only if each remaining fact is still intact, allowing spaces at the deletion edges.
      const normalized = remainder.replace(/[\t ]+/gu, ' ').replace(/ +(?=\n)/gu, '');
      if (remainder === revised || normalized === revised) insertion.prefix = remainder;
      else retireAutomaticTell();
    }
    positionBanner();
  }

  // Undo always works or says so: the Added tell keeps its other pills and says to take the line
  // out in the box.
  function removalFailed() {
    if (latestAutomatic?.root.isConnected) {
      live.say(copy.notRemoved);
      focusDraft();
      return;
    }
    const shown = tells.region.querySelector<HTMLElement>(':scope > .bleib-card');
    if (!shown) return;
    shown.querySelector(':scope > .removal-failed')?.remove();
    const line = status(copy.notRemoved);
    line.classList.add('removal-failed');
    shown.append(line);
  }

  function keyCycleIntact() {
    const cycle = keyCycle;
    return Boolean(cycle && insertion === cycle.added && sameEditor(cycle.editor, cycle.at) &&
      draftAfterPrefix(cycle.editor, draft(cycle.editor), cycle.added.prefix, destination(cycle.at)?.site) === cycle.original);
  }

  // Takes the last keyboard add out again and asks for the same draft once more, adding the next choice.
  async function cycleKeyAdd() {
    const cycle = keyCycle!;
    const step = nextCycleStep(cycle.step, cycle.choices.length);
    if (step === cycle.step) return;
    keyCycle = undefined;
    if (!await removeInserted(cycle.added)) return;
    cycleChoice = { editor: cycle.editor, original: cycle.original, at: cycle.at, choices: cycle.choices, step };
    filled = false;
    attempted = '';
    await quietFill(cycle.editor, cycle.original, cycle.at);
    cycleChoice = undefined;
  }

  function discardKeyedInput() {
    claudeKey = undefined;
    if (!pendingKey) return;
    pendingKey = undefined;
    cancelKeyedEdit();
  }

  function cancelKeyedEdit() {
    typed.cancelBeforeInput();
    privacy.cancelBeforeInput();
  }

  function onEditorInput(event: Event) {
    const keyed = pendingKey && !muted && !editing && !privacy.mutating() &&
      event instanceof InputEvent && page.state === 'chat' && href === location.href &&
      matchesKeyedInput(pendingKey.key, event, page.editor, performance.now()) ? pendingKey.before : undefined;
    if (keyed) pendingKey = undefined;
    discardKeyedInput();
    // Bind the new route before marking its reused composer as edited, so this edit cannot look restored.
    if (href !== location.href && page.state === 'chat' && event.target === page.editor && claudeTextEdit(event)) paint();
    if (event.isTrusted && event instanceof InputEvent && event.inputType.startsWith('delete') &&
        event.target === insertion?.editor) finishDraftRemoval();
    onInput(event, false, keyed);
  }

  function claudeTextEdit(event: Event) {
    return initialRoute.site === 'claude' && event instanceof InputEvent &&
      (event.inputType === 'insertText' || event.type === 'input' && event.inputType === '' && event.data === null);
  }

  function onInput(event: Event, settledBeforeInput = false, keyed?: InputEvent) {
    pendingInput = undefined;
    if (muted || editing || privacy.mutating() || page.state !== 'chat' || event.target !== page.editor) return;
    const personal = event.isTrusted || keyed !== undefined;
    if (personal) tour.edited(page.editor);
    // Each step of a composition (a dead key, press-and-hold, an IME, dictation) is the person's text and is followed
    // as it changes; the draft is checked once it is committed, so nothing interrupts the composition.
    const composing = event instanceof InputEvent && event.isComposing;
    if (composing) {
      if (event.isTrusted && event.inputType === 'insertCompositionText') follow(page.editor, event);
      return;
    }
    if (tour.blocking()) {
      if (keyed) cancelKeyedEdit();
      void tour.paint();
      return;
    }
    // A committed composition ends with compositionend, which Chrome may not mark trusted; it only starts the check of
    // edits already followed above, so it adds no text of its own.
    const committed = event.type === 'compositionend';
    if (adding) {
      if (personal && event instanceof InputEvent) follow(page.editor, event, undefined, keyed);
      return;
    }
    heldFact = undefined;
    shortcutDraft = undefined;
    keyCycle = undefined;
    // An emptied box starts over: the same task typed again, or a new one after an Add, gets its ask.
    if (personal || claudeTextEdit(event)) restoreEligible = false;
    if (emptyDraft(page.editor)) {
      if (event.isTrusted && tabStatus === 'active') void request('restored-draft-clear');
      startOver();
    }
    // Typing on keeps the add ask where it is: it is checked again for the new draft and changes in place, or goes
    // quietly if nothing fits. Only its own × or Escape count as "Not Now".
    if (awaitingDraft) {
      if ((personal && event instanceof InputEvent || committed) && !emptyDraft(page.editor) && controls.querySelector(':scope > .chat-add')) holdAsk();
      else resting();
    }
    if (!personal && !committed) return;
    tells.draftEdited();
    pauses.typed();
    clearTimeout(timer);
    clearTimeout(ruleTimer);
    const editor = page.editor;
    if (!(event instanceof InputEvent) && !committed) return;
    let typedHere = committed || settledBeforeInput;
    if (event instanceof InputEvent && !settledBeforeInput) follow(editor, event, typed => { typedHere = typed; }, keyed);
    queueDraftCheck(editor, () => typedHere);
  }

  function queueDraftCheck(editor: HTMLElement, typedHere: () => boolean, valid = () => true) {
    clearTimeout(timer);
    const at = href;
    timer = setTimeout(async () => {
      afterInput.settle();
      try {
        const current = surface(destination(location.href));
        if (location.href !== at || current.state !== 'chat' || current.editor !== editor ||
            page.state !== 'chat' || page.editor !== editor || !valid()) return;
        if (!codeSeen && looksLikeCode(draft(editor))) { codeSeen = true; void recordTipEvent('chat-code'); }
        const secret = await privacy.check(editor, () => !signal.aborted && href === location.href && href === at &&
          page.state === 'chat' && page.editor === editor && editor.isConnected && valid());
        if (secret || !typedHere()) return;
        const text = typed.read(draft(editor));
        if (text === undefined) return;
        // A fact on the way to a task still lets the task get its ask; the fact is offered once the message is sent.
        const fact = taskFacts(text, language).length ? undefined : candidateFact(text);
        if (fact) heldFact = { editor, text, note: fact };
        else {
          if (ruleCandidate(text)) ruleTimer = setTimeout(() => { void offerWorkingRule(editor, text, at); }, 500);
          await quietFill(editor, text, at);
        }
      } finally {
        // A held ask that the new draft did not replace goes once typing pauses, unless newer typing took it over.
        if (controls.querySelector(':scope > [data-refreshing]') && await pauses.settled() &&
            controls.querySelector(':scope > [data-refreshing]')) resting();
      }
    }, 115);
  }

  function startOver() {
    automaticRemovedFromDraft = false;
    filled = false;
    attempted = '';
    retireAutomaticTell();
  }

  // Reading the draft now would make the page lay out mid-keystroke; it is read once the edit is drawn.
  function follow(editor: HTMLElement, event: InputEvent, done?: (typed: boolean) => void, keyed?: InputEvent) {
    const now = Date.now();
    const at = href;
    afterInput.defer(() => {
      if (keyed && (muted || !sameEditor(editor, at))) {
        cancelKeyedEdit();
        return;
      }
      if (signal.aborted) return;
      privacy.input(editor, keyed ?? event, keyed !== undefined);
      const current = draft(editor);
      const typedHere = keyed ? typed.settleBeforeInput(current, now) : typed.input(current, event.data, event.inputType, now);
      done?.(typedHere);
    });
  }

  async function checkOrInsert(message: ChatScope & Record<string, unknown>) {
    if (signal.aborted || !target || message?.target !== target.id || message.href !== target.href ||
        target.href !== location.href || !['check', 'insert'].includes(String(message.action))) return false;
    const current = surface(destination(location.href));
    if (current.state !== 'chat' || current.editor !== target.editor || !emptyDraft(target.editor)) return false;
    if (message.action === 'check') return true;
    const bound = target;
    const write = await request('claim-composer-release', { writeTicket: message.writeTicket });
    const authorized = () => !signal.aborted && !muted && matchesChat(message, documentKey) &&
      writeInScope(message.recipient, currentRecipient(), write.writeUntil);
    if (target !== bound || !authorized()) return false;
    const route = destination(location.href);
    const latest = surface(route);
    if (latest.state !== 'chat' || latest.editor !== bound.editor || !emptyDraft(bound.editor)) return false;
    const editor = bound.editor;
    target = undefined;
    afterInput.settle();
    const content = write.content ?? '';
    const original = typeof message.original === 'string' ? message.original : '';
    const prefix = original && content.endsWith(original) ? content.slice(0, -original.length) : '';
    let written: string | false = false;
    editing = true;
    try {
      written = prefix.endsWith('\n') && canHandOffContext(content) && content.length <= 4096 &&
        await prependDraftSettled(editor, '', content, document, authorized, route?.site);
    } finally { editing = false; }
    const ok = Boolean(written && authorized() && confirmedPrefix(editor, '', content, route?.site) === written);
    filled = ok;
    if (ok) {
      void request('composer-inserted', { writeTicket: message.writeTicket });
      const line = prefix.trimEnd();
      const actualPrefix = written === content || written === content + '\n' ? prefix : prefix.replaceAll('\n', '\n\n');
      const added = trackInsertion(editor, actualPrefix, [], undefined, write.receipt_id ? [{ id: write.receipt_id, line: line.slice(line.indexOf(': ') + 2) }] : []);
      const detail = pill('', undefined, { text: copy.aboutMe, symbol: 'badge' });
      pillRemove(detail, copy.removeDraft, () => { removeInserted(added); });
      controls.replaceChildren();
      const tell = card(copy.added, cardPills(detail));
      showRoutineTell(tell, undefined, true);
      void recordTipEvent('chat-added');
    }
    return ok;
  }

  // Alt+Shift+↓ from the composer: into the ask (its primary first), else into the latest tell (its undo).
  function focusBleib() {
    if (!noRoom.hidden && !noRoom.hasAttribute('data-no-room')) {
      noRoomUse.focus({ preventScroll: true });
      return true;
    }
    const card = controls.hasAttribute('data-no-room') ? null
      : controls.querySelector<HTMLElement>(':scope > .chat-card:not([inert])');
    const tell = tells.region.firstElementChild;
    const target = card ?? (tell instanceof HTMLElement ? tell : undefined);
    if (!target) return false;
    const items = toolbarControls(target);
    const first = (card && items.find(item => item.classList.contains('primary'))) ||
      (!card && items.find(item => item.classList.contains('pill-remove'))) || items[0];
    first?.focus({ preventScroll: true });
    return Boolean(first);
  }

  function leaveForComposer(event: KeyboardEvent) {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || page.state !== 'chat') return false;
    event.preventDefault();
    page.editor.focus({ preventScroll: true });
    return true;
  }

  let spoken = '';
  function describeControls() {
    const card = controls.querySelector<HTMLElement>(':scope > .chat-card:not(.tour-card)') ?? undefined;
    if (page.state !== 'chat') { composerKeys.clear(); spoken = ''; return; }
    if (!card) {
      if (latestAutomatic?.root.isConnected) composerKeys.set(page.editor, copy.keysNotice(keysLabel));
      else composerKeys.clear();
      spoken = '';
      return;
    }
    if (controls.hasAttribute('data-no-room')) {
      const hint = copy.keysNoRoom(!noRoom.hidden && !noRoom.hasAttribute('data-no-room') ? keysLabel : undefined);
      composerKeys.set(page.editor, hint);
      if (hint !== spoken) live.say(hint);
      spoken = hint;
      return;
    }
    if (card.matches('.chat-ask') && card.getAttribute('role') !== 'toolbar') makeToolbar(card);
    const hint = !card.matches('.chat-add') ? copy.keysNotice(keysLabel)
      : tabEnabled ? copy.keysAdd(keysLabel) : copy.keysOptions(keysLabel);
    composerKeys.set(page.editor, hint);
    const sentence = cardSentence(card) + ' ' + hint;
    if (sentence !== spoken && !card.hasAttribute('data-refreshing')) live.say(sentence);
    spoken = sentence;
  }

  const onMessage: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
    if (!fromExtension(sender) || sender.tab) return;
    if (message?.action === 'tour-suspended') { tour.suspend(); return; }
    if (message?.action === 'tour-refresh') { tour.refresh(); return respond({ ok: true }); }
    if (message?.action === 'tour-recover-answer' && !muted && typeof message.until === 'number') {
      void tour.recoverAnswer(message.promptId, message.until, message.href, message.language === 'de' ? 'de' : 'en').then(respond, () => respond(undefined));
      return true;
    }
    void send({ action: 'chat-access-status' }).then(async access => {
      if (signal.aborted) return respond({ ok: false });
      const addCommand = message?.action === 'add-shortcut' && message.href === href && href === location.href;
      // The command can open pause controls on a muted page without reading its draft.
      if (addCommand && (access.state === 'quiet' || access.state === 'allowed' && (pausedHere() || switchedOff()))) {
        await openPicks(access.state === 'quiet');
        return respond({ ok: true });
      }
      if (access.state !== 'allowed') return respond({ ok: false });
      if (['draft-undo-status', 'draft-undo'].includes(message?.action) && message.href === href && href === location.href) {
        const added = insertion;
        const intact = added && page.state === 'chat' && page.editor === added.editor && draft(added.editor).startsWith(added.prefix);
        // Reply before any draft events ask the worker for another serialized operation.
        if (message.action === 'draft-undo-status' || !intact) return respond({ ok: Boolean(intact) });
        return respond({ ok: await removeInserted(added) });
      }
      if (message?.action === 'manual-fill' && message.href === href && href === location.href) {
        return respond({ ok: await manualFill() });
      }
      if (addCommand) {
        afterInput.settle();
        if (!noRoom.hidden) {
          await openNoRoom();
          return respond({ ok: true });
        }
        const action = shortcutAction({ askShowing: Boolean(shortcutAdd), addedByKey: Boolean(keyCycle), draftUnchanged: keyCycleIntact(),
          emptyDraft: page.state === 'chat' && emptyDraft(page.editor) });
        if (action === 'add') await shortcutAdd?.();
        else if (action === 'cycle') await cycleKeyAdd();
        else if (action === 'manual-fill' && page.state === 'chat') await openPicks();
        else if (page.state === 'chat') {
          const text = typed.read(draft(page.editor));
          if (text && !candidateFact(text) && !filled) {
            shortcutDraft = { editor: page.editor, text, at: href };
            clearTimeout(timer);
            await quietFill(page.editor, text, href, true);
          }
        }
        return respond({ ok: true });
      }
      if (message?.action === 'approval-decided' && typeof message.id === 'string') {
        // Answer first, as for vault-unlocked: the release this starts goes through the worker.
        respond({ ok: approvalWait?.id === message.id });
        const waiting = approvalWait?.id === message.id ? approvalWait : undefined;
        return void (message.allowed === true ? waiting?.run() : waiting?.dismiss());
      }
      if (message?.action === 'site-reconnected') {
        respond({ ok: true });
        return void turnedOn();
      }
      if (message?.action === 'vault-unlocked') {
        // Answer first: the worker sends this while it holds its queue, and the ask needs that queue.
        respond({ ok: true });
        const rule = retryRule;
        retryRule = undefined;
        return void (rule ? rule() : resumeNow());
      }
      if (typeof message?.action === 'string' && message.action.startsWith('private-ask-')) {
        const session = privateSession;
        if (!session || message.id !== session.id || !matchesChat(message, documentKey)) return respond({ ok: false });
        if (message.action === 'private-ask-paired') { session.paired(message.nonce); return respond({ ok: true }); }
        if (message.action === 'private-ask-size') {
          if (typeof message.height === 'number') session.fit(message.height);
          return respond({ ok: true });
        }
        if (message.action === 'private-ask-check') return respond(session.check(message.button, message.window === true));
        if (message.action === 'private-ask-released') return respond({ ok: await session.released(message.outcome, message.include) });
        if (message.action === 'private-ask-remove') return respond({ ok: await session.remove(message.index, message.done === true) });
        respond({ ok: true });
        if (message.action === 'private-ask-dismiss') session.dismiss();
        else if (message.action === 'private-ask-leave') session.leave(message.back === true);
        return;
      }
      if (message?.action === 'chat-check') {
        const current = surface(destination(location.href));
        if (message.typedDraft === true) afterInput.settle();
        const text = current.state === 'chat' ? draft(current.editor) : undefined;
        const ok = matchesChat(message, documentKey) && current.state === 'chat' &&
          (message.draft === undefined || text === message.draft || typedOn(current.editor, String(message.draft))) &&
          (message.typedDraft !== true || text !== undefined && typed.read(text) !== undefined);
        return respond({ ok, stableAccount: ok && message.accountCheck === true && stableAccount(message.recipient) });
      }
      return respond({ ok: matchesChat(message, documentKey) && await checkOrInsert(message) });
    }).catch(() => respond({ ok: false }));
    return true;
  };
  chrome.runtime.onMessage.addListener(onMessage);

  const observer = new MutationObserver(records => {
    if (records.every(record => record.type === 'characterData' &&
      (!restoreEligible || page.state !== 'chat' || !page.editor.contains(record.target)))) return;
    repaint ??= setTimeout(() => { repaint = undefined; paint(); }, 200);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'aria-hidden', 'aria-checked', 'aria-label', 'aria-labelledby', 'contenteditable', 'disabled', 'readonly'] });
  const listening = { capture: true, signal };
  const noteActivity = activityReporter(() => request('vault-activity'));
  host.addEventListener('pointerdown', noteActivity, { capture: true, signal });
  document.addEventListener('keydown', event => {
    // A first Send can change the route before the batched observer runs. Bind the new chat before its next edit,
    // rather than resetting TypedDraft halfway through the person's next message.
    if (event.isTrusted && href !== location.href) { afterInput.settle(); paint(); }
    if (!event.isTrusted) return;
    discardKeyedInput();
    if (page.state !== 'chat' || event.target !== page.editor || event.isComposing) return;
    afterInput.settle();
    // Claude cancels the later keypress and dispatches its own edit. Only keydown opens a pair for that stroke.
    if (initialRoute.site === 'claude' && !muted && !editing && !privacy.mutating() && href === location.href) {
      claudeKey = composerKey(event, page.editor, performance.now());
    }
    if (!muted) noteActivity(event);
    if (event.key === 'Escape' && privacy.dismiss()) return;
    if (event.key === 'Escape' && dismissOffer) { void dismissOffer(); return; }
    if (event.key === 'Escape' && controls.querySelector('.save-offer')) { dismissSave(); return; }
    if (event.altKey && event.shiftKey && event.key === 'ArrowDown' && focusBleib()) {
      event.preventDefault();
      return;
    }
    if (['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) return;
    // Option on a Mac and AltGr elsewhere type characters (⌥U, AltGr+E for €); only Control and Command are shortcuts.
    typed.key(event.key, draft(page.editor), Date.now(), (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph'));
  }, listening);
  document.addEventListener('keypress', event => {
    if (claudeKey && event.isTrusted && !event.isComposing && event.target === claudeKey.editor &&
        event.key === claudeKey.letter) claudeKey.press = event;
  }, listening);
  document.addEventListener('keyup', event => { if (event.isTrusted) discardKeyedInput(); }, listening);
  document.addEventListener('focusout', event => { if (event.isTrusted) discardKeyedInput(); }, listening);
  // L4: Tab adds the showing ask. It listens last, on the window, so the provider's own Tab handling wins.
  watchTabAdds(signal, enabled => { tabEnabled = enabled; });
  window.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || !event.isTrusted || muted || page.state !== 'chat' || !shortcutAdd) return;
    const editor = page.editor;
    const ask = controls.querySelector<HTMLElement>(':scope > .chat-add');
    const collapsed = editor instanceof HTMLTextAreaElement ? editor.selectionStart === editor.selectionEnd
      : document.getSelection()?.isCollapsed !== false;
    if (!tabAdds(event, { enabled: tabEnabled, askReady: Boolean(ask && !ask.inert && !controls.hasAttribute('data-no-room') && !ask.hasAttribute('data-refreshing')),
      caretInComposer: event.target instanceof Node && editor.contains(event.target) && editor.contains(document.activeElement),
      selectionCollapsed: collapsed,
      providerMenuOpen: editor.getAttribute('aria-expanded') === 'true' || editor.hasAttribute('aria-activedescendant') })) return;
    event.preventDefault();
    void shortcutAdd();
  }, { signal });
  controls.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented) return;
    if (event.key === 'Escape' && page.state === 'chat' && controls.querySelector('.save-offer, .chat-saved')) {
      event.preventDefault();
      dismissSave();
      return;
    }
    if (leaveForComposer(event)) return;
    const shown = controls.querySelector<HTMLElement>(':scope > .chat-card') ?? controls.firstElementChild;
    if (shown instanceof HTMLElement && moveInToolbar(event, shown)) return;
    if (!dismissOffer && !privacy.visible()) return;
    if (event.key === 'Escape') { event.preventDefault(); if (!privacy.dismiss()) void dismissOffer?.(); }
  }, { signal });
  noRoom.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented) return;
    if (leaveForComposer(event)) return;
    if (event.key === 'Escape') { event.preventDefault(); void dismissOffer?.(); }
  }, { signal });
  // A tell is reached the same way once the ask has gone: Escape closes it, Tab and Shift+Tab go back to the draft.
  tells.region.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented) return;
    if (event.key === 'Escape' && page.state === 'chat') {
      event.preventDefault();
      tells.clear();
      page.editor.focus({ preventScroll: true });
      return;
    }
    if (leaveForComposer(event)) return;
    const shown = tells.region.firstElementChild;
    if (shown instanceof HTMLElement) moveInToolbar(event, shown);
  }, { signal });
  // A click on bleib's buttons at the composer keeps the caret in the draft, as AutoFill's list does.
  controls.addEventListener('pointerdown', event => {
    if (event.target instanceof Element && event.target.closest('button') && !event.target.closest('[popover]')) event.preventDefault();
  }, { signal });
  tells.region.addEventListener('pointerdown', event => {
    // A second pointer Undo must not move focus out of the editor while the first exact model edit settles.
    if (event.target instanceof Element && event.target.closest('.pill-remove')) event.preventDefault();
  }, { signal });
  // Something of bleib's that shows at the composer is spoken once and described on the composer.
  new MutationObserver(describeControls).observe(controls, { childList: true });
  signal.addEventListener('abort', composerKeys.clear, { once: true });
  document.addEventListener('paste', event => {
    discardKeyedInput();
    afterInput.settle();
    if (!muted && page.state === 'chat' && page.editor.contains(event.target as Node)) privacy.capturePaste(event);
  }, listening);
  function removalGesture(event: Event) {
    if (!event.isTrusted || page.state !== 'chat' || !(event.target instanceof Node) || !page.editor.contains(event.target)) return;
    let gesture: DeleteGesture = 'cut';
    if (event instanceof KeyboardEvent) {
      if (event.isComposing) return;
      if (event.key === 'Backspace') gesture = 'backward';
      else if (event.key === 'Delete') gesture = 'forward';
      else if (event.key.toLowerCase() !== 'x' || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    } else if (deletion?.gesture === 'cut') return;
    finishDraftRemoval();
    captureDraftRemoval(page.editor, gesture);
  }
  window.addEventListener('keydown', removalGesture, listening);
  window.addEventListener('cut', removalGesture, listening);
  document.addEventListener('beforeinput', event => {
    afterInput.settle();
    if (event.isTrusted && href !== location.href) paint();
    pendingInput = undefined;
    const key = claudeKey;
    discardKeyedInput();
    if (!(event instanceof InputEvent)) return;
    if (!muted && !editing && !privacy.mutating() && page.state === 'chat' &&
        event.target instanceof Node && page.editor.contains(event.target)) {
      const keyed = href === location.href && matchesKeyedBeforeInput(key, event, page.editor, performance.now());
      // A reported live insertion is an edit even when Claude's event cannot prove typing.
      if (event.isTrusted || claudeTextEdit(event)) restoreEligible = false;
      if (!event.isTrusted && !keyed) { typed.beforeInput(event.inputType, null, ''); return; }
      const text = draft(page.editor);
      if (emptyDraft(page.editor)) startOver();
      privacy.beforeInput(page.editor, event, text);
      typed.beforeInput(event.inputType, inputPayload(event), text);
      if (keyed) { pendingKey = { key, before: event }; return; }
      // Gemini's Lexical editor applies the first character itself, without input. A native input cancels this fallback;
      // otherwise the trusted announcement must explain the entire change, so page-added text never becomes typed.
      if (event.inputType === 'insertText' && !event.isComposing) {
        const editor = page.editor;
        const at = href;
        pendingInput = event;
        afterInput.defer(() => {
          if (pendingInput !== event || signal.aborted || muted || editing || privacy.mutating() || href !== at ||
              href !== location.href || page.state !== 'chat' || page.editor !== editor || !editor.isConnected) return;
          pendingInput = undefined;
          privacy.input(editor, event);
          if (typed.settleBeforeInput(draft(editor), Date.now())) onInput(event, true);
        });
      }
    } else typed.beforeInput(event.inputType, null, '');
  }, listening);
  document.addEventListener('focusin', event => {
    if (muted || !event.isTrusted || !isSendControl(event.target) || page.state !== 'chat' || tour.blocking()) return;
    afterInput.settle();
    const editor = page.editor;
    const at = href;
    void privacy.check(editor, () => !signal.aborted && href === at && href === location.href &&
      page.state === 'chat' && page.editor === editor && editor.isConnected);
  }, listening);
  document.addEventListener('input', onEditorInput, listening);
  // The person's own Send also tells the import tour that its prompt has left.
  const tourSend = () => { if (!muted && page.state === 'chat') tour.sending(page.editor); };
  document.addEventListener('click', event => {
    if (!event.isTrusted || page.state !== 'chat') return;
    if (event.detail === 0 && !isSendControl(document.activeElement)) return;
    const point = event.detail ? { x: event.clientX, y: event.clientY } : undefined;
    if (composerSendControl(event.target, page.editor, initialRoute.site, point)) { tourSend(); watchSend(); }
  }, listening);
  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.isTrusted && page.state === 'chat' &&
      page.editor.contains(event.target as Node)) { tourSend(); watchSend(); }
  }, listening);
  document.addEventListener('input', clearClosedPicker, listening);
  document.addEventListener('focusin', clearClosedPicker, listening);
  document.addEventListener('focusin', checkRestoredDraft, listening);
  controls.addEventListener('focusout', () => queueMicrotask(clearClosedPicker), { signal });
  controls.addEventListener('toggle', () => queueMicrotask(clearClosedPicker), listening);
  controls.addEventListener('keydown', event => {
    if (!event.isTrusted || event.key !== 'Escape' || !(event.target instanceof Node)) return;
    const picker = [statusMark.root, picksMenu.root].find(item => item.contains(event.target as Node));
    if (picker) queueMicrotask(() => { if (!pickerOpen(picker)) focusDraft(); });
  }, listening);
  document.addEventListener('compositionend', onEditorInput, listening);
  document.addEventListener('visibilitychange', paint, { signal });
  // Back from the bleib window, a share that was approved there goes in without another click.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void approvalWait?.run(); }, { signal });
  document.addEventListener('change', () => { if (isMemorySettings(destination(location.href))) paint(); }, listening);
  if (initialRoute.site === 'claude') {
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('currententrychange', event => {
      if (!(event as Event & { navigationType?: string }).navigationType) return;
      discardKeyedInput();
      cancelKeyedEdit();
    }, { signal });
  }
  window.addEventListener('hashchange', paint, { signal });
  window.addEventListener('popstate', paint, { signal });
  window.addEventListener('pageshow', paint, { signal });
  const bannerSize = new ResizeObserver(positionControls);
  bannerSize.observe(controls);
  bannerSize.observe(tells.region);
  window.addEventListener('scroll', positionControls, { signal, capture: true });
  window.addEventListener('resize', positionControls, { signal });
  const stopFeedbackWatch = watchChatFeedback(next => {
    if (feedback === next) return;
    feedback = next;
    const shown = tells.region.firstElementChild;
    if (feedback !== 'full') {
      const focused = Boolean(shown?.contains(shadow.activeElement));
      const removed = tells.discard(card => card.hasAttribute('data-routine-tell') ||
        feedback === 'quiet' && card.matches('.automatic-add-notice'));
      if (removed && focused) focusDraft();
      if (removed && !tells.region.firstElementChild && !controls.firstElementChild) live.say('');
    }
    if (feedback !== 'quiet' && latestAutomatic) {
      latestAutomatic.update(feedback);
      if (!latestAutomatic.root.isConnected) tells.show(latestAutomatic.root, undefined, true);
    }
    positionBanner();
  });
  signal.addEventListener('abort', () => {
    stopFeedbackWatch();
    clearTimeout(timer);
    clearTimeout(ruleTimer);
    clearTimeout(repaint);
    observer.disconnect();
    bannerSize.disconnect();
    anchor.disconnect();
    noRoomAnchor.disconnect();
    chrome.runtime.onMessage.removeListener(onMessage);
    host.remove();
  }, { once: true });
  // The local preview (npm run preview) drives each in-page moment from its state menu.
  if (FIXTURE_ORIGIN && /^http:\/\/localhost:\d+$/u.test(FIXTURE_ORIGIN)) {
    Object.assign(globalThis, { async bleibPreviewComposer(mode: string) {
      if (page.state !== 'chat') return;
      if (mode === 'focus') { page.editor.focus(); return; }
      const text = mode === 'private'
        ? (language === 'de' ? 'Ich habe Asthma.' : 'I have asthma.')
        : mode === 'save'
          ? (language === 'de' ? 'Ich esse vegetarisch.' : 'I am vegetarian.')
          : (language === 'de' ? 'Plane ein Abendessen.' : 'Plan dinner.');
      const editor = page.editor;
      if (!insertTourDraft(editor, mode === 'rule' ? label('Use plain words', 'Schreib verständlich') : text)) return;
      if (mode === 'rule') void offerWorkingRule(editor, draft(editor), href);
      else if (['suggestion', 'added', 'locked'].includes(mode)) {
        await quietFill(editor, text, href);
        if (mode === 'added') await shortcutAdd?.();
      } else void saveFact({ editor, text, at: href, recipient: currentRecipient(), fact: text }, text);
    } });
  }
  paint();
}

let lifetime: AbortController | undefined;
async function startControls() {
  if (lifetime && !lifetime.signal.aborted) return;
  const route = destination(location.href);
  if (!route) return;
  const active = new AbortController();
  lifetime = active;
  const documentKey = crypto.randomUUID();
  let snapshotSent = false;
  let changed = false;
  let settled = false;
  let accountState = '';
  const accountMessage = (action: string, fields: Record<string, unknown> = {}) => send({ action, href: location.href,
    document: documentKey, recipient: currentRecipient(), ...fields });
  const accountChanged = () => {
    changed = true;
    accountState = 'ask_account';
    if (snapshotSent && !active.signal.aborted) void accountMessage('account-changed');
  };
  // A ChatGPT profile that appears after load can settle the account for this page.
  const accountSettled = async () => {
    settled = true;
    if (!snapshotSent || active.signal.aborted || changed) return false;
    const result = await accountMessage('account-settled', { eligible: watch.stable() });
    if (result.state === 'stable_account' && !changed) accountState = 'stable_account';
    return accountState === 'stable_account';
  };
  const languageLoaded = loadLanguage();
  let watch: AccountWatch = { stable: () => false, watching: () => false };
  const stopWatching = onConsentWithdrawn(() => active.abort(), route.site);
  active.signal.addEventListener('abort', stopWatching, { once: true });
  try {
    // The registered script starts before the page loads. A late permission grant can only offer manual sharing.
    if (document.readyState === 'loading') watch = await new Promise<AccountWatch>(resolve => {
      const loaded = (event: Event) => {
        if (!event.isTrusted) return;
        document.removeEventListener('DOMContentLoaded', loaded);
        resolve(active.signal.aborted ? watch : observeAccount(active.signal, accountChanged, () => { void accountSettled(); }));
      };
      document.addEventListener('DOMContentLoaded', loaded);
    });
    const access = await send({ action: 'chat-access-status' });
    if ((access.state !== 'allowed' && access.state !== 'quiet') || active.signal.aborted) return active.abort();
    const eligible = watch.stable();
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const account = await accountMessage('account-document', { eligible, watching: watch.watching(),
      reload: eligible && navigation?.type === 'reload' });
    accountState = changed ? 'ask_account' : account.state;
    snapshotSent = true;
    if (changed && !active.signal.aborted) void accountMessage('account-changed');
    else if (settled) void accountSettled();
    // bleib's Language setting, not the browser's, from the first card on (read since the script started, so the
    // controls come up no later than before); a change applies to the next card.
    await languageLoaded;
    const languageChanged: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && changes[languageKey]) useLanguage(changes[languageKey].newValue);
    };
    chrome.storage.onChanged.addListener(languageChanged);
    active.signal.addEventListener('abort', () => chrome.storage.onChanged.removeListener(languageChanged), { once: true });
    if (!active.signal.aborted) initialize(active.signal, access.state === 'quiet', documentKey,
      recipient => accountState === 'stable_account' && watch.stable(recipient));
  } catch { active.abort(); }
}
// One instance per extension version: a second injection of this version does nothing, and an
// update's injection replaces the old version's controls.
if (claimTab(globalThis as Parameters<typeof claimTab>[0], chrome.runtime.getManifest().version)) {
  for (const host of orphanHosts(document.documentElement, openShadow)) host.remove();
  void startControls();
}
