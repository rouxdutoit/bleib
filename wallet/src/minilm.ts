import { Tokenizer } from '@huggingface/tokenizers';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { slots } from './slots.js';
import type { Picker } from './picker.js';

const expand = promisify(gunzip);
const options: InferenceSession.SessionOptions = { executionProviders: ['cpu'], intraOpNumThreads: 1, interOpNumThreads: 1, logSeverityLevel: 3 };
const asset = (name: string) => new URL('../picker/' + name, import.meta.url);
const json = async (name: string) => JSON.parse(await readFile(asset(name), 'utf8'));

function tokensFor(tokenizer: Tokenizer, text: string) {
  const tokens = tokenizer.encode(text, { add_special_tokens: true }).ids.slice(0, 128);
  const shape = [1, tokens.length];
  return {
    input_ids: new Tensor('int64', BigInt64Array.from(tokens, BigInt), shape),
    attention_mask: new Tensor('int64', new BigInt64Array(tokens.length).fill(1n), shape),
    token_type_ids: new Tensor('int64', new BigInt64Array(tokens.length), shape),
    position_ids: new Tensor('int64', BigInt64Array.from(tokens.keys(), BigInt), shape),
  };
}

async function embedding(encoder: InferenceSession, tokenizer: Tokenizer, text: string) {
  const available = tokensFor(tokenizer, text);
  const inputs = Object.fromEntries(encoder.inputNames.map(name => [name, available[name as keyof typeof available]]));
  const output = (await encoder.run(inputs))[encoder.outputNames[0]!]!;
  try {
    const width = output.dims.at(-1);
    if (!(output.data instanceof Float32Array) || width !== 384) throw new Error('Invalid picker embedding.');
    const pooled = new Float64Array(width);
    for (let i = 0; i < output.data.length; i++) pooled[i % width]! += output.data[i]!;
    const norm = Math.hypot(...pooled);
    if (!Number.isFinite(norm) || !norm) throw new Error('Invalid picker embedding.');
    return new Tensor('float32', Float32Array.from(pooled, value => value / norm), [1, width]);
  } finally {
    output.dispose();
    for (const tensor of Object.values(available)) tensor.dispose();
  }
}

export async function openMiniLM(): Promise<Picker & { close(): Promise<void> }> {
  const [definition, config, graph] = await Promise.all([
    json('tokenizer.json'), json('tokenizer_config.json'), readFile(asset('encoder.onnx.gz')).then(buffer => expand(buffer)),
  ]);
  const tokenizer = new Tokenizer(definition, config);
  const opened: InferenceSession[] = [];
  const open = async (bytes: Uint8Array) => {
    const session = await InferenceSession.create(bytes, options);
    opened.push(session);
    return session;
  };
  const close = async () => { await Promise.all(opened.map(session => session.release())); };
  try {
    const encoder = await open(graph);
    const request = await open(await readFile(asset('request-int8.onnx')));
    const save = await open(await readFile(asset('save-int8.onnx')));
    const score = async (head: InferenceSession, text: string) => {
      const vector = await embedding(encoder, tokenizer, text);
      try {
        const { scores } = await head.run({ embedding: vector });
        if (!scores) throw new Error('Invalid picker scores.');
        try {
          const values = scores.data;
          if (!(values instanceof Float32Array) || values.length !== slots.length ||
              !values.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) throw new Error('Invalid picker scores.');
          return slots.map((slot, index) => ({ slot, score: values[index]! }))
            .sort((a, b) => b.score - a.score || a.slot.localeCompare(b.slot));
        } finally { scores.dispose(); }
      } finally { vector.dispose(); }
    };
    return { needs: draft => score(request, draft), memory: statement => score(save, statement), close };
  } catch (error) {
    await close();
    throw error;
  }
}
