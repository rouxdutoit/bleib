// Exercise the packaged offscreen script, Worker, WASM and service-worker client in Node.
// Only Chrome's transport and document lifecycle are simulated.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { build } from 'esbuild';
import { setTimeout as delay } from 'node:timers/promises';

const root = new URL('../dist/chrome/', import.meta.url);
const url = name => new URL(name, root).href;
function signal() {
  const handlers = [];
  return { addListener: fn => handlers.push(fn), emit: (...args) => handlers.forEach(fn => fn(...args)) };
}

export async function runtime() {
  const events = [];
  const record = (kind, fields) => events.push({ kind, at: performance.now(), ...fields });
  const changed = signal();
  const removed = signal();
  const updated = signal();
  let chats = [{ url: 'https://claude.ai/new' }];
  const connect = signal();
  const preference = 'bleib-smarter-suggestions-v2';
  const settings = { 'bleib-smarter-suggestions': false };
  let created = 0;
  let open = false;
  let mode;
  let modeCalls = 0;
  const wait = async (test, timeout = 4000) => {
    const until = performance.now() + timeout;
    while (!test()) {
      if (performance.now() > until) throw new Error(JSON.stringify(events.slice(-3)));
      await delay(10);
    }
  };
  globalThis.fetch = async path => {
    assert.ok(path.startsWith(url('picker/')));
    return new Response(await readFile(new URL(path)));
  };
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 });
  globalThis.Worker = class {
    constructor(path) {
      assert.equal(path, url('picker-worker.js'));
      if (mode === 'missing') throw new Error('Missing fixture worker');
      record('start');
      if (mode === 'slow') return;
      this.worker = new Worker(new URL('./granite-node-worker.mjs', import.meta.url), { workerData: path });
      this.worker.on('message', data => {
        record('ready' in data ? 'ready' : 'scores', data);
        this.onmessage({ data });
      });
    }
    addEventListener(type, fn) { this.worker?.on(type, fn); }
    postMessage(data) { this.worker.postMessage(data); }
    terminate() { record('stop'); void this.worker?.terminate(); }
  };
  globalThis.chrome = {
    tabs: { query: async () => chats, onRemoved: removed, onUpdated: updated },
    storage: { local: { get: async () => settings }, onChanged: changed },
    offscreen: {
      Reason: { WORKERS: 'WORKERS' },
      async createDocument(options) {
        assert.deepEqual(options.reasons, ['WORKERS']);
        assert.equal(options.url, 'model-host.html');
        assert.equal(open, false);
        open = true;
        modeCalls++;
        if (mode === 'disconnected') return;
        await import(url('model-host.js') + '?' + ++created);
      },
      async closeDocument() { open = false; },
    },
    runtime: {
      id: 'offline', ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
      getURL: url, getContexts: async () => open ? [{}] : [], onConnect: connect,
      connect({ name }) {
        const toHost = signal();
        const toClient = signal();
        const disconnected = signal();
        const send = event => data => {
          if (data.alive) record('heartbeat');
          queueMicrotask(() => event.emit(data));
        };
        queueMicrotask(() => connect.emit({ name, sender: { id: 'offline', url: url('model-host.html') },
          onMessage: toClient, postMessage: send(toHost), disconnect: () => disconnected.emit(), onDisconnect: signal() }));
        return { onMessage: toHost, postMessage: send(toClient), onDisconnect: disconnected };
      },
    },
  };
  const { operating } = JSON.parse(await readFile(new URL('picker/granite/operating.json', root)));
  const result = await build({ stdin: { contents: "export * from './src/model-draft'; export * from './src/model-tabs'; export * from './src/browser-picker'; export * from './src/model-client';", resolveDir: process.cwd() },
    define: { FIXTURE_ORIGIN: '""', FIXTURE_COPY_ONLY_IMPORT: '""', GRANITE_ENABLED: 'true', GRANITE_FLOORS: JSON.stringify(operating.floors) },
    bundle: true, format: 'esm', write: false });
  const api = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
  api.watchModelTabs(['https://claude.ai/*']);
  return { ...api, events,
    tabs(urls, closed = false) {
      chats = urls.map(url => ({ url }));
      if (closed) removed.emit(1);
      else updated.emit(1, { status: 'complete' });
    }, wait, open: () => open, attempts: () => modeCalls,
    simulate(value) {
      mode = value;
      Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: mode === 'small' ? 4 : 8 });
    },
    enable(value) {
      settings[preference] = value;
      changed.emit({ [preference]: { newValue: value } }, 'local');
    } };
}
