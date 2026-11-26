import { endianness } from 'node:os';

export const mcpFrameLimit = 66_000;
const little = endianness() === 'LE';
const decoder = new TextDecoder('utf-8', { fatal: true });

export function encodeNativeFrame(value: unknown) {
  const body = Buffer.from(JSON.stringify(value));
  if (!body.length || body.length > mcpFrameLimit) throw new Error('Invalid frame size');
  const header = Buffer.alloc(4);
  if (little) header.writeUInt32LE(body.length);
  else header.writeUInt32BE(body.length);
  return Buffer.concat([header, body]);
}

// Keep a single bounded buffer even when the peer fragments a frame byte by byte.
export class NativeFrames {
  private buffer = Buffer.alloc(4);
  private used = 0;
  private header = true;

  push(chunk: Buffer, receive: (value: unknown) => void) {
    let offset = 0;
    while (offset < chunk.length) {
      const size = chunk.copy(this.buffer, this.used, offset);
      offset += size;
      this.used += size;
      if (this.used < this.buffer.length) continue;
      this.used = 0;
      if (this.header) {
        const length = little ? this.buffer.readUInt32LE() : this.buffer.readUInt32BE();
        if (!length || length > mcpFrameLimit) throw new Error('Invalid frame size');
        this.buffer = Buffer.alloc(length);
      } else {
        const value = JSON.parse(decoder.decode(this.buffer)) as unknown;
        this.buffer = Buffer.alloc(4);
        receive(value);
      }
      this.header = !this.header;
    }
  }

  finish() {
    if (!this.header || this.used) throw new Error('Incomplete native frame');
  }
}
