import { readPolicy, writePolicy } from './lock-store';

// Chat Access consent, each AI's pause and the ask's exclusions decide where bleib joins a page and what it offers
// there. Content scripts share chrome.storage.local, so the deciding copy lives in the extension's own IndexedDB
// (lock-store), which no AI page can open, and only the extension reads it. storage.local keeps a mirror that open AI
// tabs listen to for live changes; the worker puts the mirror back whenever anything else rewrites it (loop 4
// security P2-4).
export const mirroredKey = (key: string) => key === 'providerTextConsentV1' || key === 'askPreferencesV1' || key.startsWith('muted:');

type Owned = { value: unknown };
const policyName = (key: string) => `mirror:${key}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// One change at a time, so adopting an old value never lands after a newer choice.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(run: () => Promise<T>) {
  const next = queue.then(run);
  queue = next.catch(() => {});
  return next;
}

// The first read after the update adopts what storage.local held before 0.9.9; after that only the owned copy counts.
async function owned(key: string): Promise<Owned> {
  const found = await readPolicy<Owned>(policyName(key));
  if (found) return found;
  const legacy = (await chrome.storage.local.get(key))[key];
  const adopted = { value: legacy ?? null };
  await writePolicy<Owned>(policyName(key), adopted);
  return adopted;
}

export async function readMirrored<T>(key: string) {
  return ((await serial(() => owned(key))).value ?? undefined) as T | undefined;
}

// `undefined` or `null` removes the setting.
export function writeMirrored(values: Record<string, unknown>) {
  return serial(() => write(values));
}

async function write(values: Record<string, unknown>) {
  const set: Record<string, unknown> = {};
  const remove: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    await writePolicy<Owned>(policyName(key), { value: value ?? null });
    if (value === undefined || value === null) remove.push(key);
    else set[key] = value;
  }
  if (Object.keys(set).length) await chrome.storage.local.set(set);
  if (remove.length) await chrome.storage.local.remove(remove);
}

// The same calls as a storage area, for code written against chrome.storage.local.
export const policyArea = {
  async get(keys: string | string[]) {
    const names = typeof keys === 'string' ? [keys] : keys;
    const found: Record<string, unknown> = {};
    for (const key of names) {
      const value = await readMirrored(key);
      if (value !== undefined) found[key] = value;
    }
    return found;
  },
  set: (values: Record<string, unknown>) => writeMirrored(values),
  remove: (keys: string | string[]) => writeMirrored(Object.fromEntries((typeof keys === 'string' ? [keys] : keys).map(key => [key, undefined]))),
};

// The worker's storage.onChanged: a mirrored key that no longer matches the owned copy was written by someone else,
// such as a compromised page renderer, and goes back to what the person chose.
export function restoreMirror(changes: Record<string, chrome.storage.StorageChange>) {
  return serial(() => restore(changes));
}

async function restore(changes: Record<string, chrome.storage.StorageChange>) {
  for (const [key, change] of Object.entries(changes)) {
    if (!mirroredKey(key)) continue;
    const { value } = await owned(key);
    if (same(value, change.newValue)) continue;
    if (value === null || value === undefined) await chrome.storage.local.remove(key);
    else await chrome.storage.local.set({ [key]: value });
  }
}

// Each start of the worker takes ownership of every mirrored key, so a later rewrite is never adopted.
export function adoptMirrored(keys: string[]) {
  return serial(async () => { for (const key of keys) await owned(key); });
}
