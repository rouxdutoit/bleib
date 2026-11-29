// Settings → Passkey & Passphrase → Lock Automatically, as Passwords' "Lock after" and Bitwarden's vault timeout.
// Timers count idle time: each real use on a bleib surface moves the deadline (vault-activity.ts).
export const lockChoices = ['1', '5', '10', '30', '60', '240', 'quit', 'never'] as const;
export type LockAfter = typeof lockChoices[number];
export type LockSettings = { after: LockAfter; withDevice: boolean };

// The founder's default is ten minutes, with the device lock on. Installs that never chose keep following the default,
// so the earlier fixed fifteen minutes moves to ten without a stored migration.
export const defaultLock: LockSettings = { after: '10', withDevice: true };

// Deadlines are stored as JSON, which has no Infinity: "no timer" is the largest exact number instead.
export const noTimer = Number.MAX_SAFE_INTEGER;

export function lockSettings(value: unknown): LockSettings {
  const stored = value && typeof value === 'object' ? value as Partial<LockSettings> : {};
  return {
    after: lockChoices.includes(stored.after as LockAfter) ? stored.after as LockAfter : defaultLock.after,
    withDevice: typeof stored.withDevice === 'boolean' ? stored.withDevice : defaultLock.withDevice,
  };
}

// The idle time a choice allows, or undefined when only quitting the browser (or nothing) locks.
export function idleLimit(after: LockAfter) {
  return after === 'quit' || after === 'never' ? undefined : Number(after) * 60_000;
}

export function lockDeadline(after: LockAfter, now: number) {
  const limit = idleLimit(after);
  return limit === undefined ? noTimer : now + limit;
}

// The Setup Check's Locking row: fine while something locks bleib without the person remembering to.
export function lockIsSafe(settings: LockSettings, deviceSignal: boolean) {
  return settings.after !== 'never' && settings.withDevice && deviceSignal;
}
