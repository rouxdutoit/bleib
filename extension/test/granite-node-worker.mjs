// Feed the packaged browser worker only its local assets. No provider, server or Node inference backend.
import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';

globalThis.location = new URL(workerData);
Object.defineProperty(location, 'origin', { value: 'file:///' });
globalThis.self = globalThis;
globalThis.postMessage = data => parentPort.postMessage(data);
globalThis.addEventListener = (name, fn) => parentPort.on(name, data => fn({ data }));
globalThis.fetch = async path => {
  const url = new URL(path);
  if (!url.href.startsWith(new URL('picker/granite/', location).href)) throw new Error('Unexpected request');
  return new Response(await readFile(url), { headers: { 'Content-Type': url.pathname.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } });
};
await import(location.href);
