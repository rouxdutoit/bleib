import { firstPlayDelay } from './demo-player';

const minimumVisibility = .45;
const examples = document.querySelectorAll<HTMLElement>('[data-ownership-example]');

if (examples.length && 'IntersectionObserver' in window) {
  interface ExampleState {
    visible: boolean;
    handled: boolean;
    timer?: number;
  }

  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const states = new Map<Element, ExampleState>();
  for (const example of examples) states.set(example, { visible: false, handled: false });

  const cancelDwell = (state: ExampleState) => {
    if (state.timer === undefined) return;
    window.clearTimeout(state.timer);
    state.timer = undefined;
  };

  // Only the docs wallet uses this now; it plays once and has no Replay.
  const play = (example: Element) => {
    example.setAttribute('data-example-play', '');
    example.removeAttribute('data-example-waiting');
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
      play(example);
      observer.unobserve(example);
    }, firstPlayDelay);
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

  for (const example of states.keys()) observer.observe(example);
  syncAll();
  motion.addEventListener('change', syncAll);
  document.addEventListener('visibilitychange', syncAll);
}
