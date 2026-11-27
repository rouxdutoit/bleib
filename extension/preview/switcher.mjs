const form = document.querySelector('form');
let frame = document.querySelector('iframe');
const states = {
  'Your bleib': ['/owner.html', 'ready'], 'Empty wallet': ['/owner.html', 'empty'],
  'Selected memory': ['/owner.html', 'ready', 'detail'], 'Category filter': ['/owner.html', 'ready', 'category'],
  'Search results': ['/owner.html', 'ready', 'search'], 'No results': ['/owner.html', 'ready', 'no-results'],
  'Memory context menu': ['/owner.html', 'ready', 'context'], 'Edit memory': ['/owner.html', 'ready', 'editing'],
  'New memory': ['/owner.html', 'ready', 'new'], 'Delete memory': ['/owner.html', 'ready', 'delete'],
  'Review': ['/owner.html#review', 'ready'], 'Requests': ['/owner.html#approvals', 'ready'],
  'AIs': ['/owner.html#ais', 'ready'], 'Activity': ['/owner.html#receipts', 'ready'],
  'Settings': ['/owner.html#settings', 'ready'], 'Locked wallet': ['/owner.html', 'locked'],
  'Passphrase setup': ['/owner.html', 'new'], 'Backup and recovery': ['/owner.html', 'recovery'],
  'Import picker': ['/owner.html#bring', 'empty'], 'Import review': ['/owner.html#import-reply', 'empty', 'review'],
  'Preferences': ['/owner.html#next-ai', 'empty'], 'Popup': ['/popup.html', 'ready'],
  'Popup setup': ['/popup.html', 'new'], 'Popup access': ['/popup.html', 'consent'],
  'Exact preview': ['/fill.html', 'ready'], 'Component gallery': ['/ui-gallery.html', 'ready'],
};
for (const [site, path] of Object.entries({ ChatGPT: '/chatgpt/', Claude: '/claude/new', Gemini: '/gemini/app' })) {
  states[site + ' Use from bleib'] = [path, 'ready', 'focus'];
  states[site + ' suggestions'] = [path, 'ready', 'suggestion'];
  states[site + ' added and receipt'] = [path, 'ready', 'added'];
  states[site + ' locked ask'] = [path, 'ready', 'locked'];
  states[site + ' working rule'] = [path, 'ready', 'rule'];
  states[site + ' save'] = [path, 'ready', 'save'];
  states[site + ' private save'] = [path, 'ready', 'private'];
  states[site + ' import coach'] = [path, 'ready', 'draft'];
  states[site + ' Memory off'] = [path, 'ready', 'memory'];
}
for (const name of Object.keys(states)) form.state.add(new Option(name, name));
const initial = new URLSearchParams(location.search);
for (const key of ['state', 'locale', 'theme', 'width']) {
  const select = form.elements.namedItem(key);
  if ([...select.options].some(option => option.value === initial.get(key))) select.value = initial.get(key);
}
function render() {
  const [route, state, mode] = states[form.state.value];
  const settings = new URLSearchParams();
  for (const key of ['state', 'locale', 'theme', 'width']) settings.set(key, form.elements.namedItem(key).value);
  history.replaceState(null, '', '?' + settings);
  globalThis.bleibPreviewState = { phase: state, mode, locale: form.locale.value, theme: form.theme.value };
  frame.width = form.width.value;
  frame.height = frame.width === '1440' ? 900 : 800;
  // The toolbar popup is a popover, so it is judged at its real size: --popup-width by --popup-max-height.
  if (route.startsWith('/popup.html')) {
    const root = getComputedStyle(document.documentElement);
    const rem = parseFloat(root.fontSize);
    frame.width = String(parseFloat(root.getPropertyValue('--popup-width')) * rem);
    frame.height = String(parseFloat(root.getPropertyValue('--popup-max-height')) * rem);
  }
  frame.style.colorScheme = form.theme.value;
  const replacement = frame.cloneNode(false);
  const target = new URL(route, location.origin);
  if (target.pathname === '/ui-gallery.html' && form.locale.value === 'de-DE') target.searchParams.set('language', 'de');
  replacement.src = target.href;
  replacement.addEventListener('load', () => replacement.contentWindow.bleibPreviewEnter?.(), { once: true });
  frame.replaceWith(replacement);
  frame = replacement;
}
form.addEventListener('change', render);
form.addEventListener('reset', () => setTimeout(render));
new EventSource('/_preview/reload').addEventListener('reload', () => location.reload());
render();
