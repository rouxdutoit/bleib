/**
 * Plays each scene's card morph once, when the scene comes into view: data-step="n" plus
 * cumulative classes s1..sn (see StoryVisual.astro, Hero.astro and Finale.astro).
 * A [data-type] element is typed out at step 1, and that step's gap starts once typing ends.
 * data-start sets the pause before step 1 and data-gaps="a,b,…" the pause after each step (ms): long enough
 * to read what is on screen (about 0.25 s a word), while each transition itself stays quick.
 * data-sv="hero" waits for the visitor's first scroll (the hero is usually in view on arrival), then plays once a
 * third of it is in view; choosing one of its tabs plays it at once. The hero is served finished, so it reads without JavaScript; an inline
 * script in Hero.astro puts it back to step 0 before the first paint when motion is allowed.
 * Each headline symbol ([data-fx]) plays its effect once, as it comes into view (StoryScene.astro).
 * With reduced motion the final state shows at once, and if reduced motion is turned on while a scene is playing,
 * every scene jumps to its final state.
 * A data-replay scene (the memory card) plays again each time it comes back into view, and it still plays with reduced
 * motion: each value then fades into its dots instead of scrambling.
 */
const START = 500;
const STEP = 900;

const GLYPHS = '-_/\\|<>~^*+=:;!?#%&@0123456789';
const CHAR_STEP_MS = 18;
const GLYPH_SWAP_MS = 42;
const GLYPH_SETTLE_MS = 200;
const DOT = '•';
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** fazit.dev's wordmark decode, run the other way: left to right, each character of el flickers through glyphs for
 *  200ms (a new one every 42ms, 18ms after the one before), then settles on a dot, as the value is stored encrypted.
 *  With data-dots every value ends on the same number of dots (the rest close up), so none gives away its length.
 *  Each character's space eases from its letter's width to the dot's, so the line closes up smoothly.
 *  With reduced motion the words crossfade into the dots in place instead. */
const scramble = (el: HTMLElement) => {
  const text = (el.dataset.text ??= el.textContent ?? '');
  const dots = Number(el.dataset.dots ?? [...text].length);
  if (motion.matches) {
    const words = Object.assign(document.createElement('span'), { textContent: text });
    const sealed = Object.assign(document.createElement('span'), { textContent: DOT.repeat(dots) });
    const pair = Object.assign(document.createElement('span'), { className: 'xf' });
    pair.append(words, sealed);
    el.replaceChildren(pair);
    const fade = { duration: 700, easing: 'ease-in-out', fill: 'forwards' } as const;
    words.animate({ opacity: [1, 0] }, fade);
    sealed.animate({ opacity: [0, 1] }, fade);
    window.setTimeout(() => { if (pair.parentElement === el) el.textContent = DOT.repeat(dots); }, 760);
    return;
  }
  requestAnimationFrame((start) => {
    const chars = [...text].map((char) => Object.assign(document.createElement('span'), { className: 'ch', textContent: char }));
    el.replaceChildren(...chars);
    let lastSwap = 0;
    const frame = (now: number) => {
      if (chars[0]?.parentElement !== el) return;
      const elapsed = now - start;
      const swap = now - lastSwap > GLYPH_SWAP_MS;
      if (swap) lastSwap = now;
      let done = 0;
      chars.forEach((span, index) => {
        const from = index * CHAR_STEP_MS;
        if (elapsed >= from + GLYPH_SETTLE_MS) {
          const settled = index < dots ? DOT : '';
          if (span.className !== 'ch done') {
            const width = span.getBoundingClientRect().width;
            span.className = 'ch done';
            span.textContent = settled;
            const next = span.getBoundingClientRect().width;
            span.animate({ width: [`${width}px`, `${next}px`] }, { duration: 140, easing: 'ease-out' });
          }
          done += 1;
        } else if (elapsed >= from && (swap || !span.classList.contains('sg'))) {
          span.className = 'ch sg';
          span.dataset.g = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      });
      if (done < chars.length) requestAnimationFrame(frame);
      else window.setTimeout(() => { if (chars[0]?.parentElement === el) el.textContent = DOT.repeat(dots); }, 160);
    };
    frame(start);
  });
};

/** The scramble run forwards: a sealed value's dots flicker through glyphs, left to right, and settle on its words, as a
 *  private detail is opened for one message. With reduced motion the dots crossfade into the words. */
const unscramble = (el: HTMLElement) => {
  const text = el.dataset.text ?? '';
  if (motion.matches) {
    el.textContent = text;
    el.animate({ opacity: [0, 1] }, { duration: 700, easing: 'ease-in-out' });
    return;
  }
  requestAnimationFrame((start) => {
    const chars = [...text];
    let lastSwap = 0;
    const frame = (now: number) => {
      if (el.dataset.open !== 'true') return;
      const elapsed = now - start;
      const swap = now - lastSwap > GLYPH_SWAP_MS;
      if (swap) lastSwap = now;
      let done = 0;
      const shown = chars.map((char, index) => {
        const from = index * CHAR_STEP_MS;
        if (elapsed >= from + GLYPH_SETTLE_MS || char === ' ') { done += 1; return char; }
        return elapsed >= from ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : DOT;
      });
      if (swap || done === chars.length) el.textContent = shown.join('');
      if (done < chars.length) requestAnimationFrame(frame);
    };
    frame(start);
  });
};

const setStep = (sv: HTMLElement, n: number) => {
  sv.dataset.step = String(n);
  for (let k = 1; k <= 3; k++) sv.classList.toggle(`s${k}`, k <= n);
  sv.querySelectorAll<HTMLElement>('[data-scramble-at]').forEach((el) => {
    if (Number(el.dataset.scrambleAt) <= n) {
      if (el.dataset.sealed !== 'true') { el.dataset.sealed = 'true'; scramble(el); }
    } else if (el.dataset.text !== undefined) { el.dataset.sealed = 'false'; el.textContent = el.dataset.text; }
  });
  sv.querySelectorAll<HTMLElement>('[data-unscramble-at]').forEach((el) => {
    if (Number(el.dataset.unscrambleAt) <= n) {
      if (el.dataset.open !== 'true') { el.dataset.open = 'true'; unscramble(el); }
    } else if (el.dataset.open === 'true') { el.dataset.open = 'false'; el.textContent = DOT.repeat(6); }
  });
};

const timers = new WeakMap<HTMLElement, number[]>();
/** Scenes that have started playing, so a change to reduced motion can finish them. */
const started = new Set<HTMLElement>();
const replays = (sv: HTMLElement) => sv.dataset.replay !== undefined;
const later = (sv: HTMLElement, fn: () => void, ms: number) => timers.get(sv)?.push(window.setTimeout(fn, ms));

/** Types el's data-type text from `at` ms, with the rhythm of rouxdutoit.com; returns when it ends. */
const type = (sv: HTMLElement, el: HTMLElement, at: number): number => {
  const glyphs = [...(el.dataset.type ?? '')];
  el.textContent = '';
  let t = at;
  glyphs.forEach((_, i) => {
    t += 16 + ((i * 7) % 15) + (/[.,]/.test(glyphs[i - 1] ?? '') ? 35 : 0);
    const text = glyphs.slice(0, i + 1).join('');
    later(sv, () => (el.textContent = text), t);
  });
  return t;
};

/** Puts a scene back to its start and cancels anything still scheduled. */
export function reset(sv: HTMLElement): void {
  timers.get(sv)?.forEach((id) => window.clearTimeout(id));
  timers.set(sv, []);
  setStep(sv, 0);
}

/** Shows a scene in its final state at once and cancels anything still scheduled. */
function finish(sv: HTMLElement): void {
  reset(sv);
  sv.querySelectorAll<HTMLElement>('[data-type]').forEach((el) => (el.textContent = el.dataset.type ?? ''));
  setStep(sv, Number(sv.dataset.steps ?? '0'));
}

/** Plays a scene from the start (or shows it finished, with reduced motion). */
export function play(sv: HTMLElement): void {
  started.add(sv);
  if (motion.matches && !replays(sv)) {
    finish(sv);
    return;
  }
  reset(sv);
  const steps = Number(sv.dataset.steps ?? '0');
  const interval = Number(sv.dataset.interval ?? STEP);
  const gaps = (sv.dataset.gaps ?? '').split(',').map(Number);
  const typer = sv.querySelector<HTMLElement>('[data-type]');
  let at = Number(sv.dataset.start ?? START);
  for (let k = 1; k <= steps; k++) {
    later(sv, () => setStep(sv, k), at);
    if (k === 1 && typer) at = type(sv, typer, at) + (gaps[0] || 300);
    else at += gaps[k - 1] || interval;
  }
}

// Reduced motion turned on mid-sequence: every scene that has started jumps to its end, and symbols stop where they end.
motion.addEventListener('change', () => {
  if (!motion.matches) return;
  started.forEach((sv) => { if (!replays(sv)) finish(sv); });
  document.querySelectorAll<HTMLElement>('[data-fx]').forEach((el) => el.classList.add('on'));
});

/** Plays every [data-sv] scene once, when it comes into view (the hero, data-sv="hero", after the first scroll);
 *  a data-replay scene goes back to its start once it is out of view and plays again when it comes back. */
export function initStory(): void {
  const all = [...document.querySelectorAll<HTMLElement>('[data-sv]')];
  const scenes = all.filter((sv) => !replays(sv));
  const symbols = document.querySelectorAll<HTMLElement>('[data-fx]');
  const live = new Set<HTMLElement>();
  const again = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      const sv = e.target as HTMLElement;
      if (e.intersectionRatio >= 0.6 && !live.has(sv)) { live.add(sv); play(sv); }
      else if (!e.isIntersecting && live.has(sv)) { live.delete(sv); started.delete(sv); reset(sv); }
    }),
    { threshold: [0, 0.6] },
  );
  all.filter(replays).forEach((sv) => again.observe(sv));
  if (motion.matches) {
    scenes.forEach(play);
    symbols.forEach((el) => el.classList.add('on'));
    return;
  }
  const seen = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('on');
      seen.unobserve(e.target);
    }),
    { rootMargin: '0px 0px -12% 0px', threshold: 1 },
  );
  symbols.forEach((el) => seen.observe(el));
  const onView = (threshold: number) => new IntersectionObserver(
    (entries, io) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const sv = e.target as HTMLElement;
        io.unobserve(sv);
        if (!started.has(sv)) play(sv);
      }
    },
    { threshold },
  );
  const io = onView(0.6);
  const hero = onView(0.33);
  scenes.forEach((sv) => {
    if (sv.dataset.sv !== 'hero') return io.observe(sv);
    // The hero waits for the first scroll, so it plays while the visitor is looking, not before.
    if (window.scrollY > 0) return hero.observe(sv);
    window.addEventListener('scroll', () => hero.observe(sv), { once: true, passive: true });
  });
}
