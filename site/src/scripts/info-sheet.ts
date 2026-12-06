/**
 * Opens the homepage explainer sheets from their inline links only. A sheet takes a history entry, so Back closes it,
 * and a link to #sheet-… opens it directly. While one is open, <html data-sheet-open> pauses the demos.
 *
 * Motion follows the iOS zoom transition: a sheet grows out of the link that opened it as a blurred blob and settles
 * with a slight overshoot, and every way of closing it (close button, backdrop, Esc, Back, swipe down) shrinks it back
 * into that link before the dialog closes. Without a visible link it fades and scales slightly; with reduced motion it
 * only crossfades.
 */
export {};

const narrow = matchMedia('(width < 40rem)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sheets = new Map<string, HTMLDialogElement>();
for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[data-info-sheet]')) sheets.set(dialog.id, dialog);

let returnTo: HTMLElement | null = null;
// Opened by keyboard, focus returns with its ring. Opened by tap or click, it returns quietly (no ring, no underline).
let openedByKeyboard = false;
let pushed = false;

const announce = () => {
  const open = [...sheets.values()].some((dialog) => dialog.open);
  document.documentElement.toggleAttribute('data-sheet-open', open);
  document.dispatchEvent(new Event('bleib:sheet'));
};

// On phones the sheet sits on the bottom edge. If its content would not fit, data-sheet-tall caps it and the
// content scrolls.
const fitSheet = (dialog: HTMLDialogElement) => {
  dialog.removeAttribute('data-sheet-tall');
  const body = dialog.querySelector<HTMLElement>('.sheet-body');
  if (body && body.scrollHeight > body.clientHeight + 1) dialog.setAttribute('data-sheet-tall', '');
};
addEventListener('resize', () => { for (const dialog of sheets.values()) if (dialog.open) fitSheet(dialog); });

/* ---- Motion ---- */

// A damped spring sampled into a linear() easing; omega is in radians per animation duration.
const spring = (zeta: number, omega: number) => {
  const points: number[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    if (zeta >= 1) points.push(1 - Math.exp(-omega * t) * (1 + omega * t));
    else {
      const damped = omega * Math.sqrt(1 - zeta * zeta);
      points.push(1 - Math.exp(-zeta * omega * t) * (Math.cos(damped * t) + (zeta * omega / damped) * Math.sin(damped * t)));
    }
  }
  points[40] = 1;
  return `linear(${points.map((point) => +point.toFixed(4)).join(', ')})`;
};
const hasLinear = CSS.supports('transition-timing-function', 'linear(0, 1)');
// Size overshoots by about 3%; position settles without overshoot, so a phone sheet never lifts off the bottom edge.
const GROW = hasLinear ? spring(.75, 8.5) : 'cubic-bezier(.3, 1.3, .5, 1)';
const GLIDE = hasLinear ? spring(1, 8.5) : 'cubic-bezier(.2, .9, .3, 1)';
const SHRINK = 'cubic-bezier(.3, 0, .2, 1)';
const OPEN_MS = 360;
const CLOSE_MS = 200;
const FADE_MS = 150;
const BLUR = 12;

type Phase = 'opening' | 'open' | 'closing';
const phase = new Map<HTMLDialogElement, Phase>();
const running = new Map<HTMLDialogElement, Animation[]>();

const corners = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const;
interface Look { translate: string; scale: string; opacity: number; blur: number; radius: string[] }

const radii = (look: Look) => Object.fromEntries(corners.map((corner, i) => [corner, look.radius[i]]));
const blur = (px: number) => `blur(${+px.toFixed(2)}px)`;

// Where the sheet is right now, mid-animation or mid-drag included.
const lookNow = (dialog: HTMLDialogElement): Look => {
  const style = getComputedStyle(dialog);
  return {
    translate: style.translate === 'none' ? '0px 0px' : style.translate,
    scale: style.scale === 'none' ? '1 1' : style.scale,
    opacity: Number(style.opacity),
    blur: Number(/blur\(([\d.]+)px\)/.exec(style.filter)?.[1] ?? 0),
    radius: corners.map((corner) => style[corner]),
  };
};
const backdropNow = (dialog: HTMLDialogElement) => {
  const value = Number(getComputedStyle(dialog, '::backdrop').opacity);
  return Number.isFinite(value) ? value : 1;
};

// Stop every animation and inline offset, leaving the sheet at rest. Read lookNow first if it should carry on from here.
const settle = (dialog: HTMLDialogElement) => {
  for (const animation of running.get(dialog) ?? []) animation.cancel();
  running.delete(dialog);
  dialog.style.removeProperty('translate');
  dialog.style.removeProperty('--sheet-dim');
  if (!dialog.style.length) dialog.removeAttribute('style');
};

const play = (dialog: HTMLDialogElement, animations: Animation[], done: () => void) => {
  running.set(dialog, animations);
  animations[0].onfinish = () => { if (running.get(dialog) === animations) done(); };
};

const fadeBackdrop = (dialog: HTMLDialogElement, from: number, to: number, options: KeyframeAnimationOptions) => {
  try {
    return [dialog.animate([{ opacity: from }, { opacity: to }], { ...options, easing: 'ease-out', pseudoElement: '::backdrop' })];
  } catch {
    return []; // No animatable ::backdrop: it simply appears and disappears with the dialog.
  }
};

// The trigger's box, if it is still on screen to morph from or into.
const visibleBox = (element: HTMLElement | null) => {
  if (!element?.isConnected) return null;
  const box = element.getBoundingClientRect();
  if (!box.width || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return null;
  return box;
};

// The sheet shrunk onto the trigger: a pill a little larger than the link, blurred and transparent.
const blob = (rest: DOMRect, target: DOMRect): Look => {
  const width = target.width + 8;
  const height = target.height + 8;
  const sx = width / rest.width;
  const sy = height / rest.height;
  const dx = target.left + target.width / 2 - (rest.left + rest.width / 2);
  const dy = target.top + target.height / 2 - (rest.top + rest.height / 2);
  const r = Math.min(width, height) / 2;
  return {
    translate: `${dx}px ${dy}px`,
    scale: `${sx} ${sy}`,
    opacity: 0,
    blur: BLUR,
    radius: corners.map(() => `${r / sx}px ${r / sy}px`),
  };
};

const restLook = (dialog: HTMLDialogElement): Look => {
  const style = getComputedStyle(dialog);
  return { translate: '0px 0px', scale: '1 1', opacity: 1, blur: 0, radius: corners.map((corner) => style[corner]) };
};

// Grow from `from` (or the trigger, or a plain fade) to the sheet at rest.
// Without Web Animations the sheet opens and closes without motion rather than getting stuck.
const canAnimate = typeof Element.prototype.animate === 'function';

const animateIn = (dialog: HTMLDialogElement, from: Look | null, dim: number) => {
  if (!canAnimate) { phase.set(dialog, 'open'); return; }
  phase.set(dialog, 'opening');
  const rest = restLook(dialog);
  const target = from ? null : visibleBox(returnTo);
  const start = from ?? (target ? blob(dialog.getBoundingClientRect(), target) : null);
  let animations: Animation[];
  let duration = OPEN_MS;
  if (reduced.matches) {
    duration = FADE_MS;
    animations = [dialog.animate([{ opacity: from?.opacity ?? 0 }, { opacity: 1 }], { duration, easing: 'linear' })];
  } else if (start) {
    animations = [
      dialog.animate([{ scale: start.scale, ...radii(start) }, { scale: rest.scale, ...radii(rest) }], { duration, easing: GROW }),
      dialog.animate([{ translate: start.translate }, { translate: rest.translate }], { duration, easing: GLIDE }),
      // Visible almost at once, still blurred; it sharpens as it settles.
      dialog.animate([
        { opacity: start.opacity, filter: blur(start.blur) },
        { opacity: 1, offset: .3 },
        { filter: blur(start.blur * .6), offset: .5 },
        { opacity: 1, filter: blur(0) },
      ], { duration, easing: 'linear' }),
    ];
  } else {
    duration = 220;
    animations = [dialog.animate([{ opacity: 0, scale: .96 }, { opacity: 1, scale: 1 }], { duration, easing: 'cubic-bezier(.2, .8, .3, 1)' })];
  }
  animations.push(...fadeBackdrop(dialog, dim, 1, { duration: Math.min(duration, 300) }));
  play(dialog, animations, () => {
    settle(dialog);
    phase.set(dialog, 'open');
  });
};

const openSheet = (dialog: HTMLDialogElement, from: HTMLElement | null, push: boolean) => {
  const state = phase.get(dialog);
  if (state === 'closing' && dialog.open) {
    // Reopened while closing: turn around from wherever it is.
    const look = lookNow(dialog);
    const dim = backdropNow(dialog);
    settle(dialog);
    if (from) returnTo = from;
    animateIn(dialog, look, dim);
    return;
  }
  if (dialog.open) return;
  returnTo = from;
  dialog.showModal();
  fitSheet(dialog);
  if (push) {
    history.pushState({ sheet: dialog.id }, '', `#${dialog.id}`);
    pushed = true;
  }
  announce();
  animateIn(dialog, null, 0);
};

// Shrink back into the trigger from wherever the sheet is (resting, still opening, or released mid-drag), then close.
const closeSheet = (dialog: HTMLDialogElement, swiped = false) => {
  if (!dialog.open || phase.get(dialog) === 'closing') return;
  if (!canAnimate) { dialog.close(); return; }
  const look = lookNow(dialog);
  const dim = backdropNow(dialog);
  settle(dialog);
  phase.set(dialog, 'closing');
  const rest = dialog.getBoundingClientRect();
  const target = visibleBox(returnTo);
  const options: KeyframeAnimationOptions = { duration: CLOSE_MS, easing: SHRINK, fill: 'forwards' };
  let animations: Animation[];
  if (reduced.matches) {
    options.duration = FADE_MS;
    animations = [dialog.animate([{ translate: look.translate, opacity: look.opacity }, { translate: look.translate, opacity: 0 }], { ...options, easing: 'linear' })];
  } else if (target) {
    const end = blob(rest, target);
    animations = [
      dialog.animate([{ translate: look.translate, scale: look.scale, ...radii(look) }, { translate: end.translate, scale: end.scale, ...radii(end) }], options),
      dialog.animate([
        { opacity: look.opacity, filter: blur(look.blur) },
        { opacity: look.opacity * .85, offset: .4 },
        { opacity: 0, filter: blur(BLUR) },
      ], { ...options, easing: 'linear' }),
    ];
  } else if (swiped) {
    // Nothing to shrink into: carry on down off the screen.
    animations = [dialog.animate([{ translate: look.translate, opacity: look.opacity }, { translate: `0px ${rest.height}px`, opacity: look.opacity }], { ...options, easing: 'cubic-bezier(.4, 0, 1, 1)' })];
  } else {
    options.duration = 160;
    animations = [dialog.animate([{ translate: look.translate, scale: look.scale, opacity: look.opacity }, { translate: look.translate, scale: '.96', opacity: 0 }], { ...options, easing: 'ease-in' })];
  }
  animations.push(...fadeBackdrop(dialog, dim, 0, options));
  play(dialog, animations, () => dialog.close());
};

for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-sheet]')) {
  const dialog = sheets.get(`sheet-${link.dataset.sheet}`);
  if (!dialog) continue;
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', (event) => {
    // A modified click still opens the full page, in a new tab or window.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openedByKeyboard = event.detail === 0;
    openSheet(dialog, link, true);
  });
}

for (const dialog of sheets.values()) {
  dialog.querySelector('[data-sheet-close]')?.addEventListener('click', () => closeSheet(dialog));
  // A click on the dimmed backdrop lands on the dialog itself, outside its body.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) closeSheet(dialog); });
  // Esc: handled on keydown so it animates even when the browser would close the dialog without a cancelable event.
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    closeSheet(dialog);
  });
  dialog.addEventListener('cancel', (event) => {
    if (!event.cancelable) return;
    event.preventDefault();
    closeSheet(dialog);
  });
  dialog.addEventListener('close', () => {
    // Also reached when the browser closes the dialog itself, skipping the animation.
    settle(dialog);
    phase.delete(dialog);
    announce();
    if (pushed && history.state?.sheet === dialog.id) {
      pushed = false;
      history.back();
    } else if (location.hash === `#${dialog.id}`) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    if (returnTo && !openedByKeyboard) {
      // Browsers without the focusVisible option still draw no ring: the CSS reads this until focus leaves.
      const quiet = returnTo;
      quiet.setAttribute('data-focus-quiet', '');
      quiet.addEventListener('blur', () => quiet.removeAttribute('data-focus-quiet'), { once: true });
    }
    returnTo?.focus({ preventScroll: true, focusVisible: openedByKeyboard } as FocusOptions);
    returnTo = null;
    openedByKeyboard = false;
  });

  // On a phone, drag the sheet down by its handle or header: it follows the finger and the backdrop lightens.
  const grabs = dialog.querySelectorAll<HTMLElement>('[data-sheet-grab], .sheet-head');
  let start: number | undefined;
  let delta = 0;
  let started = 0;
  let height = 1;
  const follow = (offset: number) => {
    delta = offset;
    dialog.style.translate = `0 ${offset}px`;
    dialog.style.setProperty('--sheet-dim', String(Math.max(0, 1 - offset / height)));
  };
  for (const grab of grabs) {
    grab.addEventListener('pointerdown', (event) => {
      if (!narrow.matches || event.button !== 0 || (event.target as Element).closest('button')) return;
      const state = phase.get(dialog);
      if (state === 'closing') return;
      // Caught while springing back: carry on from where it is. Caught while opening: jump to rest first.
      const caught = state === 'open' && running.has(dialog) ? parseFloat(lookNow(dialog).translate.split(' ')[1] ?? '0') : 0;
      settle(dialog);
      phase.set(dialog, 'open');
      start = event.clientY - caught;
      started = performance.now();
      height = Math.max(1, dialog.offsetHeight);
      delta = 0;
      if (caught) follow(caught);
      grab.setPointerCapture(event.pointerId);
    });
    grab.addEventListener('pointermove', (event) => {
      if (start !== undefined) follow(Math.max(0, event.clientY - start));
    });
    const end = () => {
      if (start === undefined) return;
      start = undefined;
      const fast = delta / Math.max(1, performance.now() - started) > .5;
      if (delta > 96 || (fast && delta > 24)) return closeSheet(dialog, true);
      if (!delta) return settle(dialog);
      // Not far enough: spring back to rest.
      const look = lookNow(dialog);
      const dim = backdropNow(dialog);
      settle(dialog);
      if (reduced.matches) return;
      const options = { duration: 280, easing: GLIDE };
      play(dialog, [
        dialog.animate([{ translate: look.translate }, { translate: '0px 0px' }], options),
        ...fadeBackdrop(dialog, dim, 1, options),
      ], () => settle(dialog));
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }
}

addEventListener('popstate', () => {
  for (const dialog of sheets.values()) {
    if (!dialog.open) continue;
    pushed = false;
    closeSheet(dialog);
  }
  const direct = sheets.get(location.hash.slice(1));
  if (direct && history.state?.sheet === direct.id) openSheet(direct, null, false);
});

const direct = sheets.get(location.hash.slice(1));
// Opened from a direct link, focus stays where the page left it on close rather than jumping to an off-screen link.
if (direct) openSheet(direct, null, false);
