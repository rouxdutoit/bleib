import { element, iconButton } from './elements';
import { sideChevron } from './icons';

export type ShelfLabels = { group: string; previous: string; next: string };
type Edge = 'start' | 'end';

// One horizontal row of counted pills, as the Music category strip and the App Store shelves on macOS:
// it scrolls with a trackpad, Shift-wheel or a plain wheel, fades only at an edge with more content, offers
// pointer-only chevrons at those edges on hover, and keeps one Tab stop with arrow keys between its pills.
export function pillShelf(labels: ShelfLabels) {
  const root = element('div', '', 'category-pill-region');
  const pills = element('div', '', 'category-pills');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', labels.group);
  const chevron = (edge: Edge) => {
    const control = iconButton(edge === 'start' ? labels.previous : labels.next, sideChevron('left'), () => page(edge));
    control.classList.add('shelf-chevron', 'shelf-' + edge);
    // The keyboard has the arrow keys; the chevrons are a pointer convenience and never take focus.
    control.tabIndex = -1;
    control.setAttribute('aria-hidden', 'true');
    control.addEventListener('mousedown', event => event.preventDefault());
    return control;
  };
  root.append(pills, chevron('start'), chevron('end'));
  let shownKey: string | undefined;
  // A new selection is kept in view while the shelf settles (fonts, width) until the person scrolls it themselves.
  let follow = false;

  const rtl = () => getComputedStyle(pills).direction === 'rtl';
  const controls = () => [...pills.querySelectorAll<HTMLButtonElement>(':scope > button')];
  const behavior = (): ScrollBehavior => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const padding = () => {
    const style = getComputedStyle(pills);
    return { left: parseFloat(style.scrollPaddingLeft) || 0, right: parseFloat(style.scrollPaddingRight) || 0 };
  };

  function update() {
    const overflow = pills.scrollWidth - pills.clientWidth;
    const fromStart = rtl() ? -pills.scrollLeft : pills.scrollLeft;
    root.classList.toggle('has-previous-pills', overflow > 1 && fromStart > 1);
    root.classList.toggle('has-more-pills', overflow > 1 && fromStart < overflow - 1);
    const selected = follow && pills.clientWidth ? controls().find(control => control.getAttribute('aria-pressed') === 'true') : undefined;
    if (selected) reveal(selected, 'auto');
  }

  // Scrolls only the shelf, never the window, so a pill comes fully clear of the edge fades.
  function reveal(pill: HTMLElement, how: ScrollBehavior = behavior()) {
    const frame = pills.getBoundingClientRect();
    const box = pill.getBoundingClientRect();
    const inset = padding();
    const delta = box.left < frame.left + inset.left ? box.left - frame.left - inset.left :
      box.right > frame.right - inset.right ? box.right - frame.right + inset.right : 0;
    if (delta) pills.scrollBy({ left: delta, behavior: how });
  }

  // A chevron pages by whole pills: the first one cut off at that edge becomes the first one shown.
  function page(edge: Edge) {
    const frame = pills.getBoundingClientRect();
    const inset = padding();
    const boxes = controls().map(control => control.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const towardsRight = (edge === 'end') !== rtl();
    const next = towardsRight ? boxes.find(box => box.right > frame.right - inset.right + 1) : [...boxes].reverse().find(box => box.left < frame.left + inset.left - 1);
    if (!next) return;
    const delta = towardsRight ? next.left - frame.left - inset.left : next.right - frame.right + inset.right;
    pills.scrollBy({ left: delta, behavior: behavior() });
  }

  // A mouse wheel has no sideways axis, so while the pointer is over the shelf a vertical turn moves it along;
  // at either end the wheel goes back to scrolling the list.
  pills.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const overflow = pills.scrollWidth - pills.clientWidth;
    if (overflow <= 1) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(pills).fontSize) :
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? pills.clientWidth : 1;
    const before = pills.scrollLeft;
    pills.scrollLeft += event.deltaY * unit * (rtl() ? -1 : 1);
    if (pills.scrollLeft !== before) event.preventDefault();
  }, { passive: false });

  pills.addEventListener('focusin', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    for (const option of controls()) option.tabIndex = option === event.target ? 0 : -1;
    reveal(event.target);
  });
  pills.addEventListener('keydown', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const all = controls();
    const index = all.indexOf(event.target);
    const forward = rtl() ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl() ? 'ArrowRight' : 'ArrowLeft';
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 :
      event.key === forward ? index + 1 : event.key === back ? index - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, next))]?.focus();
  });
  pills.addEventListener('scroll', update, { passive: true });
  for (const type of ['wheel', 'pointerdown', 'keydown'] as const) root.addEventListener(type, () => { follow = false; }, { capture: true, passive: true });
  const size = new ResizeObserver(update);
  size.observe(pills);

  // Replaces the pills, keeping one Tab stop on the selected pill and focus where it was; a new selection
  // scrolls into view once the shelf has its size.
  function show(items: HTMLButtonElement[], selectedKey: string) {
    const focused = controls().findIndex(item => item === document.activeElement);
    for (const item of controls()) size.unobserve(item);
    pills.replaceChildren(...items);
    for (const item of items) size.observe(item);
    const selected = items.find(item => item.getAttribute('aria-pressed') === 'true') ?? items[0];
    for (const item of items) item.tabIndex = item === selected ? 0 : -1;
    if (focused >= 0) items[Math.min(focused, items.length - 1)]?.focus();
    if (selectedKey !== shownKey) follow = true;
    shownKey = selectedKey;
    queueMicrotask(update);
  }

  return { root, pills, show, update };
}
