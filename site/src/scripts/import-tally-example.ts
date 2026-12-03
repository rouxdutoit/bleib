const transferDuration = 930;
const transferInterval = 980;
const waitingAttribute = 'data-example-waiting';
const playAttribute = 'data-example-play';

if ('IntersectionObserver' in window) {
  for (const example of document.querySelectorAll<HTMLElement>('[data-import-tally]')) {
    setUpTally(example);
  }
}

function setUpTally(example: HTMLElement) {
  const wallet = example.querySelector<HTMLElement>('[data-import-wallet]');
  const sources = [...example.querySelectorAll<HTMLElement>('[data-import-source]')];
  if (!wallet || !sources.length) return;

  const counts = sources.map(source => Number(source.dataset.importSource));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const duration = counts.length * transferInterval;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let frame: number | undefined;
  let start: number | undefined;
  let prepared = false;
  let played = false;
  let readyToReplay = false;

  const reset = () => {
    sources.forEach((source, index) => renderCount(source, counts[index]));
    renderCount(wallet, 0);
  };

  const prepare = () => {
    if (prepared) return;
    prepared = true;
    reset();
  };

  const finish = () => {
    const completedPlayback = frame !== undefined;
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
    for (const source of sources) renderCount(source, 0);
    renderCount(wallet, total);
    observer.disconnect();
    if (completedPlayback) {
      readyToReplay = true;
      example.dispatchEvent(new Event('bleib:replay-ready', { bubbles: true }));
    }
  };

  const animate = (now: number) => {
    start ??= now;
    const elapsed = now - start;
    if (elapsed >= duration) {
      finish();
      return;
    }

    let imported = 0;
    sources.forEach((source, index) => {
      const count = counts[index];
      const moved = interpolateCount(count, elapsed - index * transferInterval, transferDuration);
      // The wallet gains exactly what each source has finished transferring.
      imported += moved;
      renderCount(source, count - moved);
    });
    renderCount(wallet, imported);
    frame = requestAnimationFrame(animate);
  };

  const play = () => {
    readyToReplay = false;
    start = undefined;
    frame = requestAnimationFrame(animate);
  };

  const sync = () => {
    if (example.hasAttribute(playAttribute)) {
      if (played) return;
      played = true;
      prepare();
      play();
    } else if (example.hasAttribute(waitingAttribute)) {
      prepare();
    } else if (prepared) {
      finish();
    }
  };

  const observer = new MutationObserver(sync);
  observer.observe(example, { attributeFilter: [waitingAttribute, playAttribute] });
  example.addEventListener('bleib:replay', () => {
    if (!readyToReplay || !motion.matches || document.hidden) return;
    reset();
    play();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && frame !== undefined) finish();
  });
  motion.addEventListener('change', () => {
    if (!motion.matches && frame !== undefined) finish();
  });
  sync();
}

function interpolateCount(count: number, elapsed: number, duration: number) {
  const progress = Math.min(1, Math.max(0, elapsed / duration));
  const eased = progress * progress * (3 - 2 * progress);
  return Math.round(count * eased);
}

function renderCount(element: HTMLElement, count: number) {
  const value = String(count);
  if (element.textContent !== value) element.textContent = value;
}
