// Apple's two capitalisation styles (HIG Writing; macOS 27), checked inside the page. Returns a list of problems.
// Title-style: buttons, menu items, segment labels and pop-up values ("Allow Once", "By Memory", "All Categories").
// Sentence-style: titles and headings of steps, sheets, alerts, cards and groups, row titles and body ("Bring your
// memories", "Protect your bleib"). Navigation labels (the sidebar, a Settings row that opens a pane, and the pane title it
// opens) are names of places, as System Settings names its panes, and keep their title style. bleib stays lowercase,
// and German keeps its own rules.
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
    // Quoted text is the person's own words ("Save “I like tea.” to bleib"), so only the command around it is checked.
    const words = text.replace(/[“„«‹"][^”“«»‹›"]*[”“»›"]/gu, ' X ').replace(/[…“”"()]/gu, ' ').split(/\s+/u).filter(Boolean);
    const wrong = words.filter((word, index) => {
      // A file extension such as “(.md)” is a value, not a word.
      if (/^\(?\./u.test(word)) return false;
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
    // Rows, pills, switches and values show content or a current choice, not a command; links in a nav name places.
    .filter(node => !node.matches('.owner-cell, .memory-choice, .pill, .chip, .category-pill, .nav-item, .filter-pill, [role=switch], ' +
      '.form-popup, .pop-up, .pop-up-face, .pill-preview-trigger, .pill-remove, .composer-send, .split-back, [data-name]') && !node.closest('.bleib-card-pills, .memory-list, .chat-ask-pills, nav'));
  for (const control of controls) {
    const text = label(control);
    if (text && text.length <= 48) check(control, text, control.matches('[role^=menuitem]') ? 'menu item' : 'button');
  }
  // Segment labels and pop-up values (and a native pop-up's items) are title-style, like the buttons beside them.
  for (const segment of all('.segmented .filter-pill > span').filter(live).filter(english)) {
    check(segment, segment.textContent.replace(/\s+/gu, ' ').trim(), 'segment');
  }
  for (const popup of all('.menu-trigger.pop-up').filter(live).filter(english)) check(popup, label(popup), 'pop-up value');
  for (const popup of all('select.pop-up').filter(english).filter(node => live(node) || live(node.parentElement))) {
    for (const option of popup.options) check(popup, option.textContent.replace(/\s+/gu, ' ').trim(), 'pop-up item');
  }
  // Titles, headings and row titles are sentence-style. Names keep their capital: product and provider names, languages,
  // keys, and words written with inner capitals or digits (ChatGPT, AIs) are skipped like the brand. A word after a
  // sentence's end or a colon starts again, and quoted text is the person's own.
  const names = new Set(['Claude', 'Gemini', 'Cursor', 'Codex', 'Chrome', 'Firefox', 'Google', 'Edge', 'Safari', 'Mac', 'Windows',
    'Linux', 'English', 'British', 'American', 'Deutsch', 'German', 'Markdown', 'Git', 'Alt', 'Shift', 'Tab', 'Return', 'Enter', 'Escape',
    'Personal', 'Intelligence', 'Desktop', 'Code', 'CLI', 'Pilot', 'Skills', 'Settings', 'Personalization', 'I',
    'Fixture', // The desktop browser test names its synthetic app “Fixture AI”.
    ...'Jan Feb Mar Apr May Jun Jul Aug Sep Sept Oct Nov Dec January February March April June July August September October November December'.split(' ')]);
  const sentence = (node, text, what) => {
    const words = text.replace(/[“„«‹"][^”“«»‹›"]*[”“»›"]/gu, ' x ').replace(/[…()]/gu, ' ').split(/\s+/u).filter(Boolean);
    // Prose names the control it points at in the control's own case: “Press Send”, “Then choose Review the Answer.”
    let naming = false;
    const wrong = words.filter((word, index) => {
      const previous = (words[index - 1] ?? '').toLowerCase();
      // The control's name runs to the end of the clause (“Choose the highlighted Export Data button.”).
      if (/^(?:press|choose|click|tap|select)$/u.test(previous)) naming = true;
      else if (/[.,;:!?]$/u.test(previous)) naming = false;
      if (naming) return false;
      if (!index || /[.!?:]$/u.test(words[index - 1])) return false;
      const letters = word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      // A name keeps its capital in the possessive too (“Claude’s memory”).
      if (!letters || /[^\p{L}'’-]/u.test(letters) || /\p{Lu}/u.test(letters.slice(1)) || names.has(letters) || names.has(letters.replace(/[’']s?$/u, ''))) return false;
      // "Memory" is a name beside the AI whose feature it is ("Switch off Memory in ChatGPT").
      if (letters === 'Memory' && /\b(?:ChatGPT|Claude|Gemini|AIs)\b/u.test(text)) return false;
      return letters[0] !== letters[0].toLowerCase();
    });
    if (wrong.length) issues.push(`${what} “${text}” is not sentence-style (${wrong.join(', ')})`);
  };
  const navigation = '.pane-title, .owner-nav *, [data-settings-link] *, .sidebar *';
  const content = '.memory-detail-title, .memory-list *, .split-list *, .bleib-card-pills *, .chat-ask-pills *, [dir=auto][data-content]';
  const headings = all('h1, h2, h3, .sheet-title, .group-heading, legend, .alert-panel .sheet-header h2, ' +
    // Row titles are bleib's own words in Settings; elsewhere a row shows the person's memory or answer.
    '.settings-form .owner-cell > .cell-copy > strong')
    .filter(live).filter(english).filter(node => !node.matches(navigation) && !node.closest(content) && !node.closest('button, a, label'));
  for (const heading of headings) {
    const text = heading.textContent.replace(/\s+/gu, ' ').trim();
    if (text && text.length <= 80) sentence(heading, text, 'heading');
  }
  // Review and Activity group names and the connection state are read as content, not navigation commands.
  for (const label of all('.review-split .group-heading, [data-connect-apps] .row-accessory .secondary').filter(live).filter(english)) {
    const text = label.textContent.replace(/\s+/gu, ' ').trim();
    if (text && text.length <= 80) sentence(label, text, 'label');
  }
  return issues;
}
