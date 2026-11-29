// Real use keeps an unlocked bleib open. Only trusted keyboard and pointer input counts,
// so polling, timers and scripts on a provider page never extend the session.
export const activityInterval = 30_000;

export function activityReporter(report: () => Promise<unknown>, every = activityInterval) {
  let last = 0;
  return (event: Event) => {
    if (!event.isTrusted) return;
    const now = Date.now();
    if (now - last < every) return;
    last = now;
    void report().catch(() => {});
  };
}

export function watchActivity(target: EventTarget, report: () => Promise<unknown>, signal?: AbortSignal) {
  const note = activityReporter(report);
  for (const type of ['keydown', 'pointerdown']) target.addEventListener(type, note, { capture: true, passive: true, signal });
  return note;
}
