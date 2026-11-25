import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { openMiniLMEngine } from '../../wallet/src/minilm-engine';
import type { Language } from '../../wallet/src/slots';

const model = (name: string) => new URL(`picker/minilm/${name}`, location.href).href;
env.wasm.numThreads = 1;
env.wasm.proxy = false;
env.wasm.wasmPaths = { wasm: model('ort-wasm-simd-threaded.wasm'), mjs: model('ort-wasm-simd-threaded.mjs') };
env.logLevel = 'error';

async function asset(name: string) {
  const compressed = name === 'encoder.onnx';
  const response = await fetch(model(compressed ? name + '.gz' : name));
  if (!response.ok) throw new Error('Bundled model asset unavailable');
  if (!compressed) return new Uint8Array(await response.arrayBuffer());
  return new Uint8Array(await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

const ready = openMiniLMEngine({ InferenceSession, Tensor }, asset, { executionProviders: ['wasm'] }).then(async picker => {
  await picker.needs('Plan a weekend in Lisbon', 'en');
  return picker;
});
void ready.then(() => postMessage({ ready: true }), () => postMessage({ ready: false }));

globalThis.addEventListener('message', async (event: MessageEvent<{ id: number; draft: string; language: Language }>) => {
  const { id, draft, language } = event.data;
  try { postMessage({ id, scores: await (await ready).needs(draft, language) }); }
  catch { postMessage({ id }); }
});
