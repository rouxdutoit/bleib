import { noticeClose } from './bleib-card';
import { button, element } from './elements';
import { materialSymbol } from './icons';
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
  // Every event first happened at least this many days ago ("after three days of use").
  ageDays?: Record<string, number>;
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
  // When each event first happened, for rules that wait some days.
  firstAt: Record<string, number>;
  displays: Record<string, number>;
  closed: string[];
  lastShown: Partial<Record<TipSurface, number>>;
  // Reset Tips starts a new generation, which wins over anything older still in another tab.
  generation?: number;
};
export type TipStore = { read(): Promise<TipState>; write(state: TipState): Promise<void> };

export const day = 24 * 60 * 60 * 1000;
const storeKey = 'bleibTipsV1';
export const emptyTipState = (): TipState => ({ events: {}, firstAt: {}, displays: {}, closed: [], lastShown: {} });

export function tipEligible(rule: TipRule, state: TipState, now: number, parameters: Record<string, boolean> = {}) {
  if (state.closed.includes(rule.id) || (state.displays[rule.id] ?? 0) >= (rule.maxDisplays ?? 1)) return false;
  if (rule.invalidatedBy?.some(event => (state.events[event] ?? 0) > 0)) return false;
  if (Object.entries(rule.after ?? {}).some(([event, count]) => (state.events[event] ?? 0) < count)) return false;
  if (Object.entries(rule.ageDays ?? {}).some(([event, days]) => !state.firstAt?.[event] || now - state.firstAt[event] < days * day)) return false;
  if (parameters[rule.id] === false) return false;
  const last = state.lastShown[rule.surface];
  return last === undefined || now - last >= (rule.cooldown ?? day);
}

// The first eligible rule wins, so callers list tips in priority order.
export function nextTip(rules: TipRule[], state: TipState, surface: TipSurface, now: number, parameters: Record<string, boolean> = {}) {
  return rules.find(rule => rule.surface === surface && tipEligible(rule, state, now, parameters));
}

// Every chat tab, the bleib window and the popup keep the same record. Each field only grows (counts, closed tips,
// last shown) except first times, which only shrink, so two writes merge without losing either.
export function mergeTipStates(a: TipState, b: TipState): TipState {
  const generation = Math.max(a.generation ?? 0, b.generation ?? 0);
  if ((a.generation ?? 0) !== (b.generation ?? 0)) return structuredClone((a.generation ?? 0) > (b.generation ?? 0) ? a : b);
  const join = <T extends Record<string, number | undefined>>(x: T, y: T, pick: (p: number, q: number) => number) =>
    Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map(key =>
      [key, x[key] === undefined ? y[key] : y[key] === undefined ? x[key] : pick(x[key]!, y[key]!)])) as T;
  return {
    events: join(a.events, b.events, Math.max), firstAt: join(a.firstAt ?? {}, b.firstAt ?? {}, Math.min),
    displays: join(a.displays, b.displays, Math.max), closed: [...new Set([...a.closed, ...b.closed])],
    lastShown: join(a.lastShown, b.lastShown, Math.max), ...generation ? { generation } : {},
  };
}

const sameTips = (a: TipState, b: TipState) => {
  const key = (state: TipState) => JSON.stringify(state, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort()) : Array.isArray(value) ? [...value].sort() : value);
  return key(a) === key(b);
};

export function storageTipStore(): TipStore {
  const area = typeof chrome !== 'undefined' ? chrome.storage?.local : undefined;
  if (area) {
    const read = async () => ({ ...emptyTipState(), ...((await area.get(storeKey))[storeKey] as TipState | undefined) });
    // What this document last wrote. Should another document's write land between our read and our write, its
    // change event no longer contains ours, and we write the merge, so the record converges with both.
    let mine: TipState | undefined;
    chrome.storage.onChanged.addListener((changes, name) => {
      const stored = changes[storeKey]?.newValue as TipState | undefined;
      if (name !== 'local' || !stored || !mine) return;
      const merged = mergeTipStates({ ...emptyTipState(), ...stored }, mine);
      if (!sameTips(merged, { ...emptyTipState(), ...stored })) void area.set({ [storeKey]: mine = merged }).catch(() => {});
    });
    return {
      read,
      async write(state) {
        mine = mergeTipStates(await read(), state);
        await area.set({ [storeKey]: mine });
      },
    };
  }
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

export function recordTipEvent(name: string, now = Date.now()) {
  return update(state => {
    state.events[name] = (state.events[name] ?? 0) + 1;
    state.firstAt ??= {};
    state.firstAt[name] ??= now;
  }).catch(() => {});
}

export async function resetTips() {
  visible?.close();
  await update(state => Object.assign(state, emptyTipState(), { generation: (state.generation ?? 0) + 1 }));
}

export type TipContent = { title: string; message: string; action?: { label: string; run(): void | Promise<void> }; close: string };

function tipView(rule: TipRule, content: TipContent, finish: (closed: boolean) => void) {
  const root = element('aside', '', 'guidance-tip');
  root.dataset.ui = 'tip';
  root.dataset.tip = rule.id;
  root.setAttribute('aria-label', content.title);
  const dismiss = noticeClose(content.close, () => finish(true));
  dismiss.classList.add('tip-dismiss');
  const symbol = materialSymbol('lightbulb');
  symbol.classList.add('symbol');
  root.append(symbol, element('h2', content.title), dismiss, element('p', content.message));
  if (content.action) {
    const { label, run } = content.action;
    const control = button(label, async () => { finish(false); await run(); });
    control.classList.add('plain', 'tip-action');
    const row = element('div', '', 'tip-actions');
    row.append(control);
    root.append(row);
  }
  return root;
}

// Inline tips mount where the caller puts them; popover tips point at the control they teach. A popover tip
// can name an inline place too, which it uses at compact widths, where a popover would cover what you need.
// `above` opens the popover over its anchor (the composer key sits on the composer, so its tip must not cover it).
// `layer` is where the popover lives in the DOM when the anchor's own container must stay as it is (a chat surface
// whose resting state counts its children). `closed` runs when the tip goes away by its × or its action.
type Closing = { closed?(): void };
export type TipPresentation = ({ mount(node: HTMLElement): void } |
  { anchor: HTMLElement; compact?(node: HTMLElement): void; above?: boolean; layer?: HTMLElement }) & Closing;
// A popover tip needs its control on the page; one pointing at a detached node would draw at the window's corner.
const placeable = (place: TipPresentation | undefined) => Boolean(place && (!('anchor' in place) || place.anchor.isConnected));
const compactWidth = '(max-width: 44.99em)';

type Presentation = TipPresentation | ((id: string) => TipPresentation | undefined);
let showing: Promise<unknown> = Promise.resolve();

// Shows the tip if its rules allow and no other tip is up. Resolves to the mounted node, or undefined when nothing
// shows. One document presents one tip at a time, so two moments never race for the same place.
export function showTip(rules: TipRule[], surface: TipSurface, contents: Record<string, TipContent>, presentation: Presentation,
  parameters: Record<string, boolean> = {}) {
  const next = showing.then(() => presentTip(rules, surface, contents, presentation, parameters));
  showing = next.catch(() => {});
  return next;
}

async function presentTip(rules: TipRule[], surface: TipSurface, contents: Record<string, TipContent>, presentation: Presentation,
  parameters: Record<string, boolean>) {
  // A tip whose surface went away no longer blocks the next one.
  if (visible && !visible.node.isConnected) visible = undefined;
  if (visible) return;
  // Only tips this moment can present are candidates.
  const placed = typeof presentation === 'function' ? rules.filter(rule => rule.surface !== surface || placeable(presentation(rule.id)))
    : placeable(presentation) ? rules : [];
  const rule = await update(state => nextTip(placed, state, surface, Date.now(), parameters)).catch(() => undefined);
  const content = rule && contents[rule.id];
  const chosen = rule && (typeof presentation === 'function' ? presentation(rule.id) : presentation);
  const place = chosen && 'anchor' in chosen && chosen.compact && matchMedia(compactWidth).matches ? { mount: chosen.compact } : chosen;
  if (!rule || !content || !place || visible || !placeable(place)) return;
  const popover = 'anchor' in place ? anchoredPopover('tip-popover', 'dialog', content.title) : undefined;
  let watch: ResizeObserver | undefined;
  const finish = (closed: boolean) => {
    watch?.disconnect();
    if (visible?.rule === rule) visible = undefined;
    popover?.hide();
    (popover?.panel ?? node).remove();
    if (closed && !rule.reminder) void update(state => { if (!state.closed.includes(rule.id)) state.closed.push(rule.id); }).catch(() => {});
    chosen?.closed?.();
  };
  const node = tipView(rule, content, finish);
  visible = { rule, node, close: () => finish(true) };
  if ('mount' in place) {
    node.classList.add('inline-tip');
    place.mount(node);
  } else if (popover) {
    popover.panel.setAttribute('popover', 'manual');
    popover.panel.classList.toggle('tip-above', place.above === true);
    popover.panel.append(node);
    if (place.layer) place.layer.append(popover.panel);
    else place.anchor.after(popover.panel);
    popover.show(place.anchor);
    pointAt(popover.panel, place.anchor);
    // When its control leaves the page (the composer lost focus, the person typed), the tip goes with it.
    const anchor = place.anchor;
    watch = new ResizeObserver(() => { if (!anchor.isConnected) finish(false); });
    watch.observe(anchor);
  }
  // Counted once its place took it: a tip whose place went away meanwhile still teaches the next time.
  if (!node.parentNode) {
    finish(false);
    return;
  }
  const now = Date.now();
  void update(state => {
    state.displays[rule.id] = (state.displays[rule.id] ?? 0) + 1;
    state.lastShown[surface] = now;
  }).catch(() => {});
  return node;
}

// TipKit's popover tip points its arrow at the control it teaches.
function pointAt(panel: HTMLElement, anchor: HTMLElement) {
  const target = anchor.getBoundingClientRect();
  const box = panel.getBoundingClientRect();
  panel.style.setProperty('--tip-arrow', `${Math.round(target.left + target.width / 2 - box.left)}px`);
  // Without anchor positioning the fallback may flip a tip over its control; the arrow follows.
  panel.classList.toggle('tip-above', box.bottom <= target.top + 1);
}

// Doing the thing a tip teaches closes it at once, as TipKit's invalidate(reason: .actionPerformed).
export function tipActionPerformed(event: string) {
  if (visible?.rule.invalidatedBy?.includes(event)) visible.close();
  return recordTipEvent(event);
}

export function visibleTip() {
  return visible?.rule.id;
}
