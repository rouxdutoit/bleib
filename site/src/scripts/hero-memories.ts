const MILLISECONDS_PER_PIXEL = 1000 / 12;

const stream = document.querySelector<HTMLElement>('[data-memory-stream]');
const track = stream?.querySelector<HTMLElement>('.memory-stream-track');

if (stream && track) void startStream(stream, track);

function fitBubbleBackgrounds(bubbles: HTMLElement[]) {
  const range = document.createRange();
  const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(bubbles[0]);
  const padding = parseFloat(paddingInlineStart) + parseFloat(paddingInlineEnd);
  const widths = bubbles.map((bubble) => {
    range.selectNodeContents(bubble);
    return Math.max(0, ...Array.from(range.getClientRects(), (line) => line.width));
  });
  // Fit the painted bubble without changing the box used to wrap the text.
  bubbles.forEach((bubble, index) => {
    bubble.style.setProperty('--memory-bubble-width', `${Math.ceil(widths[index] + padding)}px`);
  });
}

async function startStream(stream: HTMLElement, track: HTMLElement) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  let visible = false;
  let travel = 0;
  let animation: Animation | undefined;

  function sync() {
    if (!motion.matches) {
      animation?.cancel();
      animation = undefined;
      return;
    }
    if (!visible || document.hidden) {
      if (animation?.playState === 'running') animation.pause();
      return;
    }

    const distance = Math.max(0, track.offsetHeight - stream.clientHeight);
    if (!distance) return;
    if (!animation || travel !== distance) {
      // Keep the current position when a resize or font change alters the height of the list.
      const currentTime = Number(animation?.currentTime ?? 0);
      const duration = distance * MILLISECONDS_PER_PIXEL;
      animation?.cancel();
      animation = track.animate(
        [{ transform: 'translateY(0)' }, { transform: `translateY(${-distance}px)` }],
        { duration, fill: 'forwards' },
      );
      animation.currentTime = Math.min(currentTime, duration);
      travel = distance;
    } else if (animation.playState === 'paused') {
      animation.play();
    }
  }

  await document.fonts.ready;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(stream);

  const bubbles = [...track.querySelectorAll<HTMLElement>('.memory-stream-copy')];
  const refresh = () => {
    if (bubbles.length) fitBubbleBackgrounds(bubbles);
    sync();
  };
  if (bubbles.length) document.fonts.addEventListener('loadingdone', refresh);
  const resize = new ResizeObserver(refresh);
  resize.observe(stream);
  resize.observe(track);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
}
