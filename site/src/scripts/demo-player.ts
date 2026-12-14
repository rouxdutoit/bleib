/**
 * Plays a product demo once it has been in view for a moment, and again from the start on Replay.
 * Steps run on a clock that stops while an explainer sheet is open or the tab is hidden. With reduced motion,
 * or without IntersectionObserver, the demo shows its finished state and never moves.
 */
export const firstPlayDelay = 2500;
const visibilityThreshold = .3;

export interface Demo {
  /** Put the demo in its first frame. */
  reset(): void;
  /** Put the demo in its finished state. */
  settle(): void;
  /** Changes to make at each point in time, in milliseconds from the start. */
  steps: ReadonlyArray<readonly [number, () => void]>;
  /** Called every frame while playing, for counters. */
  tick?(elapsed: number): void;
  /** Total length; Replay becomes available once it has passed. */
  duration: number;
}

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const sheetOpen = () => document.documentElement.hasAttribute('data-sheet-open');

export function playDemo(root: HTMLElement, demo: Demo, target: Element = root) {
  let visible = false;
  let started = false;
  let playing = false;
  let dwell = 0;
  let frame = 0;
  let elapsed = 0;
  let last: number | undefined;
  let next = 0;

  const instant = (change: () => void) => {
    root.setAttribute('data-demo-instant', '');
    change();
    void root.offsetHeight;
    root.removeAttribute('data-demo-instant');
  };

  const held = () => document.hidden || sheetOpen();

  const finish = () => {
    playing = false;
    cancelAnimationFrame(frame);
    root.dispatchEvent(new Event('bleib:replay-ready', { bubbles: true }));
  };

  const tick = (now: number) => {
    if (held()) last = undefined;
    else {
      if (last !== undefined) elapsed += now - last;
      last = now;
      while (next < demo.steps.length && demo.steps[next][0] <= elapsed) demo.steps[next++][1]();
      demo.tick?.(Math.min(elapsed, demo.duration));
      if (elapsed >= demo.duration && next >= demo.steps.length) {
        finish();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };

  const play = () => {
    started = true;
    playing = true;
    elapsed = 0;
    next = 0;
    last = undefined;
    instant(demo.reset);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  };

  const sync = () => {
    if (motion.matches) {
      window.clearTimeout(dwell);
      dwell = 0;
      cancelAnimationFrame(frame);
      playing = false;
      started = true;
      instant(demo.settle);
      return;
    }
    if (started) return;
    if (!visible || held()) {
      window.clearTimeout(dwell);
      dwell = 0;
      return;
    }
    if (dwell) return;
    dwell = window.setTimeout(() => {
      dwell = 0;
      if (!started && visible && !held() && !motion.matches) play();
    }, firstPlayDelay);
  };

  if (motion.matches || !('IntersectionObserver' in window)) {
    demo.settle();
    motion.addEventListener('change', sync);
    return;
  }

  instant(demo.reset);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= visibilityThreshold;
    sync();
  }, { threshold: visibilityThreshold }).observe(target);
  root.addEventListener('bleib:replay', () => {
    if (playing || motion.matches) return;
    play();
  });
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('bleib:sheet', sync);
}
