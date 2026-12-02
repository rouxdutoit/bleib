import styles from './design.css';
import font from '../../assets/fonts/inter-latin-variable.woff2';
import { watchAccent } from './appearance';
import { element } from './elements';

const definition = /@font-face\s*\{[^}]*\}/u.exec(styles)?.[0] ?? '';
const fontName = /font-family:\s*"([^"]+)"/u.exec(definition)?.[1] ?? '';
const fontWeight = /font-weight:\s*([^;]+);/u.exec(definition)?.[1] ?? '';

export function chatShadow(signal: AbortSignal) {
  // The provider never resolves a font URL or downloads a product asset.
  const face = new FontFace(fontName, font, { weight: fontWeight });
  document.fonts.add(face);
  signal.addEventListener('abort', () => document.fonts.delete(face), { once: true });
  const host = element('div');
  host.setAttribute('popover', 'manual');
  const stopWatchingAccent = watchAccent(accent => { host.dataset.accent = accent; });
  signal.addEventListener('abort', stopWatchingAccent, { once: true });
  const shadow = host.attachShadow({ mode: FIXTURE_ORIGIN ? 'open' : 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles.replace(definition, ''));
  shadow.adoptedStyleSheets = [sheet];
  return { host, shadow };
}
