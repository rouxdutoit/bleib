import { button, element, iconButton } from './elements';
import { closeGlyph, materialSymbol } from './icons';
import { anchoredPopover } from './popover';

// A TipKit-style engine: tips teach a feature at the moment it becomes useful.
// Rules read a local event log, at most one tip shows at a time, each tip shows
// once, and doing the thing a tip teaches retires it.

export type TipSurface = 'library' | 'review' | 'activity' | 'settings' | 'popup' | 'chat';
export type TipRule = {
  id: string;
  surface: TipSurface;
  // Every event must have happened at least this many times.
  after?: Record<string, number>;
  // Any of these events retires the tip for good: the person already did the thing.
  invalidatedBy?: string[];
  maxDisplays?: number;
  // Tips on one surface keep this gap after the previous tip there was shown.
  cooldown?: number;
  // A reminder paced elsewhere can come back after its ×; every other tip stays closed.
  reminder?: boolean;
};
export type TipState = {
  events: Record<string, number>;
  displays: Record<string, number>;
  closed: string[];
  lastShown: Partial<Record<TipSurface, number>>;
};
export type TipStore = { read(): Promise<TipState>; write(state: TipState): Promise<void> };

export const day = 24 * 60 * 60 * 1000;
const storeKey = 'bleibTipsV1';
export const emptyTipState = (): TipState => ({ events: {}, displays: {}, closed: [], lastShown: {} });

export function tipEligible(rule: TipRule, state: TipState, now: number, parameters: Record<string, boolean> = {}) {
  if (state.closed.includes(rule.id) || (state.displays[rule.id] ?? 0) >= (rule.maxDisplays ?? 1)) return false;
  if (rule.invalidatedBy?.some(event => (state.events[event] ?? 0) > 0)) return false;
  if (Object.entries(rule.after ?? {}).some(([event, count]) => (state.events[event] ?? 0) < count)) return false;
  if (parameters[rule.id] === false) return false;
  const last = state.lastShown[rule.surface];
  return last === undefined || now - last >= (rule.cooldown ?? day);
}

// The first eligible rule wins, so callers list tips in priority order.
export function nextTip(rules: TipRule[], state: TipState, surface: TipSurface, now: number, parameters: Record<string, boolean> = {}) {
  return rules.find(rule => rule.surface === surface && tipEligible(rule, state, now, parameters));
}

export function storageTipStore(): TipStore {
  const area = typeof chrome !== 'undefined' ? chrome.storage?.local : undefined;
  if (area) return {
    async read() { return { ...emptyTipState(), ...((await area.get(storeKey))[storeKey] as TipState | undefined) }; },
    async write(state) { await area.set({ [storeKey]: state }); },
  };
  return {
    async read() {
      try { return { ...emptyTipState(), ...JSON.parse(localStorage.getItem(storeKey) ?? '{}') as TipState }; }
      catch { return emptyTipState(); }
    },
    async write(state) { localStorage.setItem(storeKey, JSON.stringify(state)); },
  };
}

let store: TipStore | undefined;
let queue: Promise<unknown> = Promise.resolve();
let visible: { rule: TipRule; node: HTMLElement; close(): void } | undefined;
const tipStore = () => store ??= storageTipStore();

// Serialized so two surfaces in one document never interleave a read and a write.
function update<T>(change: (state: TipState) => T) {
  const next = queue.then(async () => {
    const state = await tipStore().read();
    const result = change(state);
    await tipStore().write(state);
    return result;
  });
  queue = next.catch(() => {});
  return next;
}

export function useTipStore(next: TipStore) {
  store = next;
  visible = undefined;
}

export function recordTipEvent(name: string) {
  return update(state => { state.events[name] = (state.events[name] ?? 0) + 1; }).catch(() => {});
}

export async function resetTips() {
  visible?.close();
  await update(state => Object.assign(state, emptyTipState()));
}

export type TipContent = { title: string; message: string; action?: { label: string; run(): void | Promise<void> }; close: string };

function tipView(rule: TipRule, content: TipContent, finish: (closed: boolean) => void) {
  const root = element('aside', '', 'guidance-tip');
  root.dataset.ui = 'tip';
  root.dataset.tip = rule.id;
  root.setAttribute('aria-label', content.title);
  const dismiss = iconButton(content.close, closeGlyph(), () => finish(true));
  dismiss.classList.add('plain', 'tip-dismiss');
  root.append(materialSymbol('lightbulb'), element('h2', content.title), dismiss, element('p', content.message));
  if (content.action) {
    const { label, run } = content.action;
    const control = button(label, async () => { finish(false); await run(); });
    control.classList.add('plain', 'quiet-action');
    root.append(control);
  }
  return root;
}

// Inline tips mount where the caller puts them; popover tips point at the control they teach. A popover tip
// can name an inline place too, which it uses at compact widths, where a popover would cover what you need.
export type TipPresentation = { mount(node: HTMLElement): void } | { anchor: HTMLElement; compact?(node: HTMLElement): void };
const compactWidth = '(max-width: 44.99em)';

// Shows the tip if its rules allow and no other tip is up. Resolves to the
// mounted node, or undefined when nothing shows.
export async function showTip(rules: TipRule[], surface: TipSurface, contents: Record<string, TipContent>,
  presentation: TipPresentation | ((id: string) => TipPresentation | undefined), parameters: Record<string, boolean> = {}) {
  // A tip whose surface went away no longer blocks the next one.
  if (visible && !visible.node.isConnected) visible = undefined;
  if (visible) return;
  const rule = await update(state => {
    const found = nextTip(rules, state, surface, Date.now(), parameters);
    if (!found || visible) return undefined;
    state.displays[found.id] = (state.displays[found.id] ?? 0) + 1;
    state.lastShown[surface] = Date.now();
    return found;
  }).catch(() => undefined);
  const content = rule && contents[rule.id];
  const chosen = rule && (typeof presentation === 'function' ? presentation(rule.id) : presentation);
  const place = chosen && 'anchor' in chosen && chosen.compact && matchMedia(compactWidth).matches ? { mount: chosen.compact } : chosen;
  if (!rule || !content || !place || visible) return;
  const popover = 'anchor' in place ? anchoredPopover('tip-popover', 'dialog', content.title) : undefined;
  const finish = (closed: boolean) => {
    if (visible?.rule === rule) visible = undefined;
    popover?.hide();
    (popover?.panel ?? node).remove();
    if (closed && !rule.reminder) void update(state => { if (!state.closed.includes(rule.id)) state.closed.push(rule.id); }).catch(() => {});
  };
  const node = tipView(rule, content, finish);
  visible = { rule, node, close: () => finish(true) };
  if ('mount' in place) {
    node.classList.add('inline-tip');
    place.mount(node);
  } else if (popover) {
    popover.panel.setAttribute('popover', 'manual');
    popover.panel.append(node);
    place.anchor.after(popover.panel);
    popover.show(place.anchor);
    pointAt(popover.panel, place.anchor);
  }
  return node;
}

// TipKit's popover tip points its arrow at the control it teaches.
function pointAt(panel: HTMLElement, anchor: HTMLElement) {
  const target = anchor.getBoundingClientRect();
  const box = panel.getBoundingClientRect();
  panel.style.setProperty('--tip-arrow', `${Math.round(target.left + target.width / 2 - box.left)}px`);
}

// Doing the thing a tip teaches closes it at once, as TipKit's invalidate(reason: .actionPerformed).
export function tipActionPerformed(event: string) {
  if (visible?.rule.invalidatedBy?.includes(event)) visible.close();
  return recordTipEvent(event);
}

export function visibleTip() {
  return visible?.rule.id;
}
