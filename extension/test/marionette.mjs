// Local Marionette transport from the bleib passkey spike.
import { readFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

async function activePort(profile) {
  for (let i = 0; i < 60; i++) {
    try {
      return Number(await readFile(join(profile, 'MarionetteActivePort'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await delay(100);
    }
  }
  throw new Error('Firefox did not publish its test automation port.');
}

async function* packets(socket) {
  let buffer = Buffer.alloc(0);
  for await (const chunk of socket) {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.includes(58)) {
      const colon = buffer.indexOf(58);
      const end = colon + 1 + Number(buffer.subarray(0, colon).toString());
      if (end > buffer.length) break;
      yield JSON.parse(buffer.subarray(colon + 1, end).toString());
      buffer = buffer.subarray(end);
    }
  }
}

export async function marionette(profile) {
  const port = await activePort(profile);
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.setTimeout(8000, () => socket.destroy(new Error('Marionette timed out.')));
  const incoming = packets(socket);
  const { value: hello } = await incoming.next();
  if (hello?.marionetteProtocol !== 3) {
    socket.destroy();
    throw new Error('Expected Marionette protocol 3.');
  }
  let sequence = 0;
  return {
    close: () => socket.destroy(),
    async call(method, args = {}) {
      const body = JSON.stringify([0, ++sequence, method, args]);
      socket.write(`${Buffer.byteLength(body)}:${body}`);
      const { value: response } = await incoming.next();
      if (response?.[1] !== sequence) throw new Error(`Missing Marionette response for ${method}.`);
      if (response[2]) throw new Error(`${method}: ${response[2].message}`);
      return response[3];
    },
  };
}
