import { noTimer } from './lock-settings';

// Lock Automatically holds even when nothing wakes the worker: an alarm at the deadline runs the lock check, as
// Bitwarden's vault timeout does (loop 4 security P1-1). Never and When the Browser Quits have no deadline, so no alarm.
export const lockAlarm = 'vault-lock';

export async function scheduleLock(expires: number) {
  if (!chrome.alarms) return;
  if (expires >= noTimer) await chrome.alarms.clear(lockAlarm);
  else await chrome.alarms.create(lockAlarm, { when: expires });
}

export async function cancelLock() {
  await chrome.alarms?.clear(lockAlarm);
}
