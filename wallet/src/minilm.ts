import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { openMiniLMEngine } from './minilm-engine.js';

const expand = promisify(gunzip);
const options: InferenceSession.SessionOptions = { executionProviders: ['cpu'], intraOpNumThreads: 1, interOpNumThreads: 1, logSeverityLevel: 3 };
const asset = (name: string) => new URL('../picker/' + name, import.meta.url);

export function openMiniLM() {
  const load = (name: string) => name === 'encoder.onnx'
    ? readFile(asset(name + '.gz')).then(buffer => expand(buffer))
    : readFile(asset(name));
  return openMiniLMEngine({ Tensor, InferenceSession }, load, options);
}
