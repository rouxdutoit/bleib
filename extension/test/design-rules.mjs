// No one-off values: every length, duration, angle and colour in a design.css rule comes from a token.
// Tokens are declared in the `:root, :host` blocks (and their appearance, contrast and support variants);
// everything else may only use `var(--…)`, unitless numbers and a short list of layout constants.
import assert from 'node:assert/strict';
import { readDesign } from './design-tokens.mjs';

// Layout constants that are not design values: whole and half of a box (sizing and centring), the viewport
// itself, one share of the free grid space, and visually hidden text (`clip-path: inset(50%)`).
const allowed = new Set(['100%', '50%', '-50%', '100vw', '100dvh', '0fr', '1fr']);
const literal = /#[0-9a-f]{3,8}(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|(?<![\w.-])-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|ex|ch|cap|lh|vh|vw|dvh|svh|lvh|vmin|vmax|cm|mm|in|pt|pc|ms|s|deg|rad|grad|turn|fr|%)(?![\w-])|\b(?:white|black|gr[ae]y|silver|red|green|blue|yellow|orange|purple|pink)\b/giu;
const tokenBlock = selector => selector.split(',').every(part =>
  /^(?::root(?:\[data-accent=(?:graphite|slate)\])?|:host(?:\(\[data-accent=(?:graphite|slate)\]\))?)$/u.test(part.trim()));

// Walks the stylesheet's blocks, skipping comments and strings, and yields each declaration with its line and selector.
function* declarations(css) {
  const stack = [];
  let text = '';
  let line = 1;
  let start = 1;
  for (let index = 0; index < css.length; index++) {
    const char = css[index];
    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2);
      const comment = css.slice(index, end + 2);
      line += comment.split('\n').length - 1;
      index = end + 1;
      continue;
    }
    if (char === '"' || char === "'") {
      const end = css.indexOf(char, index + 1);
      text += css.slice(index, end + 1);
      index = end;
      continue;
    }
    if (char === '\n') line++;
    if (char === '{') {
      stack.push(text.trim());
      text = '';
      continue;
    }
    if (char === ';' || char === '}') {
      const declaration = text.trim();
      const selector = stack.at(-1);
      if (declaration && selector && !selector.startsWith('@')) {
        const colon = declaration.indexOf(':');
        if (colon > 0) yield { line: start, selector, property: declaration.slice(0, colon).trim(), value: declaration.slice(colon + 1).trim() };
      }
      text = '';
      if (char === '}') stack.pop();
      continue;
    }
    if (!text.trim()) start = line;
    text += char;
  }
}

export function oneOffValues(css) {
  const found = [];
  for (const { line, selector, property, value } of declarations(css)) {
    if (property.startsWith('--') && tokenBlock(selector)) continue;
    // A var() fallback is part of the token reference; strings are content, not values.
    const bare = value.replace(/var\(--[\w-]+\s*(?:,[^()]*(?:\([^()]*\)[^()]*)*)?\)/gu, ' ').replace(/(["']).*?\1/gu, ' ');
    const hits = [...bare.matchAll(literal)].map(([match]) => match).filter(match => !allowed.has(match.toLowerCase()));
    if (hits.length) found.push(`design.css:${line} ${selector.replace(/\s+/gu, ' ')} { ${property}: ${value} } uses ${hits.join(', ')}`);
  }
  return found;
}

export async function checkDesignRules() {
  const css = await readDesign();
  assert.deepEqual(oneOffValues(css), [], 'design.css rules use tokens, not one-off values');
  // The check fails on a one-off value, in a rule, a nested rule or a component-scoped variable.
  const injected = [
    '.gallery-title { margin-block-start: 7px; }',
    '@media (min-width: 40em) { .owner-nav { color: #333; } }',
    '.category-pill { --pill-tint: rgb(1 2 3); }',
    '.pill { transition: opacity 90ms var(--ease); }',
  ];
  for (const rule of injected) assert.equal(oneOffValues(css + '\n' + rule).length, 1, 'the rule check catches ' + rule);
  assert.deepEqual(oneOffValues(':root { --tint: #333; }\n.pill { inline-size: min(100%, var(--x, 3px)); }'), [], 'tokens and fallbacks pass');
}
