import { modelChannel, type ModelReply, type ModelRequest } from './model-messages';

const warmBudget = 4_000;
const idleBudget = 5 * 60_000;

class DeviceModel {
  private worker?: Worker;
  private timer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private ready = false;
  private busy = false;

  constructor(private readonly port: chrome.runtime.Port) {}

  private send(reply: ModelReply | { alive: true }) {
    try { this.port.postMessage(reply); } catch { this.close(); }
  }

  private touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.close(); this.send({ ready: false }); }, idleBudget);
  }

  close() {
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    this.worker?.terminate();
    this.worker = undefined;
    this.ready = this.busy = false;
  }

  private fail() {
    this.close();
    this.send({ ready: false });
  }

  private warm() {
    if (this.worker) return;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
    if (memory < 8) { this.send({ ready: false }); return; }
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
        // An open port alone does not keep an MV3 service worker alive across a pause.
        // This carries no draft and renews neither the model timer nor the wallet unlock.
        this.heartbeat = setInterval(() => this.send({ alive: true }), 20_000);
        this.ready = true;
        this.touch();
      } else this.busy = false;
      this.send(data);
    };
  }

  handle(message: ModelRequest) {
    if (message.task === 'warm') { this.warm(); return; }
    if (this.busy || !this.ready || !this.worker) { this.send({ id: message.id }); return; }
    this.busy = true;
    this.touch();
    this.worker.postMessage(message);
  }
}

const port = chrome.runtime.connect({ name: modelChannel });
const host = new DeviceModel(port);
port.onMessage.addListener((message: ModelRequest) => host.handle(message));
port.onDisconnect.addListener(() => host.close());
