/** Controls a MemoryComposer: typing, opening, and removing memories one by one or all at once. */
export interface MemoryComposer {
  /** The empty one-row pill with every memory restored. */
  rest(): void;
  /** Show this share (0 to 1) of the prompt, as if typed. */
  type(progress: number): void;
  open(): void;
  /** The finished state: prompt typed, every memory added. */
  settle(): void;
}

export function memoryComposer(root: HTMLElement): MemoryComposer | undefined {
  const composer = root.querySelector<HTMLElement>('.composer');
  const input = composer?.querySelector<HTMLElement>('.input');
  const clip = composer?.querySelector<HTMLElement>('.composer-context-clip');
  const typed = input?.querySelector<HTMLElement>('[data-type]');
  const count = root.querySelector<HTMLElement>('[data-memory-count]');
  const status = root.querySelector<HTMLElement>('[data-memory-status]');
  const prompt = typed?.dataset.type;
  if (!composer || !input || !clip || !typed || !count || !prompt) return undefined;

  const letters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(prompt), ({ segment }) => segment)
    : Array.from(prompt);
  const items = [...root.querySelectorAll<HTMLElement>('[data-memory]')];
  const shown = () => items.filter((item) => !item.hidden);
  const label = (n: number) => (n === 1 ? count.dataset.one : count.dataset.many?.replace('{n}', String(n))) ?? '';

  const render = () => {
    const n = shown().length;
    count.textContent = label(n);
    if (n === 0) composer.removeAttribute('data-open');
  };

  // Hold room for the open composer above its bottom edge. Measured only while every memory is there.
  // Sizes come from layout boxes, not scroll sizes, so the note's pop-in transform never counts. The input row is
  // a fixed flex item that never stretches, so its height is the same in every state.
  const space = clip.firstElementChild;
  const measure = () => {
    if (!space) return;
    const context = space.getBoundingClientRect().height;
    root.style.setProperty('--context-height', `${context}px`);
    // Hold room for the open composer with every memory, above its bottom edge.
    if (shown().length === items.length) {
      root.style.setProperty('--composer-room', `${Math.ceil(input.getBoundingClientRect().height + context)}px`);
    }
  };
  measure();
  if ('ResizeObserver' in window && space) {
    const sizes = new ResizeObserver(measure);
    sizes.observe(input);
    sizes.observe(space);
  }

  const restore = () => {
    for (const item of items) item.hidden = false;
    render();
  };

  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const one = target?.closest<HTMLElement>('[data-remove-memory]');
    const all = target?.closest<HTMLElement>('[data-remove-all]');
    if (!one && !all) return;
    const before = shown();
    const item = one?.closest<HTMLElement>('[data-memory]');
    const name = item?.querySelector('.memory-pill-label')?.textContent ?? '';
    if (all) for (const each of before) each.hidden = true;
    else if (item) item.hidden = true;
    render();
    const left = shown();
    if (status) {
      const n = left.length;
      const message = all || n === 0 ? status.dataset.all : n === 1 ? status.dataset.one : status.dataset.many;
      status.textContent = (message ?? '').replace('{name}', name).replace('{n}', String(n));
    }
    // Keep focus nearby: the next memory, else the previous one, else the demo itself.
    const index = item ? before.indexOf(item) : -1;
    const nextFocus = left.find((each) => before.indexOf(each) > index) ?? left.at(-1);
    const focusTarget = nextFocus?.querySelector<HTMLElement>('[data-remove-memory]')
      ?? root.closest<HTMLElement>('[data-demo-focus]');
    focusTarget?.focus({ preventScroll: true });
  });

  return {
    rest() {
      restore();
      typed.textContent = '';
      composer.removeAttribute('data-open');
    },
    type(progress) {
      const length = Math.round(Math.min(1, Math.max(0, progress)) * letters.length);
      const text = letters.slice(0, length).join('');
      if (typed.textContent !== text) typed.textContent = text;
    },
    open() {
      if (shown().length) composer.setAttribute('data-open', '');
    },
    settle() {
      restore();
      typed.textContent = prompt;
      composer.setAttribute('data-open', '');
    },
  };
}
