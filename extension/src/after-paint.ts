// L3: work that needs the draft right after an edit waits until the page has drawn that edit, so bleib never makes
// the page lay out in the middle of a keystroke. Every bleib step that reads or changes the draft calls `settle()`
// first, so the deferred work still runs in order and before anything that depends on it.
export function afterPaint(schedule: (run: () => void) => void = run => requestAnimationFrame(() => setTimeout(run, 0))) {
  let pending: (() => void)[] = [];
  let scheduled = false;
  const settle = () => {
    scheduled = false;
    const tasks = pending;
    pending = [];
    for (const task of tasks) task();
  };
  return {
    defer(task: () => void) {
      pending.push(task);
      if (!scheduled) { scheduled = true; schedule(settle); }
    },
    settle,
  };
}
