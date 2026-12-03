/** Reveal whole characters on an even cadence without jumping ahead after a slow frame. */
export function typeText(target: HTMLElement, text: string, duration: number, done?: () => void): () => void {
  const letters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment)
    : Array.from(text);
  const interval = duration / Math.max(letters.length - 1, 1);
  let started: number | undefined;
  let visible = 0;
  let frame = requestAnimationFrame(function tick(now) {
    started ??= now;
    const length = interval > 0 && Number.isFinite(interval)
      ? Math.min(letters.length, visible + 2, 1 + Math.floor((now - started) / interval))
      : letters.length;
    if (length !== visible) {
      target.textContent = letters.slice(0, length).join('');
      visible = length;
    }
    if (length < letters.length) frame = requestAnimationFrame(tick);
    else done?.();
  });
  return () => cancelAnimationFrame(frame);
}
