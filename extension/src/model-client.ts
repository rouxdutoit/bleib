import { pickerAbstains, type SlotScore } from '../../wallet/src/picker';
import { fromExtension } from './messages';
import { modelChannel, modelPreference, modelScores, smarterSuggestions, type ModelMode, type ModelReply, type ModelRequest } from './model-messages';

const documentPath = 'model-host.html';
let host: chrome.runtime.Port | undefined;
let ready = false;
let wanted = false;
let unavailable = false;
let generation = 0;
let connectionTimer: ReturnType<typeof setTimeout> | undefined;
let missedConnection = false;
let lifecycle = Promise.resolve();
let request = 0;
let pending: { id: number; resolve: (value?: SlotScore[]) => void } | undefined;

const waiting = new Set<(ready: boolean) => void>();

function finishWarmup(available: boolean) {
  for (const resolve of waiting) resolve(available);
  waiting.clear();
}

export function modelWarmup() {
  warmModels();
  return wanted && !ready ? generation : undefined;
}

export function modelReady(session: unknown) {
  return ready && session === generation;
}

export async function waitForModel(session: unknown) {
  if (!wanted || session !== generation) return false;
  if (ready) return true;
  return new Promise<boolean>(resolve => waiting.add(resolve));
}

export function modelsActive() { return wanted; }

async function hasHost() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(documentPath)] });
  return contexts.length > 0;
}

// Chrome allows one offscreen document. Serialize creation and teardown across tabs,
// including a lock or opt-out while createDocument is still in flight.
export function warmModels() {
  if (!GRANITE_ENABLED || wanted || unavailable || !chrome.offscreen) return;
  const session = ++generation;
  wanted = true;
  lifecycle = lifecycle.then(async () => {
    const enabled = await smarterSuggestions();
    if (session !== generation) return;
    if (!enabled) { wanted = false; finishWarmup(false); return; }
    // A previous service worker may have gone away without closing its host.
    if (await hasHost()) await chrome.offscreen.closeDocument();
    if (session !== generation) return;
    await chrome.offscreen.createDocument({
      url: documentPath, reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Match drafts to memories on this device while a chat is open.',
    });
    // The host connects synchronously on script load, before any model work. A lost
    // handshake gets one fresh document on the next trigger, never a retry loop.
    if (session !== generation || host) return;
    connectionTimer = setTimeout(() => {
      if (session !== generation || host) return;
      unavailable = missedConnection;
      missedConnection = true;
      closeModels();
    }, 2_000);
  }).catch(() => { if (session === generation) closeModels(); });
}

export function closeModels() {
  if (!GRANITE_ENABLED || !chrome.offscreen) return;
  clearTimeout(connectionTimer);
  generation++;
  wanted = ready = false;
  finishWarmup(false);
  pending?.resolve();
  host?.disconnect();
  host = undefined;
  lifecycle = lifecycle.then(async () => {
    if (await hasHost()) await chrome.offscreen.closeDocument();
  }).catch(() => {});
}

if (GRANITE_ENABLED && typeof window === 'undefined') {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[modelPreference]) return;
    unavailable = missedConnection = false;
    if (changes[modelPreference].newValue === false) closeModels();
  });
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== modelChannel) return;
    const sender = port.sender;
    if (!wanted || host || !sender || !fromExtension(sender) || sender.tab ||
        sender.url !== chrome.runtime.getURL(documentPath)) {
      port.disconnect();
      return;
    }
    clearTimeout(connectionTimer);
    missedConnection = false;
    host = port;
    port.onDisconnect.addListener(() => {
      if (host === port) closeModels();
    });
    port.onMessage.addListener((message: ModelReply | { alive: true }) => {
      if (host !== port || 'alive' in message) return;
      if ('ready' in message) {
        if (message.ready === true) {
          ready = true;
          finishWarmup(true);
        } else {
          // A device that failed the memory or startup budget stays on rules. Idle is retryable.
          unavailable = !ready;
          closeModels();
        }
      } else if (pending && pending.id === message.id) pending.resolve(modelScores(message.scores));
    });
    try { port.postMessage({ task: 'warm' } satisfies ModelRequest); }
    catch { closeModels(); }
  });
}

export function deviceScores(text: string, mode: ModelMode): Promise<SlotScore[] | undefined> | undefined {
  if (pending || text.length > 500 || text.trim().length < 3 || pickerAbstains(text)) return;
  if (!ready || !host) {
    if (mode === 'request') warmModels();
    return;
  }
  const current = host;
  const id = ++request;
  return new Promise(resolve => {
    const finish = (value?: SlotScore[]) => {
      clearTimeout(timer);
      pending = undefined;
      resolve(value);
    };
    const timer = setTimeout(() => finish(), 150);
    pending = { id, resolve: finish };
    try { current.postMessage({ task: 'score', id, text, mode } satisfies ModelRequest); }
    catch { finish(); }
  });
}
