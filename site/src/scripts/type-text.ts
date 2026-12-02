/** Write at most once per frame and catch up when a frame is delayed. */
export function typeText(target: HTMLElement, text: string, duration: number, done?: () => void): () => void {
  const letters = Array.from(text);
  let started: number | undefined;
  let previousLength = 0;
  let frame = requestAnimationFrame(function tick(now) {
    started ??= now;
    const length = Math.min(letters.length, 1 + Math.floor((now - started) * letters.length / duration));
    if (length !== previousLength) {
      target.textContent = letters.slice(0, length).join('');
      previousLength = length;
    }
    if (length < letters.length) frame = requestAnimationFrame(tick);
    else done?.();
  });
  return () => cancelAnimationFrame(frame);
}
