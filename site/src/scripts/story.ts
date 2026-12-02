/** Play the changes in each card once when it comes into view. The authored HTML shows the final state. */
const FALLBACK_START = 500;
const FALLBACK_HOLD = 900;

function setStep(scene: HTMLElement, step: number): void {
  scene.dataset.step = String(step);
  for (let k = 1; k <= Number(scene.dataset.steps); k++) scene.classList.toggle(`s${k}`, k <= step);
}

function play(scene: HTMLElement): number[] {
  const timers: number[] = [];
  const schedule = (callback: () => void, delay: number) => timers.push(window.setTimeout(callback, delay));
  const holds = scene.dataset.gaps?.split(',').map(Number) ?? [];
  const message = scene.querySelector<HTMLElement>('[data-type]');
  let at = Number(scene.dataset.start ?? FALLBACK_START);

  for (let step = 1; step <= Number(scene.dataset.steps); step++) {
    schedule(() => setStep(scene, step), at);
    if (step === 1 && message) {
      const letters = [...(message.dataset.type ?? '')];
      letters.forEach((_, i) => {
        at += 16 + ((i * 7) % 15) + (/[.,]/.test(letters[i - 1] ?? '') ? 35 : 0);
        const prefix = letters.slice(0, i + 1).join('');
        schedule(() => { message.textContent = prefix; }, at);
      });
    }
    at += holds[step - 1] || FALLBACK_HOLD;
  }
  return timers;
}

export function initStory(): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || !('IntersectionObserver' in window)) return;

  const scenes = [...document.querySelectorAll<HTMLElement>('[data-sv]')];
  const symbols = document.querySelectorAll<HTMLElement>('[data-fx]');
  const running = new Map<HTMLElement, number[]>();
  const cards = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (entry.intersectionRatio < 0.15) continue;
      const scene = entry.target as HTMLElement;
      observer.unobserve(scene);
      running.set(scene, play(scene));
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.15 });
  const icons = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('on');
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 1 });

  for (const scene of scenes) {
    scene.classList.add('measuring', 'motion-ready');
    setStep(scene, 0);
    const message = scene.querySelector<HTMLElement>('[data-type]');
    if (message) message.textContent = '';
  }
  // Commit the starting states together before restoring their transitions.
  void document.body.offsetHeight;
  for (const scene of scenes) {
    scene.classList.remove('measuring');
    cards.observe(scene);
  }
  symbols.forEach((symbol) => icons.observe(symbol));

  motion.addEventListener('change', () => {
    if (!motion.matches) return;
    cards.disconnect();
    icons.disconnect();
    for (const scene of scenes) {
      running.get(scene)?.forEach((timer) => window.clearTimeout(timer));
      scene.classList.remove('motion-ready');
      setStep(scene, Number(scene.dataset.steps));
      const message = scene.querySelector<HTMLElement>('[data-type]');
      if (message) message.textContent = message.dataset.type ?? '';
    }
    running.clear();
  });
}
