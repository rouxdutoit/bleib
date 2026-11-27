// English buttons, menu items, toolbar titles and sheet titles use title-style capitalisation, as on the Mac
// (HIG Menus and Notifications; Apple Support alert buttons). Body, tips, alerts and notifications keep
// sentence case, and German is unchanged. Runs inside the page; returns a list of problems.
// `root` may be a selector: then only that surface is checked, wherever it sits (a provider page's own labels are not bleib's).
export function titleCaseIssues(root = document) {
  if (typeof root === 'string') {
    // Playwright's `:visible` is not CSS: it picks the visible match.
    const visible = root.endsWith(':visible');
    const selector = root.replace(/:visible$/u, '');
    const roots = [document, ...[...document.querySelectorAll('*')].map(node => node.shadowRoot).filter(Boolean)];
    root = roots.flatMap(scope => [...scope.querySelectorAll(selector)]).find(node => !visible || node.checkVisibility()) ?? document;
  }
  // Articles, conjunctions and prepositions of four letters or fewer may stay lowercase; a verb's particle
  // ("Set Up", "Turn Off") may be capitalised, so these words are accepted either way.
  const minor = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of',
    'off', 'on', 'onto', 'per', 'to', 'up', 'via', 'with', 'from', 'into', 'over', 'than', 'vs']);
  const scopes = [root, ...[...root.querySelectorAll('*')].map(node => node.shadowRoot).filter(Boolean)];
  const all = selector => scopes.flatMap(scope => [...scope.querySelectorAll(selector)]);
  const live = node => node.getClientRects().length > 0 && node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    !node.closest('[hidden], [inert]');
  const english = node => {
    const host = node.getRootNode() instanceof ShadowRoot ? node.getRootNode().host : undefined;
    const lang = node.closest('[lang]')?.getAttribute('lang') ?? host?.closest('[lang]')?.getAttribute('lang') ??
      document.documentElement.lang;
    return (lang || 'en').toLowerCase().startsWith('en');
  };
  const label = node => {
    const own = node.querySelector(':scope .menu-label, :scope .button-label, :scope .action-label');
    return (own ?? node).textContent.replace(/\s+/gu, ' ').trim();
  };
  const issues = [];
  const check = (node, text, what) => {
    const words = text.replace(/[…“”"()]/gu, ' ').split(/\s+/u).filter(Boolean);
    const wrong = words.filter((word, index) => {
      const letters = word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      // Brand and product names keep their own case (bleib, iCloud, macOS); words with digits or symbols are values.
      if (!letters || /[^\p{L}'’-]/u.test(letters) || /^bleib$/u.test(letters) || /\p{Lu}/u.test(letters.slice(1))) return false;
      const lower = letters[0] === letters[0].toLowerCase();
      const edge = index === 0 || index === words.length - 1;
      return lower && (edge || !minor.has(letters.toLowerCase()));
    });
    if (wrong.length) issues.push(`${what} “${text}” is not title-style (${wrong.join(', ')})`);
  };
  const controls = all('button, a.action, [role=menuitem], [role=menuitemradio]').filter(live).filter(english)
    // Rows, pills, switches and values show content or a current choice, not a command.
    .filter(node => !node.matches('.owner-cell, .memory-choice, .pill, .chip, .category-pill, .nav-item, .filter-pill, [role=switch], ' +
      '.form-popup, .pill-remove, .composer-send, .split-back, [data-name]') && !node.closest('.bleib-card-pills, .memory-list, .chat-ask-pills'));
  for (const control of controls) {
    const text = label(control);
    if (text && text.length <= 48) check(control, text, control.matches('[role^=menuitem]') ? 'menu item' : 'button');
  }
  // Toolbar and sheet titles; alerts keep a sentence-style title (HIG Alerts).
  for (const title of all('.owner-toolbar .pane-title, dialog:not(.alert-panel) .sheet-title').filter(live).filter(english)) {
    check(title, title.textContent.replace(/\s+/gu, ' ').trim(), 'title');
  }
  return issues;
}
