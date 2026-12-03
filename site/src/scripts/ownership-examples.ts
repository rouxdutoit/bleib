const minimumVisibility = .45;
export const exampleReadingTime = 3500;
const examples = document.querySelectorAll<HTMLElement>('[data-ownership-example]');

if (examples.length && 'IntersectionObserver' in window) {
  interface ExampleState {
    visible: boolean;
    handled: boolean;
    timer?: number;
    playback?: number;
  }

  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const states = new Map<Element, ExampleState>();
  for (const example of examples) states.set(example, { visible: false, handled: false });

  const cancelDwell = (state: ExampleState) => {
    if (state.timer === undefined) return;
    window.clearTimeout(state.timer);
    state.timer = undefined;
  };

  const hasCssReplay = (example: Element) => Boolean(example.closest('[data-feature-replay]'))
    && !example.hasAttribute('data-import-tally');

  const announceReplayReady = (example: Element) => {
    example.dispatchEvent(new Event('bleib:replay-ready', { bubbles: true }));
  };

  const play = (example: Element, state: ExampleState) => {
    example.setAttribute('data-example-play', '');
    example.removeAttribute('data-example-waiting');
    if (!hasCssReplay(example)) return;

    const playback = (state.playback ?? 0) + 1;
    state.playback = playback;
    const finiteAnimations = example.getAnimations({ subtree: true }).filter((animation) =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime));
    void Promise.allSettled(finiteAnimations.map((animation) => animation.finished)).then(() => {
      if (state.playback === playback && motion.matches) announceReplayReady(example);
    });
  };

  const syncPlayback = (example: Element, state: ExampleState) => {
    if (!motion.matches) {
      cancelDwell(state);
      state.handled = true;
      example.removeAttribute('data-example-waiting');
      example.removeAttribute('data-example-play');
      observer.unobserve(example);
      return;
    }

    if (state.handled) {
      if (document.hidden) example.removeAttribute('data-example-play');
      return;
    }

    example.setAttribute('data-example-waiting', '');
    if (!state.visible || document.hidden) {
      cancelDwell(state);
      return;
    }

    if (state.timer !== undefined) return;
    state.timer = window.setTimeout(() => {
      state.timer = undefined;
      if (state.handled || !state.visible || document.hidden || !motion.matches) return;
      state.handled = true;
      play(example, state);
      observer.unobserve(example);
    }, exampleReadingTime);
  };

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      const state = states.get(target);
      if (!state) continue;
      state.visible = isIntersecting && intersectionRatio >= minimumVisibility;
      syncPlayback(target, state);
    }
  }, { threshold: minimumVisibility });

  const syncAll = () => {
    for (const [example, state] of states) syncPlayback(example, state);
  };

  for (const [example, state] of states) {
    observer.observe(example);
    if (!hasCssReplay(example)) continue;
    example.addEventListener('bleib:replay', () => {
      if (!motion.matches) return;
      example.removeAttribute('data-example-play');
      // Flush the old animation before applying the same keyframes again.
      example.getAnimations({ subtree: true });
      play(example, state);
    });
  }
  syncAll();
  motion.addEventListener('change', syncAll);
  document.addEventListener('visibilitychange', syncAll);
}
