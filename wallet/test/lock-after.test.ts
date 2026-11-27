import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareKit } from '../src/store.js';
import { Wallet } from '../src/wallet.js';

// The browser's Lock Automatically choices (extension/src/lock-settings.ts): the browser keeps the idle deadline and
// the wallet locks exactly when the last deadline it was given passes. "When the browser quits" and "Never" give it
// the largest exact number instead of a time.
const noTimer = Number.MAX_SAFE_INTEGER;
const minute = 60_000;
const phrase = 'synthetic lock after wallet';
let root: string;
let wallet: Wallet | undefined;
let now = Date.parse('2026-11-28T10:00:00Z');

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bleib-lock-after-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit');
  const setup = await prepareKit(home, kit);
  await setup.confirm(/Confirmation word: (\S+)/u.exec(await readFile(kit, 'utf8'))![1]!, phrase);
  wallet = new Wallet(home, 'http://127.0.0.1', { idleMs: noTimer, absoluteMs: noTimer, now: () => now });
  await wallet.unlock(phrase);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await wallet?.lock();
  await rm(root, { recursive: true, force: true });
});

it.each([1, 5, 10, 30, 60, 240])('locks after %i idle minutes and not a moment before', async minutes => {
  await wallet!.extend(now + minutes * minute);
  now += minutes * minute - 1;
  expect(await wallet!.ownerStatus()).toEqual({ unlocked: true });
  // Real use moves the deadline on; the full span counts again from there.
  await wallet!.extend(now + minutes * minute);
  now += minutes * minute - 1;
  expect(await wallet!.ownerStatus()).toEqual({ unlocked: true });
  now += 2;
  expect(await wallet!.ownerStatus()).toEqual({ unlocked: false });
});

it('stays unlocked with no timer, and never arms a timer that would overflow and fire at once', async () => {
  const delays: number[] = [];
  const schedule = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void, delay?: number) => {
    delays.push(delay ?? 0);
    return schedule(callback, delay);
  }) as typeof setTimeout);
  await wallet!.extend(noTimer);
  now += 400 * 24 * 60 * minute;
  expect(await wallet!.ownerStatus()).toEqual({ unlocked: true });
  expect(delays.length).toBeGreaterThan(0);
  expect(Math.max(...delays)).toBeLessThanOrEqual(2 ** 31 - 1);
});

it('a shorter choice counts from the moment it is made', async () => {
  await wallet!.extend(noTimer);
  now += 3 * 60 * minute;
  await wallet!.extend(now + minute);
  now += minute + 1;
  expect(await wallet!.ownerStatus()).toEqual({ unlocked: false });
});
