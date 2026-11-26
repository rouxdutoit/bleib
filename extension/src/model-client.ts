import { pickerAbstains, type SlotScore } from '../../wallet/src/picker';
import { fromExtension } from './messages';
import { modelChannel, modelScores, type ModelMode, type ModelReply, type ModelRequest } from './model-messages';

type Host = { port: chrome.runtime.Port; ready: boolean; warming: boolean };
let host: Host | undefined;
let request = 0;
let pending: { id: number; resolve: (value?: SlotScore[]) => void } | undefined;

function warm(current: Host) {
  current.warming = true;
  try { current.port.postMessage({ task: 'warm' } satisfies ModelRequest); }
  catch { host = undefined; }
}

if (GRANITE_ENABLED) chrome.runtime.onConnect.addListener(port => {
  if (port.name !== modelChannel) return;
  const sender = port.sender;
  if (!sender || !fromExtension(sender) || sender.tab?.id === undefined ||
      sender.frameId !== 0 || sender.tab.incognito || sender.url?.split(/[?#]/u, 1)[0] !== chrome.runtime.getURL('owner.html')) {
    port.disconnect();
    return;
  }
  if (host) { port.disconnect(); return; }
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
      current.ready = current.warming && message.ready === true;
      current.warming = false;
    } else if (pending && pending.id === message.id) pending.resolve(modelScores(message.scores));
  });
  warm(current);
});

export function closeModels() {
  if (!host) return;
  host.ready = host.warming = false;
  try { host.port.postMessage({ task: 'close' } satisfies ModelRequest); }
  catch { host = undefined; }
  pending?.resolve();
}

export function deviceScores(text: string, mode: ModelMode): Promise<SlotScore[] | undefined> | undefined {
  if (!host || pending || text.length > 500 || text.trim().length < 3 || pickerAbstains(text)) return;
  const current = host;
  if (!current.ready) {
    if (!current.warming) warm(current);
    return;
  }
  const id = ++request;
  return new Promise(resolve => {
    const finish = (value?: SlotScore[]) => {
      clearTimeout(timer);
      pending = undefined;
      resolve(value);
    };
    const timer = setTimeout(() => finish(), 150);
    pending = { id, resolve: finish };
    try { current.port.postMessage({ task: 'score', id, text, mode } satisfies ModelRequest); }
    catch { finish(); }
  });
}
