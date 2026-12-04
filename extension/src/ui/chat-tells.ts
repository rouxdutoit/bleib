import { element } from './elements';
import { duration } from './position';

// `speak` says each new tell once through the surface's mounted polite status (rule 7).
export function chatTells(label: string, signal: AbortSignal, badge: () => void, speak: (card: HTMLElement) => void) {
  const region = element('aside', '', 'surface chat-tells');
  region.setAttribute('aria-label', label);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0;
  let started = 0;
  // When the current tell appeared, so a tip folded into it is read inside the tell's own time.
  let shownAt = 0;
  let hovered = false;
  let focused = false;
  // A tip about the tell holds it until the tip goes (TipKit tips stay until answered).
  let held = 0;
  let generation = 0;
  let pending: { card: HTMLElement; merge?: string; keep?: boolean } | undefined;
  // A tell that keeps until it stops applying: the Added and Saved tells stay until Send or the next edit, and always
  // their Undo's full time first (real-site findings 17 and 23). `due` is that time spent; `edited`, an edit since.
  let keep = false;
  let due = false;
  let edited = false;
  const pause = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(0, remaining - (performance.now() - started));
  };
  const clear = () => {
    pause();
    region.replaceChildren();
    hovered = focused = keep = due = edited = false;
    held = 0;
    generation++;
    pending = undefined;
  };
  function discard(matches: (card: HTMLElement) => boolean) {
    if (pending && matches(pending.card)) pending = undefined;
    const current = region.firstElementChild;
    if (!(current instanceof HTMLElement) || !matches(current)) return false;
    const next = pending;
    clear();
    if (next) show(next.card, next.merge, next.keep);
    return true;
  }
  const resume = () => {
    if (hovered || focused || held || timer !== undefined || !region.firstChild) return;
    started = performance.now();
    timer = setTimeout(expire, remaining);
  };
  const expire = () => {
    timer = undefined;
    remaining = 0;
    if (keep && !edited) due = true;
    else clear();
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
    show(next.card, next.merge, next.keep);
  }, { signal });
  signal.addEventListener('abort', clear, { once: true });

  function show(card: HTMLElement, merge?: string, keepUntilEdit = false) {
    const previous = region.firstElementChild as HTMLElement | null;
    const list = merge === previous?.dataset.merge ? previous?.querySelector('.bleib-card-pills') : undefined;
    const incoming = card.querySelector('.bleib-card-pills');
    if (focused && !list) { pending = { card, merge, keep: keepUntilEdit }; return; }
    pause();
    due = edited = false;
    if (list && incoming && merge) {
      list.append(...incoming.children);
    } else {
      if (merge) card.dataset.merge = merge;
      // bleib's private frame is moved in before it shows here (private-ask-frame.ts); putting it in again would reload it.
      if (card.parentElement !== region || region.childElementCount !== 1) region.replaceChildren(card);
      focused = false;
      keep = keepUntilEdit;
      // The compact automatic disclosure keeps its exact details and Undo available for this draft. Send, lock,
      // withdrawal and route changes still clear the tell through the same lifecycle as a full Added card.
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

  // The person edited the draft: a kept tell no longer applies, and goes once its time is spent and nobody is on it.
  function draftEdited() {
    if (!keep) return;
    edited = true;
    if (due && !hovered && !focused && !held) clear();
  }

  return { region, show, clear, discard, hold, lengthen, draftEdited };
}
