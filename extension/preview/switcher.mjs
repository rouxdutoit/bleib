const form = document.querySelector('form');
const frame = document.querySelector('iframe');
const states = {
  'Your bleib': ['/owner.html', 'ready'], 'Empty wallet': ['/owner.html', 'empty'],
  'Review': ['/owner.html#review', 'ready'], 'Requests': ['/owner.html#approvals', 'ready'],
  'AIs': ['/owner.html#ais', 'ready'], 'Activity': ['/owner.html#receipts', 'ready'],
  'Settings': ['/owner.html#settings', 'ready'], 'Locked wallet': ['/owner.html', 'locked'],
  'Passphrase setup': ['/owner.html', 'new'], 'Backup and recovery': ['/owner.html', 'recovery'],
  'Import picker': ['/owner.html#bring', 'empty'], 'Import review': ['/owner.html#import-reply', 'empty', 'review'],
  'Preferences': ['/owner.html#next-ai', 'empty'], 'Popup': ['/popup.html', 'ready'],
  'Popup setup': ['/popup.html', 'new'], 'Popup access': ['/popup.html', 'consent'],
  'Exact preview': ['/fill.html', 'ready'],
};
for (const [site, path] of Object.entries({ ChatGPT: '/chatgpt/', Claude: '/claude/new', Gemini: '/gemini/app' })) {
  states[site + ' suggestions'] = [path, 'ready', 'suggestion'];
  states[site + ' save'] = [path, 'ready', 'save'];
  states[site + ' private save'] = [path, 'ready', 'private'];
  states[site + ' import coach'] = [path, 'ready', 'draft'];
  states[site + ' Memory off'] = [path, 'ready', 'memory'];
}
for (const name of Object.keys(states)) form.state.add(new Option(name, name));
function render() {
  const [route, state, mode] = states[form.state.value];
  globalThis.bleibPreviewState = { phase: state, mode, locale: form.locale.value, theme: form.theme.value };
  frame.width = form.width.value;
  frame.height = frame.width === '1440' ? 900 : 800;
  frame.style.colorScheme = form.theme.value;
  const address = new URL(route, location.origin);
  address.searchParams.set('preview', crypto.randomUUID());
  frame.src = address.href;
  frame.addEventListener('load', () => frame.contentWindow.bleibPreviewEnter?.(), { once: true });
}
form.addEventListener('change', render);
form.addEventListener('reset', () => setTimeout(render));
new EventSource('/_preview/reload').addEventListener('reload', () => location.reload());
render();
