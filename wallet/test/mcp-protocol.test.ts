import { endianness } from 'node:os';
import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { connectionCode, mcpEnvelope, mcpPacket, mcpRequest, openMcp, recipientId, sealMcp } from '../src/mcp-protocol.js';
import { encodeNativeFrame, mcpFrameLimit, NativeFrames } from '../src/native-frames.js';

it('accepts bounded task and proposal inputs and rejects broad requests and caller-supplied identities', () => {
  const ask = { purpose: 'Plan a dinner', kinds: ['preferences', 'health'], question: 'Any dietary constraints?' };
  expect(mcpRequest.safeParse({ action: 'ask', input: ask }).success).toBe(true);
  expect(mcpRequest.safeParse({ action: 'ask', input: { ...ask, kinds: ['preferences', 'health', 'work'] } }).success).toBe(false);
  expect(mcpRequest.safeParse({ action: 'ask', input: { ...ask, agent: 'Claude' } }).success).toBe(false);
  expect(mcpRequest.safeParse({ action: 'ask', input: { ...ask, purpose: '   ' } }).success).toBe(false);
  const proposal = { action: 'propose', input: { content: 'I like tea.', kind: 'preferences', reason: 'A new preference.' } };
  expect(mcpRequest.safeParse(proposal).success).toBe(true);
  expect(mcpRequest.safeParse({ ...proposal, input: { ...proposal.input, content: 'x'.repeat(8001) } }).success).toBe(false);
  const key = randomBytes(32).toString('base64url');
  expect(connectionCode.parse(`bleib:codex:${key}`)).toEqual(['bleib', 'codex', key]);
  expect(connectionCode.safeParse(`bleib:unknown:${key}`).success).toBe(false);
});

it('authenticates the key, recipient, direction, ciphertext and exact request nonce', async () => {
  const key = randomBytes(32).toString('base64url');
  const recipient = recipientId(key);
  const packet = { expires: Date.now() + 10_000, request: { action: 'status' } };
  const request = await sealMcp(packet, key, recipient);
  const envelope = mcpEnvelope.parse({ ...request, recipient });
  expect(mcpPacket.parse(await openMcp(envelope, key, recipient))).toEqual(packet);
  const response = await sealMcp({ state: 'ready' }, key, recipient, request.nonce);
  expect(await openMcp(response, key, recipient, request.nonce)).toEqual({ state: 'ready' });
  const changed = (request.data[0] === 'A' ? 'B' : 'A') + request.data.slice(1);
  await expect(openMcp({ ...request, data: changed }, key, recipient)).rejects.toThrow();
  await expect(openMcp(request, randomBytes(32).toString('base64url'), recipient)).rejects.toThrow();
  await expect(openMcp(request, key, '0'.repeat(64))).rejects.toThrow();
  await expect(openMcp(response, key, recipient)).rejects.toThrow();
  await expect(openMcp(response, key, recipient, response.nonce)).rejects.toThrow();
});

it('decodes fragmented and combined frames in native byte order', () => {
  const frames = [{ text: 'Grüner Tee 🍵' }, { state: 'locked' }, null];
  const bytes = Buffer.concat(frames.map(encodeNativeFrame));
  const parser = new NativeFrames();
  const seen: unknown[] = [];
  for (const byte of bytes) parser.push(Buffer.from([byte]), value => seen.push(value));
  parser.finish();
  expect(seen).toEqual(frames);
  const combined: unknown[] = [];
  parser.push(bytes, value => combined.push(value));
  expect(combined).toEqual(frames);
});

it('rejects truncated, invalid UTF-8 and oversized native frames', () => {
  const header = (size: number) => {
    const bytes = Buffer.alloc(4);
    if (endianness() === 'LE') bytes.writeUInt32LE(size);
    else bytes.writeUInt32BE(size);
    return bytes;
  };
  for (const input of [header(0), header(mcpFrameLimit + 1), Buffer.concat([header(1), Buffer.from([0xff])]),
    encodeNativeFrame(true).subarray(0, -1), Buffer.from([1]), Buffer.concat([header(1), Buffer.from('x')])]) {
    const parser = new NativeFrames();
    expect(() => { parser.push(input, () => {}); parser.finish(); }).toThrow();
  }
  expect(() => encodeNativeFrame('x'.repeat(mcpFrameLimit))).toThrow();
});

it('fuzzes 4096 deterministic malformed, mutated and fragmented native inputs', () => {
  let seed = 0xad51c9d;
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 16;
  }
  let rejected = 0;
  let valid = 0;
  for (let trial = 0; trial < 4096; trial++) {
    const fixture = { id: trial, text: 'Grüner Tee 🍵' };
    const bytes = trial % 4 === 0 ? Buffer.from(Array.from({ length: next() % 185 + 1 }, next)) : encodeNativeFrame(fixture);
    if (trial % 4 === 1) for (let i = 0; i < 3; i++) bytes[next() % bytes.length] = next();
    const input = trial % 4 === 2 ? bytes.subarray(0, next() % (bytes.length - 1) + 1) : bytes;
    const parser = new NativeFrames();
    const results: unknown[] = [];
    try {
      for (let offset = 0; offset < input.length;) {
        const length = next() % 17 + 1;
        parser.push(input.subarray(offset, offset + length), value => results.push(value));
        offset += length;
      }
      parser.finish();
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect(trial % 4).not.toBe(3);
      rejected++;
      continue;
    }
    expect(results.length).toBeLessThanOrEqual(input.length / 5);
    if (trial % 4 === 3) { expect(results).toEqual([fixture]); valid++; }
  }
  expect(rejected).toBeGreaterThan(2400);
  expect(valid).toBe(1024);
});
