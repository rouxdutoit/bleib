import chatgpt from '../owner-icons/openai.svg';
import claude from '../owner-icons/claude-color.svg';
import gemini from '../owner-icons/gemini.svg';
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
  // Use only path geometry and solid fills from the bundled marks.
  for (const [path] of source.matchAll(/<path\b[^>]*>/gu)) {
    const data = /\bd="([^"]+)"/u.exec(path)?.[1];
    if (!data) continue;
    const node = document.createElementNS(namespace, 'path');
    node.setAttribute('d', data);
    const fill = /\bfill="(#[a-f0-9]{3,8})"/iu.exec(path)?.[1];
    if (fill) node.setAttribute('fill', fill);
    glyph.append(node);
  }
  return glyph;
}
