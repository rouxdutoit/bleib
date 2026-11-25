import type { SlotScore } from '../../wallet/src/picker';
import type { Language } from '../../wallet/src/slots';
import { fromExtension } from './messages';
import { modelChannel, modelScores, type ModelReply, type ModelRequest } from './model-messages';

type Host = { port: chrome.runtime.Port; ready: boolean; warming: boolean };
let host: Host | undefined;
let request = 0;
let pending: { id: number; resolve: (value?: SlotScore[]) => void } | undefined;

if (MINILM_ENABLED || NANO_ENABLED) chrome.runtime.onConnect.addListener(port => {
  if (port.name !== modelChannel) return;
  const sender = port.sender;
  if (!sender || !fromExtension(sender) || sender.tab?.id === undefined ||
      sender.frameId !== 0 || sender.tab.incognito || sender.url?.split(/[?#]/u, 1)[0] !== chrome.runtime.getURL('owner.html')) {
    port.disconnect();
    return;
  }
  const current = { port, ready: false, warming: false };
  host = current;
  port.onDisconnect.addListener(() => {
    if (host !== current) return;
    host = undefined;
    pending?.resolve();
  });
  port.onMessage.addListener((message: ModelReply) => {
    if (host !== current) return;
    if ('ready' in message) {
      current.ready = message.ready === true;
      current.warming = false;
    } else if (pending && pending.id === message.id) pending.resolve(modelScores(message.scores));
  });
});

export function closeModels() {
  if (!host) return;
  try { host.port.postMessage({ task: 'close' } satisfies ModelRequest); }
  catch { host = undefined; }
  if (host) host.ready = host.warming = false;
  pending?.resolve();
}

export function deviceNeeds(draft: string, language: Language): Promise<SlotScore[] | undefined> | undefined {
  if (!host || pending) return;
  const current = host;
  if (!current.ready) {
    if (!current.warming) {
      current.warming = true;
      try { current.port.postMessage({ task: 'warm' } satisfies ModelRequest); }
      catch { host = undefined; }
    }
    return;
  }
  const id = ++request;
  return new Promise(resolve => {
    const finish = (value?: SlotScore[]) => {
      clearTimeout(timer);
      pending = undefined;
      resolve(value);
    };
    const timer = setTimeout(() => finish(), 50);
    pending = { id, resolve: finish };
    try { current.port.postMessage({ task: 'needs', id, draft, language } satisfies ModelRequest); }
    catch { finish(); }
  });
}
