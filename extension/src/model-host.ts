import { pickerAbstains } from '../../wallet/src/picker';
import { isSlot, slots, type Language } from '../../wallet/src/slots';
import { modelChannel, type ModelReply, type ModelRequest } from './model-messages';

type NanoSession = { prompt(text: string, options: { signal: AbortSignal }): Promise<string>; destroy(): void };
type Nano = { availability(): Promise<string>; create(): Promise<NanoSession> };

async function nano() {
  const api = (globalThis as typeof globalThis & { LanguageModel?: Nano }).LanguageModel;
  if (NANO_ENABLED && api && await api.availability() === 'available') return api.create();
}

async function nanoNeeds(session: NanoSession, draft: string, language: Language) {
  const answer = await session.prompt(
    `Choose at most two relevant category IDs from this fixed list, or return []. Return only a JSON array. Categories: ${slots.join(', ')}. Draft (${language}): ${JSON.stringify(draft)}`,
    { signal: AbortSignal.timeout(150) });
  const ids: unknown = JSON.parse(answer);
  if (!Array.isArray(ids) || ids.length > 2 || new Set(ids).size !== ids.length ||
      !ids.every((id): id is (typeof slots)[number] => typeof id === 'string' && isSlot(id))) return;
  return ids.map(slot => ({ slot, score: 0.99 }));
}

class DeviceModel {
  private worker?: Worker;
  private nano?: NanoSession;
  private timer?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private disqualifiedMiniLM = false;
  private generation = 0;
  private running = false;

  constructor(private readonly port: chrome.runtime.Port) {}

  private send(reply: ModelReply) {
    try { this.port.postMessage(reply); } catch { this.close(); }
  }

  private touch() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { this.close(); this.send({ ready: false }); }, 8_000);
  }

  close() {
    this.generation++;
    clearTimeout(this.timer);
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = undefined;
    this.nano?.destroy();
    this.nano = undefined;
    this.running = false;
  }

  async warm() {
    if (this.worker || this.nano) return;
    const generation = this.generation;
    // The smallest host works immediately. Warm a larger host without blocking a card or setup.
    const available = await nano().catch(() => undefined);
    if (generation !== this.generation) { available?.destroy(); return; }
    this.nano = available;
    if (this.nano) {
      this.touch();
      this.send({ ready: true });
      return;
    }
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
    if (!MINILM_ENABLED || this.disqualifiedMiniLM || memory < 8 || navigator.hardwareConcurrency < 8) {
      this.send({ ready: false });
      return;
    }
    const worker = new Worker(chrome.runtime.getURL('picker-worker.js'), { type: 'module' });
    this.worker = worker;
    const failed = () => {
      this.disqualifiedMiniLM = true;
      this.close();
      this.send({ ready: false });
    };
    this.timer = setTimeout(failed, 2500);
    worker.addEventListener('error', failed);
    worker.onmessage = ({ data }: MessageEvent<ModelReply>) => {
      if ('ready' in data) {
        clearTimeout(this.timer);
        if (!data.ready) { failed(); return; }
        this.touch();
      }
      if ('id' in data) this.running = false;
      this.send(data);
    };
  }

  async needs(message: Extract<ModelRequest, { task: 'needs' }>) {
    const { draft, id, language } = message;
    if (this.running || draft.length > 500 || draft.length < 3 || pickerAbstains(draft)) return this.send({ id });
    this.touch();
    if (!this.nano) {
      if (this.worker) { this.running = true; this.worker.postMessage(message); }
      else this.send({ id });
      return;
    }
    const generation = this.generation;
    this.running = true;
    const scores = await nanoNeeds(this.nano, draft, language).catch(() => undefined);
    if (generation === this.generation) { this.running = false; this.send({ id, scores }); }
  }
}

export function offerModelHost() {
  if ((!MINILM_ENABLED && !NANO_ENABLED) || location.protocol !== 'chrome-extension:') return;
  const port = chrome.runtime.connect({ name: modelChannel });
  const host = new DeviceModel(port);
  port.onDisconnect.addListener(() => host.close());
  port.onMessage.addListener((message: ModelRequest) => {
    switch (message.task) {
      case 'warm': void host.warm().catch(() => host.close()); break;
      case 'close': host.close(); break;
      case 'needs': void host.needs(message).catch(() => host.close()); break;
    }
  });
  window.addEventListener('pagehide', () => { host.close(); port.disconnect(); }, { once: true });
}
