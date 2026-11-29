import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

let root: string;
let wallet: Wallet | undefined;
afterEach(async () => { await wallet?.lock(); await rm(root, { recursive: true, force: true }); });

it('stays unlocked while in use and locks after 15 minutes without use', async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-idle-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, 'synthetic idle lock wallet');
  let now = Date.parse('2026-11-27T10:00:00Z');
  const idle = 15 * 60_000;
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: idle, absoluteMs: idle, now: () => now });
  await wallet.unlock('synthetic idle lock wallet');
  for (let minute = 10; minute <= 60; minute += 10) {
    now += 10 * 60_000;
    await wallet.extend(now + idle);
    expect(await wallet.ownerStatus()).toEqual({ unlocked: true });
  }
  now += idle + 1;
  expect(await wallet.ownerStatus()).toEqual({ unlocked: false });
  await wallet.extend(now + idle);
  expect(await wallet.ownerStatus()).toEqual({ unlocked: false });
});
