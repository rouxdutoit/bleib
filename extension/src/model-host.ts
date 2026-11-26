import { modelChannel, type ModelReply, type ModelRequest } from './model-messages';

const preference = 'bleib-smarter-suggestions';
const warmBudget = 4_000;
const idleBudget = 8_000;

class DeviceModel {
  private worker?: Worker;
  private timer?: ReturnType<typeof setTimeout>;
  private ready = false;
  private busy = false;
  private disqualified = false;

  constructor(private readonly port: chrome.runtime.Port) {}

  private send(reply: ModelReply) {
    try { this.port.postMessage(reply); } catch { this.close(); }
  }

  private touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.close(); this.send({ ready: false }); }, idleBudget);
  }

  close() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
    this.ready = this.busy = false;
  }

  private fail() {
    this.disqualified = true;
    this.close();
    this.send({ ready: false });
  }

  private warm() {
    if (this.worker) return;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
    if (this.disqualified || memory < 8) { this.send({ ready: false }); return; }
    const started = performance.now();
    let worker: Worker;
    try { worker = new Worker(chrome.runtime.getURL('picker-worker.js'), { type: 'module' }); }
    catch { this.fail(); return; }
    this.worker = worker;
    this.timer = setTimeout(() => this.fail(), warmBudget);
    worker.addEventListener('error', () => { if (this.worker === worker) this.fail(); });
    worker.onmessage = ({ data }: MessageEvent<ModelReply>) => {
      if (this.worker !== worker) return;
      if ('ready' in data) {
        if (!data.ready || performance.now() - started > warmBudget) { this.fail(); return; }
        this.ready = true;
        this.touch();
      } else this.busy = false;
      this.send(data);
    };
  }

  handle(message: ModelRequest) {
    if (message.task === 'close') { this.close(); return; }
    if (message.task === 'warm') { this.warm(); return; }
    if (this.busy || !this.ready || !this.worker) { this.send({ id: message.id }); return; }
    this.busy = true;
    this.touch();
    this.worker.postMessage(message);
  }
}

let unlocked = false;
let port: chrome.runtime.Port | undefined;
let stopHost: (() => void) | undefined;

export function smarterSuggestions() {
  return localStorage.getItem(preference) === 'on';
}

export function setSmarterSuggestions(enabled: boolean) {
  if (enabled) localStorage.setItem(preference, 'on');
  else localStorage.removeItem(preference);
  setModelHostUnlocked(unlocked);
}

function disconnect() {
  stopHost?.();
  stopHost = undefined;
  port?.disconnect();
  port = undefined;
}

export function setModelHostUnlocked(ready: boolean) {
  if (!GRANITE_ENABLED || location.protocol !== 'chrome-extension:') return;
  unlocked = ready;
  if (!ready || !smarterSuggestions()) { disconnect(); return; }
  if (port) return;
  let connection: chrome.runtime.Port;
  try { connection = chrome.runtime.connect({ name: modelChannel }); }
  catch { return; }
  port = connection;
  const host = new DeviceModel(connection);
  connection.onDisconnect.addListener(() => {
    host.close();
    if (port === connection) { port = undefined; stopHost = undefined; }
  });
  // Calling disconnect() locally does not fire onDisconnect on this side.
  connection.onMessage.addListener((message: ModelRequest) => host.handle(message));
  stopHost = () => host.close();
}

if (GRANITE_ENABLED && location.protocol === 'chrome-extension:') {
  window.addEventListener('storage', event => {
    if (event.key === preference) setModelHostUnlocked(unlocked);
  });
  window.addEventListener('pagehide', () => setModelHostUnlocked(false));
}
