import { pickerAbstains, type Picker } from '../../wallet/src/picker';
import { slots } from '../../wallet/src/slots';
import { sha256 } from '../../wallet/src/primitives';
import { deviceScores } from './model-client';

const dimensions = 8192;
const checksums = {
  request: '690ff7a97eef51c49b1d134489c318fac484db646f376325062dd7abb1742fc0',
  save: '3e701615ed0c9ec3b7aff9aae76c38247a2b76c18bd41d6d075b34add1da6a1c',
};

function bucket(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return (hash >>> 0) % dimensions;
}

function features(text: string) {
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const counts = new Map<number, number>();
  function add(word: string, weight: number) {
    const index = bucket(word);
    counts.set(index, (counts.get(index) ?? 0) + weight);
  }
  for (const [index, word] of words.entries()) {
    add(word, 3);
    if (index) add(words[index - 1] + ' ' + word, 2);
    const bounded = `^${word}$`;
    for (const width of [3, 4, 5]) {
      for (let offset = 0; offset <= bounded.length - width; offset++) add('~' + bounded.slice(offset, offset + width), 1);
    }
  }
  const norm = Math.sqrt([...counts.values()].reduce((sum, count) => sum + count ** 2, 0));
  return [...counts].map(([index, value]) => [index, Math.fround(value / norm)] as const);
}

function rounded(value: number) {
  return value % 1 === 0.5 ? 2 * Math.round(value / 2 - 0.25) : Math.round(value);
}

export function staticHead(bytes: ArrayBuffer) {
  const length = slots.length;
  if (bytes.byteLength !== length * (8 + dimensions)) throw new Error('Invalid classifier table');
  const data = new DataView(bytes);
  const weights = new Int8Array(bytes, length * 8);
  const scales = slots.map((_, index) => data.getFloat32(index * 4, true));
  const bias = slots.map((_, index) => data.getFloat32((length + index) * 4, true));
  return (text: string) => {
    if (!text.trim() || pickerAbstains(text)) return [];
    const values = features(text);
    if (!values.length) return [];
    const scale = Math.max(...values.map(([, value]) => value)) / 255;
    const totals = new Int32Array(length);
    for (const [feature, value] of values) {
      const count = rounded(value / scale);
      for (let index = 0; index < length; index++) totals[index]! += count * weights[feature * length + index]!;
    }
    return slots.map((slot, index) => ({ slot, score: 1 / (1 + Math.exp(-(bias[index]! + totals[index]! * scale * scales[index]!))) }))
      .sort((a, b) => b.score - a.score || a.slot.localeCompare(b.slot));
  };
}

async function load(mode: keyof typeof checksums) {
  const response = await fetch(chrome.runtime.getURL(`picker/${mode}-static.bin`));
  if (!response.ok) throw new Error('The bundled classifier could not be loaded');
  const bytes = await response.arrayBuffer();
  if (sha256(new Uint8Array(bytes)) !== checksums[mode]) throw new Error('The classifier could not be verified');
  return staticHead(bytes);
}

export async function openPicker(): Promise<Picker> {
  const needs = await load('request');
  let save: ReturnType<typeof load> | undefined;
  return {
    async needs(text) { return needs(text); },
    ...(GRANITE_ENABLED ? {
      async suggestions(text: string) {
        const scores = await deviceScores(text, 'request');
        if (scores) return { scores, floors: GRANITE_FLOORS };
      },
    } : {}),
    async memory(text) {
      if (GRANITE_ENABLED) {
        const scores = await deviceScores(text, 'save');
        if (scores) return scores;
      }
      save ??= load('save');
      return (await save)(text);
    },
  };
}
