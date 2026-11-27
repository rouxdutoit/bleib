import design from './design.css';
import { element } from './elements';

// The components sheet's own parts: appearance from design.css's token blocks, live measurements labelled with the
// token they come from, and specimens of the scales. Every value shown is read from the stylesheet or the page.
export type Appearance = 'system' | 'light' | 'dark';
const tokenBlock = /^(?::root|:host)(?:\s*,\s*(?::root|:host))*$/u;

// The page's own stylesheet, parsed from the same file the build ships, in a document of its own: a file:// page may
// not read a linked sheet's rules, and the local preview rewrites the page's appearance queries to follow its switcher.
let parsed: CSSStyleSheet | undefined;
function stylesheet() {
  if (!parsed) {
    const holder = document.implementation.createHTMLDocument('');
    const style = holder.createElement('style');
    style.textContent = design;
    holder.head.append(style);
    parsed = style.sheet!;
  }
  return parsed;
}

// design.css's root declarations in stylesheet order for one appearance: the base block, the dark block when asked
// for, and every other variant (contrast, support) that currently applies.
function rootDeclarations(dark: boolean) {
  const declarations: [string, string][] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && tokenBlock.test(rule.selectorText)) {
        for (let index = 0; index < rule.style.length; index++) {
          const name = rule.style.item(index);
          if (name.startsWith('--')) declarations.push([name, rule.style.getPropertyValue(name).trim()]);
        }
      } else if (rule instanceof CSSMediaRule) {
        const text = rule.media.mediaText;
        const scheme = /prefers-color-scheme/u.test(text);
        if (scheme ? dark === /dark/u.test(text) : matchMedia(text).matches) visit(rule.cssRules);
      } else if (rule instanceof CSSSupportsRule && CSS.supports(rule.conditionText)) {
        visit(rule.cssRules);
      }
    }
  };
  visit(stylesheet().cssRules);
  return declarations;
}

const applied = new WeakMap<HTMLElement, string[]>();
// Gives a subtree one appearance by declaring the tokens on it, so light and dark can sit side by side.
export function useAppearance(node: HTMLElement, appearance: Appearance) {
  for (const name of applied.get(node) ?? []) node.style.removeProperty(name);
  node.dataset.appearance = appearance;
  if (appearance === 'system') { applied.delete(node); return; }
  const declarations = rootDeclarations(appearance === 'dark');
  for (const [name, value] of declarations) node.style.setProperty(name, value);
  node.style.setProperty('color-scheme', appearance);
  applied.set(node, [...declarations.map(([name]) => name), 'color-scheme']);
  refreshMeasures();
}

type Axis = 'height' | 'width' | 'radius' | 'inset' | 'gap' | 'colour' | 'type';
const captions = new Set<{ caption: HTMLElement; update(): void }>();
let pending = 0;
export function refreshMeasures() {
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = 0;
    for (const entry of captions) entry.update();
  });
}

function tokenValue(node: Element, token: string, axis: Axis) {
  const probe = document.createElement('span');
  probe.hidden = true;
  if (axis === 'colour') probe.style.color = `var(${token})`;
  else if (axis === 'radius') probe.style.borderTopLeftRadius = `var(${token})`;
  else probe.style.width = `var(${token})`;
  (node.parentElement ?? node).append(probe);
  const style = getComputedStyle(probe);
  const value = axis === 'colour' ? style.color : axis === 'radius' ? style.borderTopLeftRadius : style.width;
  probe.remove();
  return value;
}

// color-mix() computes to color(srgb …); show it as rgb() like every other colour.
function rgb(value: string) {
  const match = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/u.exec(value);
  if (!match) return value;
  const [red, green, blue] = match.slice(1, 4).map(channel => Math.round(Number(channel) * 255));
  return match[4] === undefined ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${match[4]})`;
}

function reading(node: Element, axis: Axis) {
  const style = getComputedStyle(node);
  const box = node.getBoundingClientRect();
  switch (axis) {
    case 'height': return `${+box.height.toFixed(2)}px`;
    case 'width': return `${+box.width.toFixed(2)}px`;
    case 'radius': return style.borderTopLeftRadius;
    case 'inset': return style.paddingInlineStart;
    case 'gap': return style.columnGap;
    case 'colour': return rgb(style.backgroundColor);
    case 'type': return `${style.fontSize}/${style.lineHeight} ${style.fontWeight}`;
  }
}

// A caption that reads one dimension of a rendered element and names the token it must equal.
export function measure(target: () => Element | null | undefined, token: string, axis: Axis, label: string) {
  const caption = element('p', '', 'gallery-measure');
  caption.dataset.token = token;
  const update = () => {
    const node = target();
    let next: string;
    if (!node?.isConnected || !node.getClientRects().length) {
      next = `${label ? label + ' · ' : ''}${token}`;
      delete caption.dataset.match;
    } else {
      const value = reading(node, axis);
      const expected = axis === 'type' ? value : axis === 'colour' ? rgb(tokenValue(node, token, axis)) : tokenValue(node, token, axis);
      next = `${label ? label + ' ' : ''}${value} · ${token}`;
      caption.dataset.match = String(value === expected || axis !== 'colour' && Math.abs(parseFloat(value) - parseFloat(expected)) < 0.5);
    }
    if (caption.textContent !== next) caption.textContent = next;
  };
  captions.add({ caption, update });
  refreshMeasures();
  return caption;
}

// A specimen with its measurements under it.
export function spec(node: HTMLElement, ...measures: HTMLElement[]) {
  const figure = element('div', '', 'gallery-spec');
  figure.append(node, ...measures);
  return figure;
}

export function watchMeasures() {
  const changes = new MutationObserver(records => {
    if (records.some(record => !(record.target instanceof HTMLElement && record.target.closest('.gallery-measure')))) refreshMeasures();
  });
  changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'hidden', 'class', 'style', 'aria-pressed'] });
  addEventListener('resize', refreshMeasures);
  void document.fonts.ready.then(refreshMeasures);
}

const sample = (token: string, axis: 'block' | 'inline' | 'radius', className: string) => {
  const node = element('div', '', className);
  if (axis === 'block') node.style.blockSize = `var(${token})`;
  else if (axis === 'inline') node.style.inlineSize = `var(${token})`;
  else node.style.borderRadius = `var(${token})`;
  return node;
};

export function typeScale(names: readonly [string, string][]) {
  const list = element('div', '', 'gallery-tokens');
  for (const [token, label] of names) {
    const text = element('p', label, 'gallery-type');
    text.style.font = `var(--type-${token})`;
    text.style.letterSpacing = `var(--track-${token})`;
    list.append(spec(text, measure(() => text, `--type-${token}`, 'type', '')));
  }
  return list;
}

export function spaceScale(tokens: readonly string[]) {
  const list = element('div', '', 'gallery-tokens');
  for (const token of tokens) {
    const bar = sample(token, 'inline', 'gallery-bar');
    list.append(spec(bar, measure(() => bar, token, 'width', '')));
  }
  return list;
}

export function heightScale(tokens: readonly string[]) {
  const row = element('div', '', 'gallery-row');
  for (const token of tokens) {
    const box = sample(token, 'block', 'gallery-box');
    row.append(spec(box, measure(() => box, token, 'height', '')));
  }
  return row;
}

export function radiusScale(tokens: readonly string[]) {
  const row = element('div', '', 'gallery-row');
  for (const token of tokens) {
    const box = sample(token, 'radius', 'gallery-corner');
    row.append(spec(box, measure(() => box, token, 'radius', '')));
  }
  return row;
}

// One appearance's palette, themed from design.css whatever the page's own appearance is.
export function palette(title: string, appearance: Exclude<Appearance, 'system'>, tokens: readonly string[], ...extra: HTMLElement[]) {
  const column = element('div', '', 'gallery-theme');
  column.append(element('h3', title));
  for (const token of tokens) {
    const chip = element('span', '', 'gallery-chip');
    chip.style.background = `var(${token})`;
    const row = element('div', '', 'gallery-swatch');
    row.append(chip, measure(() => chip, token, 'colour', ''));
    column.append(row);
  }
  column.append(...extra);
  useAppearance(column, appearance);
  return column;
}
