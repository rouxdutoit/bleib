import { element } from './elements';
import { duration } from './position';

// `speak` says each new tell once through the surface's mounted polite status (rule 7).
export function chatTells(label: string, signal: AbortSignal, badge: () => void, speak: (card: HTMLElement) => void) {
  const region = element('aside', '', 'surface chat-tells');
  region.setAttribute('aria-label', label);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0;
  let started = 0;
  // When the current tell appeared, so a tip folded into it is read inside the tell's own time (loop-1 P2-2).
  let shownAt = 0;
  let hovered = false;
  let focused = false;
  // A tip about the tell holds it until the tip goes (TipKit tips stay until answered).
  let held = 0;
  let generation = 0;
  let pending: { card: HTMLElement; merge?: string } | undefined;
  const pause = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(0, remaining - (performance.now() - started));
  };
  const clear = () => {
    pause();
    region.replaceChildren();
    hovered = focused = false;
    held = 0;
    generation++;
    pending = undefined;
  };
  const resume = () => {
    if (hovered || focused || held || timer !== undefined || !region.firstChild) return;
    started = performance.now();
    timer = setTimeout(clear, remaining);
  };
  region.addEventListener('pointerenter', () => { hovered = true; pause(); }, { signal });
  region.addEventListener('pointerleave', () => { hovered = false; resume(); }, { signal });
  region.addEventListener('focusin', () => { focused = true; pause(); }, { signal });
  region.addEventListener('focusout', event => {
    if (region.contains(event.relatedTarget as Node | null)) return;
    focused = false;
    if (!pending) { resume(); return; }
    const next = pending;
    pending = undefined;
    show(next.card, next.merge);
  }, { signal });
  signal.addEventListener('abort', clear, { once: true });

  function show(card: HTMLElement, merge?: string) {
    const previous = region.firstElementChild as HTMLElement | null;
    const list = merge === previous?.dataset.merge ? previous?.querySelector('.bleib-card-pills') : undefined;
    const incoming = card.querySelector('.bleib-card-pills');
    if (focused && !list) { pending = { card, merge }; return; }
    pause();
    if (list && incoming && merge) {
      list.append(...incoming.children);
    } else {
      if (merge) card.dataset.merge = merge;
      region.replaceChildren(card);
      focused = false;
      // Keep the guided step or the compact automatic disclosure available for its draft.
      held = card.matches('.automatic-add-notice') || card.querySelector('[data-next-step]') ? 1 : 0;
      generation++;
      shownAt = performance.now();
    }
    remaining = duration(region, '--notification-time');
    speak(list && incoming && merge ? previous! : card);
    resume();
    badge();
  }

  function hold() {
    held++;
    pause();
    const owner = generation;
    let released = false;
    return () => {
      if (released || owner !== generation) return;
      released = true;
      held = Math.max(0, held - 1);
      resume();
    };
  }

  // A tell carrying a tip stays the tip-bearing time in all, counted from when the tell appeared, never longer.
  function lengthen() {
    if (!region.firstChild) return;
    pause();
    remaining = Math.max(remaining, duration(region, '--notification-tip-time') - (performance.now() - shownAt));
    resume();
  }

  return { region, show, clear, hold, lengthen };
}
