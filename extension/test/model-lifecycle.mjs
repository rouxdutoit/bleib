import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export async function waitFor(read, label, timeout = 10_000) {
  const deadline = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(25);
  } while (performance.now() < deadline);
  throw new Error(label);
}

// The fixture offscreen page and the fixture owner share only lifecycle events, never text or scores.
export async function instrumentHost(path) {
  function observe() {
    const channel = new BroadcastChannel('model-fixture');
    const record = (kind, fields = {}) => {
      channel.postMessage(kind);
      const events = JSON.parse(localStorage.getItem('modelEvents') ?? '[]');
      events.push({ kind, at: performance.timeOrigin + performance.now(), ...fields });
      localStorage.setItem('modelEvents', JSON.stringify(events));
    };
    const mode = localStorage.getItem('modelTestMode');
    // Gate only the ready notification after the real worker met its startup budget.
    // The test can now type, clear or send a cold draft deterministically.
    if (mode === 'hold-ready') {
      const connect = chrome.runtime.connect.bind(chrome.runtime);
      chrome.runtime.connect = options => {
        const port = connect(options);
        return { onMessage: port.onMessage, onDisconnect: port.onDisconnect, postMessage(data) {
          if (!data.ready) return port.postMessage(data);
          channel.onmessage = event => {
            if (event.data !== 'resume') return;
            channel.onmessage = null;
            port.postMessage(data);
            record('resumed');
          };
          record('held');
        } };
      };
    }
    if (mode === 'small') {
      Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 4 });
      record('small-device');
    }
    const RealWorker = Worker;
    window.Worker = class extends RealWorker {
      constructor(url, options) {
        const target = String(url).endsWith('/picker-worker.js');
        if (mode === 'missing') { record('unavailable'); throw new DOMException('Fixture asset unavailable', 'NetworkError'); }
        // A slow worker still starts and stays silent until the production deadline terminates it.
        const script = mode === 'slow' ? chrome.runtime.getURL('model-noop.js') : url;
        super(script, options);
        this.model = target;
        if (!target) return;
        record('start', { mode });
        this.addEventListener('message', ({ data }) => {
          if ('ready' in data) record(data.ready ? 'ready' : 'load-failed');
          else record('scored', { id: data.id, count: data.scores?.length });
        });
      }
      postMessage(message, ...args) {
        if (this.model) record('score', { id: message.id, mode: message.mode });
        return super.postMessage(message, ...args);
      }
      terminate() {
        if (this.model) record('stop');
        return super.terminate();
      }
    };
  }
  await writeFile(path, '(' + observe.toString() + ')();\n' + await readFile(path, 'utf8'));
}

export function modelEvents(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('modelEvents') ?? '[]'));
}

export async function modelEvent(page, kind, after = 0) {
  return waitFor(async () => (await modelEvents(page)).find(event => event.kind === kind && event.at > after),
    'Model never reported ' + kind);
}

async function pss(protocol) {
  const { processInfo } = await protocol.send('SystemInfo.getProcessInfo');
  const samples = await Promise.all(processInfo.map(async ({ id }) => {
    const stats = await readFile(`/proc/${id}/smaps_rollup`, 'utf8').catch(error => {
      if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error;
      return '';
    });
    return Number(/^Pss:\s+(\d+)/mu.exec(stats)?.[1] ?? 0);
  }));
  assert.ok(samples.some(value => value > 0));
  return samples.reduce((total, value) => total + value, 0) / 1024;
}

export async function measureWarmup(browser, page, activate) {
  const before = [];
  const samples = [];
  if (process.platform === 'linux') for (let index = 0; index < 3; index++) before.push(await pss(browser.protocol));
  let running = true;
  const sample = async () => {
    if (process.platform !== 'linux') return;
    while (running) {
      samples.push(await pss(browser.protocol));
      await delay(30);
    }
  };
  const sampling = sample();
  try {
    await activate();
    const start = await modelEvent(page, 'start');
    const ready = await modelEvent(page, 'ready', start.at);
    const warmMilliseconds = ready.at - start.at;
    assert.ok(warmMilliseconds < 4_000, `Granite took ${warmMilliseconds} ms to warm`);
    const peakPssMiB = samples.length ? Math.max(...samples) : null;
    const addedPeakPssMiB = peakPssMiB === null ? null : peakPssMiB - before.sort((a, b) => a - b)[1];
    return { warmMilliseconds, peakPssMiB, addedPeakPssMiB, readyAt: ready.at, samples: samples.length };
  } finally { running = false; await sampling; }
}
