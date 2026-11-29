import chatgpt from '../owner-icons/openai.svg';
import claude from '../owner-icons/claude-color.svg';
import gemini from '../owner-icons/gemini-color.svg';
import { ownerIcon } from './layout';

const artwork: Record<string, string> = { chatgpt, claude, gemini };

export function providerGlyph(provider: string) {
  const source = artwork[provider.toLowerCase()];
  if (!source) return ownerIcon('smart_toy');
  const namespace = 'http://www.w3.org/2000/svg';
  const glyph = document.createElementNS(namespace, 'svg');
  glyph.setAttribute('viewBox', '0 0 24 24');
  glyph.setAttribute('fill', 'currentColor');
  glyph.setAttribute('fill-rule', 'evenodd');
  glyph.setAttribute('aria-hidden', 'true');
  glyph.classList.add('owner-icon');
  // Use only path geometry, solid fills and a mark's own linear gradient (Gemini's colours) from the bundled marks.
  const stops = [...source.matchAll(/<stop offset="([\d.]+%)" stop-color="(#[a-f0-9]{3,8})"\/>/giu)];
  let gradient: string | undefined;
  if (stops.length) {
    gradient = `mark-${crypto.randomUUID()}`;
    const defs = document.createElementNS(namespace, 'defs');
    const fillDef = document.createElementNS(namespace, 'linearGradient');
    fillDef.id = gradient;
    for (const [name, value] of Object.entries({ x1: '0%', x2: '68.73%', y1: '100%', y2: '30.395%' })) fillDef.setAttribute(name, value);
    for (const [, offset, colour] of stops) {
      const stop = document.createElementNS(namespace, 'stop');
      stop.setAttribute('offset', offset!);
      stop.setAttribute('stop-color', colour!);
      fillDef.append(stop);
    }
    defs.append(fillDef);
    glyph.append(defs);
  }
  for (const [path] of source.matchAll(/<path\b[^>]*>/gu)) {
    const data = /\bd="([^"]+)"/u.exec(path)?.[1];
    if (!data) continue;
    const node = document.createElementNS(namespace, 'path');
    node.setAttribute('d', data);
    const fill = /\bfill="(#[a-f0-9]{3,8})"/iu.exec(path)?.[1];
    if (fill) node.setAttribute('fill', fill);
    else if (gradient && /fill="url\(/u.test(path)) node.setAttribute('fill', `url(#${gradient})`);
    glyph.append(node);
  }
  return glyph;
}
