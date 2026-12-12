import * as ort from 'onnxruntime-web/wasm';
import { openEncoder } from 'granite-encoder';
import { modelSlots } from '../../wallet/src/slots';
import type { ModelMode } from './model-messages';

declare const GRANITE_ENCODER_PATH: string;

const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], logSeverityLevel: 3 };

async function scoreHead(session: ort.InferenceSession, vector: Float32Array) {
  const input = new ort.Tensor('float32', vector, [1, vector.length]);
  try {
    const { scores } = await session.run({ embedding: input });
    if (!scores) throw new Error('The Granite head returned no scores.');
    try {
      if (!(scores.data instanceof Float32Array) || scores.data.length !== modelSlots.length) {
        throw new Error('The Granite head returned an unexpected shape.');
      }
      const values = scores.data;
      return modelSlots.map((slot, index) => ({ slot, score: values[index]! }));
    } finally { scores.dispose(); }
  } finally { input.dispose(); }
}

export async function openGranite(base: URL) {
  const asset = (name: string) => new URL(name, base).href;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = { wasm: asset('ort-wasm-simd-threaded.wasm'), mjs: asset('ort-wasm-simd-threaded.mjs') };
  ort.env.logLevel = 'error';
  const json = async (name: string) => {
    const response = await fetch(asset(name));
    if (!response.ok) throw new Error('A packaged Granite asset could not be loaded.');
    return response.json();
  };
  const encoder = await openEncoder(ort, { pooling: 'cls' }, 'dynamic', json, name =>
    asset(name === 'onnx/model_dynamic.onnx' ? GRANITE_ENCODER_PATH : name), 'wasm');
  const head = (mode: ModelMode) => ort.InferenceSession.create(asset(`${mode}-int8.onnx`), options);
  const request = await head('request');
  const save = await head('save');
  const heads = { request, save };
  return {
    ids: encoder.ids,
    encode: encoder.encode,
    async warm() {
      const vector = await encoder.encode('request', 'Plan a weekend in Lisbon');
      await scoreHead(request, vector);
      await scoreHead(save, vector);
    },
    async score(mode: ModelMode, text: string) {
      return scoreHead(heads[mode], await encoder.encode(mode, text));
    },
  };
}
