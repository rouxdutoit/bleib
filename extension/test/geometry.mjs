// Measures bleib's controls in a rendered page (founder item 17): one control
// height and one centre line per row, symmetric padding, and text and symbols
// centred to ±0.5 px. Runs inside the page; returns a list of problems.
export function geometryIssues(root = document) {
  const tolerance = 0.5;
  const issues = [];
  const scopes = [root, ...[...root.querySelectorAll('*')].map(node => node.shadowRoot).filter(Boolean)];
  const all = selector => scopes.flatMap(scope => [...scope.querySelectorAll(selector)]);
  const live = node => node.getClientRects().length > 0 && getComputedStyle(node).display !== 'contents' &&
    node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !node.closest('[hidden], [inert], .chat-ask-label-hidden');
  const name = node => (node.getAttribute('aria-label') || node.textContent || node.className || node.tagName).trim().slice(0, 40);
  const box = node => node.getBoundingClientRect();
  const px = value => parseFloat(value) || 0;
  const contentBox = node => {
    const rect = box(node);
    const style = getComputedStyle(node);
    return {
      left: rect.left + px(style.borderLeftWidth) + px(style.paddingLeft),
      right: rect.right - px(style.borderRightWidth) - px(style.paddingRight),
      top: rect.top + px(style.borderTopWidth) + px(style.paddingTop),
      bottom: rect.bottom - px(style.borderBottomWidth) - px(style.paddingBottom),
    };
  };
  const textBox = node => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode: text => text.textContent.trim() && live(text.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    const range = document.createRange();
    let rect;
    const add = next => {
      rect = rect ? { left: Math.min(rect.left, next.left), right: Math.max(rect.right, next.right),
        top: Math.min(rect.top, next.top), bottom: Math.max(rect.bottom, next.bottom) } : next;
    };
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      range.selectNodeContents(text);
      add(range.getBoundingClientRect());
    }
    // On an AI's page a label is generated content (ui/page-text.ts): its box is the text's box.
    for (const label of node.querySelectorAll('.page-label')) if (live(label)) add(label.getBoundingClientRect());
    return rect;
  };
  const centre = (a, b) => (a + b) / 2;
  const resolve = (node, property, value) => {
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;${property}:${value}`;
    node.append(probe);
    const result = getComputedStyle(probe)[property === 'background-color' ? 'backgroundColor' : property === 'color' ? 'color' : 'width'];
    probe.remove();
    return result;
  };
  const edges = style => ['Top', 'Right', 'Bottom', 'Left'].some(side => px(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none');

  // Controls: symmetric padding, label or symbol centred in the control.
  const controls = all('button, .action, .pill, .chip, .menu-trigger, .segmented .filter-pill span, .nav-item').filter(live)
    // Sidebar rows lead with their symbol: a child row is indented, a parent row keeps room for its disclosure chevron.
    .filter(node => !node.matches('.owner-cell, .memory-choice, .menu-item, .category-pill, .notice-x, .composer-send, .split-back, .pop-up-face, .sidebar-section .nav-item'));
  for (const control of controls) {
    const style = getComputedStyle(control);
    // Pills and pop-ups balance their ink optically, which the inset checks below measure instead.
    if (Math.abs(px(style.paddingLeft) - px(style.paddingRight)) > tolerance && !control.matches('.pill, .chip, .menu-trigger'))
      issues.push(`${name(control)}: padding ${style.paddingLeft} / ${style.paddingRight} is not symmetric`);
    if (Math.abs(px(style.paddingTop) - px(style.paddingBottom)) > tolerance)
      issues.push(`${name(control)}: block padding ${style.paddingTop} / ${style.paddingBottom} is not symmetric`);
    const inner = contentBox(control);
    const text = textBox(control);
    const glyphs = [...control.querySelectorAll('svg')].filter(live);
    if (text && text.bottom - text.top <= inner.bottom - inner.top + tolerance &&
        Math.abs(centre(text.top, text.bottom) - centre(inner.top, inner.bottom)) > tolerance)
      issues.push(`${name(control)}: label is ${(centre(text.top, text.bottom) - centre(inner.top, inner.bottom)).toFixed(2)} px off the vertical centre`);
    if (!text && glyphs.length === 1) {
      const glyph = box(glyphs[0]);
      const outer = box(control);
      const dx = centre(glyph.left, glyph.right) - centre(outer.left, outer.right);
      const dy = centre(glyph.top, glyph.bottom) - centre(outer.top, outer.bottom);
      if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) issues.push(`${name(control)}: symbol is ${dx.toFixed(2)}, ${dy.toFixed(2)} px off centre`);
    }
    if (text && glyphs.length === 1) {
      // Measure the drawn shape, not the symbol's padded viewBox.
      const glyph = box(glyphs[0].querySelector('path, polyline') ?? glyphs[0]);
      const outer = box(control);
      // A symbol beside a label sits on the label's centre line.
      const dy = centre(glyph.top, glyph.bottom) - centre(text.top, text.bottom);
      if (Math.abs(dy) > 1) issues.push(`${name(control)}: symbol is ${dy.toFixed(2)} px off the label's centre line`);
      // A pop-up's chevron sits as far from the trailing edge as the label from the leading edge.
      if (control.matches('.menu-trigger') && glyph.left > text.right) {
        const lead = text.left - outer.left;
        const trail = outer.right - glyph.right;
        if (Math.abs(lead - trail) > 1.5) issues.push(`${name(control)}: label inset ${lead.toFixed(1)} px against chevron inset ${trail.toFixed(1)} px`);
      }
    }
    if (text && !glyphs.length && style.justifyContent === 'center' && text.right - text.left < inner.right - inner.left - 1) {
      const dx = centre(text.left, text.right) - centre(inner.left, inner.right);
      if (Math.abs(dx) > tolerance) issues.push(`${name(control)}: label is ${dx.toFixed(2)} px off the horizontal centre`);
    }
  }

  // Pop-up buttons (macOS 27): a menu pop-up or a select. The title and chevron.up.chevron.down (never a ▼) sit on the
  // control's centre line to ±0.5 px, the chevrons' ink sits as far from the trailing edge as the title from the leading
  // one, and the control is the secondary button fill (lifted on a grouped row). A pull-down keeps its single down chevron.
  for (const control of all('.menu-trigger.form-popup, select').filter(live)) {
    const outer = box(control);
    const select = control.matches('select');
    const face = select ? control.querySelector(':scope > .pop-up-face') : control;
    const glyphs = face && live(face) ? [...face.querySelectorAll('svg')].filter(live) : [];
    const pull = !select && !control.matches('.pop-up');
    if (select && CSS.supports('appearance', 'base-select') && getComputedStyle(control, '::picker-icon').display !== 'none')
      issues.push(`${name(control)}: the pop-up select draws the browser's ▼`);
    if (!face || !live(face)) continue;
    if (glyphs.length !== 1 || glyphs[0].matches('.pop-up-chevrons') === pull) {
      issues.push(`${name(control)}: a ${pull ? 'pull-down needs one down chevron' : 'pop-up needs chevron.up.chevron.down'}`);
      continue;
    }
    const style = getComputedStyle(control);
    // Loop 4 design P1-2: a pop-up is the one secondary push button. On a grouped row (Settings, the memory record, the
    // Edit sheet, the reveal; loop 5 journey P2-12) it is lifted off the group (the cell fill, a hairline and a 1-step
    // shadow); everywhere else it sits on the secondary fill, edgeless.
    const lifted = control.matches('.settings-form .owner-cell > select, .settings-form .owner-cell > .menu-anchor > .menu-trigger, ' +
      '.owner .group-rows :is(select, .menu-trigger.form-popup):not(.plain)');
    if (edges(style) || !lifted && style.boxShadow !== 'none') issues.push(`${name(control)}: the pop-up draws an edge`);
    const fills = (lifted ? ['var(--cell)', 'var(--button-secondary-hover)'] : ['var(--btn2)', 'var(--button-secondary-hover)'])
      .map(value => resolve(control.parentElement, 'background-color', value));
    if (!fills.includes(style.backgroundColor)) issues.push(`${name(control)}: the pop-up is not on the secondary button fill`);
    if (lifted && style.boxShadow === 'none') issues.push(`${name(control)}: the pop-up on a grouped row is not lifted off the group`);
    const title = textBox(select ? control.querySelector('selectedcontent') ?? face : face);
    const ink = box(glyphs[0].querySelector('path'));
    if (!title) continue;
    for (const [part, rect] of pull ? [['title', title]] : [['title', title], ['chevron', ink]]) {
      const dy = centre(rect.top, rect.bottom) - centre(outer.top, outer.bottom);
      if (Math.abs(dy) > tolerance) issues.push(`${name(control)}: the pop-up ${part} is ${dy.toFixed(2)} px off the vertical centre`);
    }
    // A pull-down's chevron sits on the title's x-height; the checks on every control above measure it.
    if (pull) continue;
    const rtl = style.direction === 'rtl';
    const lead = rtl ? outer.right - title.right : title.left - outer.left;
    const trail = rtl ? ink.left - outer.left : outer.right - ink.right;
    if (Math.abs(lead - trail) > tolerance) issues.push(`${name(control)}: pop-up title inset ${lead.toFixed(2)} px against chevron inset ${trail.toFixed(2)} px`);
  }

  // Every × on a card, ask or tip (the site's 18 px circle): a geometric cross whose ink is centred in its circle, and a
  // circle centred on its pill's text line and in the pill. Ink is the path's box; the cross is symmetric about it.
  for (const close of all('.notice-x').filter(live)) {
    const circle = box(close);
    const glyph = close.querySelector('svg');
    const path = glyph?.querySelector('path');
    const view = glyph?.getAttribute('viewBox')?.split(/\s+/u).map(Number);
    if (!path || getComputedStyle(glyph).display !== 'block' || !view || view[2] !== view[3]) {
      issues.push(`${name(close)}: the × is not a block SVG cross in a square box`);
      continue;
    }
    const ink = box(path);
    const dx = centre(ink.left, ink.right) - centre(circle.left, circle.right);
    const dy = centre(ink.top, ink.bottom) - centre(circle.top, circle.bottom);
    if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) issues.push(`${name(close)}: the × ink is ${dx.toFixed(2)}, ${dy.toFixed(2)} px off its circle's centre`);
    const pill = close.parentElement;
    if (!pill.matches('.pill')) continue;
    const outer = box(pill);
    const label = pill.querySelector('.pill-preview-label') ?? [...pill.children].find(child => child !== close && child.tagName === 'SPAN' && !child.matches('.chat-ask-label-hidden') && live(child));
    const line = label && textBox(label);
    const middle = centre(circle.top, circle.bottom);
    if (Math.abs(middle - centre(outer.top, outer.bottom)) > tolerance) issues.push(`${name(close)}: the × is ${(middle - centre(outer.top, outer.bottom)).toFixed(2)} px off its pill's centre`);
    if (line && Math.abs(middle - centre(line.top, line.bottom)) > tolerance) issues.push(`${name(close)}: the × is ${(middle - centre(line.top, line.bottom)).toFixed(2)} px off its pill's text line`);
    // The × sits in the pill's rounded end: as far from the end as from the top and bottom.
    const end = getComputedStyle(pill).direction === 'rtl' ? circle.left - outer.left : outer.right - circle.right;
    const top = circle.top - outer.top;
    if (Math.abs(end - top) > tolerance) issues.push(`${name(close)}: the × is ${end.toFixed(2)} px from the pill's end but ${top.toFixed(2)} px from its top`);
  }

  // TipKit's TipView: symmetric insets, the symbol and × on the title's first line, the message straight under the
  // title, and plain-weight actions after a hairline.
  for (const tip of all('.guidance-tip').filter(live)) {
    const style = getComputedStyle(tip);
    const insets = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(px);
    if (Math.max(...insets) - Math.min(...insets) > tolerance) issues.push(`${name(tip)}: tip insets ${insets.join(' / ')} are not symmetric`);
    const title = tip.querySelector(':scope > h2');
    const message = tip.querySelector(':scope > p');
    const range = document.createRange();
    range.selectNodeContents(title);
    const first = range.getClientRects()[0];
    const titleBox = box(title);
    const lineHeight = px(getComputedStyle(title).lineHeight);
    const line = { top: titleBox.top, bottom: titleBox.top + lineHeight };
    if (!first) continue;
    // A tip folded over a row with its own × has none (loop-2 P2-2), so only a shown × is measured.
    for (const part of [tip.querySelector(':scope > .symbol'), tip.querySelector(':scope > .tip-dismiss')].filter(part => part?.checkVisibility())) {
      const offset = centre(box(part).top, box(part).bottom) - centre(line.top, line.bottom);
      if (Math.abs(offset) > tolerance) issues.push(`${name(tip)}: ${part.matches('.symbol') ? 'the symbol' : 'the ×'} is ${offset.toFixed(2)} px off the title's first line`);
    }
    if (message && Math.abs(box(message).top - titleBox.bottom) > tolerance) issues.push(`${name(tip)}: the message is ${(box(message).top - titleBox.bottom).toFixed(2)} px below the title`);
    const row = tip.querySelector(':scope > .tip-actions');
    if (row) {
      if (px(getComputedStyle(row).borderTopWidth) <= 0) issues.push(`${name(tip)}: the actions have no hairline above them`);
      for (const action of row.querySelectorAll('button')) {
        if (getComputedStyle(action).fontWeight !== '400') issues.push(`${name(action)}: a tip action is not plain weight`);
      }
      const bottom = textBox(row);
      if (bottom && Math.abs(box(tip).bottom - px(style.paddingBottom) - bottom.bottom) > 2) issues.push(`${name(tip)}: the actions do not end at the tip's inset`);
    }
  }

  // Rows and toolbars: controls side by side share one height, one centre line and one type size.
  const rows = all('.owner-toolbar, .memory-column-toolbar, .nudge-row, .receipt-filters, .actions, .setup-actions, .sheet-actions, .alert-actions, .chat-ask, .row-accessory, .owner-cell')
    .filter(live);
  const rowControl = ':scope > :is(button, .action, .menu-anchor > .menu-trigger, .segmented, .search-field > input, input[type=search]), :scope > .menu-anchor > .menu-trigger, :scope > .search-field > input, :scope > .activity-switchers > :is(.menu-anchor > .menu-trigger, .search-field > input)';
  for (const row of rows) {
    const members = [...row.querySelectorAll(rowControl)].filter(live)
      .filter(node => !node.matches('.chat-ask-dismiss, .tip-dismiss, .detail-back, .quiet-action, .plain:not(.menu-trigger)'));
    if (members.length < 2) continue;
    const sized = members.map(node => ({ node, rect: box(node), font: getComputedStyle(node).fontSize }));
    const lines = [];
    for (const item of sized) {
      const line = lines.find(group => Math.abs(centre(group[0].rect.top, group[0].rect.bottom) - centre(item.rect.top, item.rect.bottom)) < item.rect.height / 2);
      if (line) line.push(item); else lines.push([item]);
    }
    for (const line of lines.filter(group => group.length > 1)) {
      const [first] = line;
      for (const item of line.slice(1)) {
        if (Math.abs(item.rect.height - first.rect.height) > tolerance)
          issues.push(`${name(row)}: ${name(item.node)} is ${item.rect.height} px tall beside ${name(first.node)} at ${first.rect.height} px`);
        else if (Math.abs(centre(item.rect.top, item.rect.bottom) - centre(first.rect.top, first.rect.bottom)) > tolerance)
          issues.push(`${name(row)}: ${name(item.node)} is off the row's centre line`);
        if (item.font !== first.font && !item.node.matches('input'))
          issues.push(`${name(row)}: ${name(item.node)} uses ${item.font} beside ${first.font}`);
      }
    }
  }

  // Sheet footers (HIG Sheets, loop 3 P1-3): never three buttons; at most one leading and one default, on one line.
  for (const footer of all('dialog[open] .sheet-actions, .setup-actions').filter(live)) {
    const buttons = [...footer.querySelectorAll(':scope > :is(button, a.action, .action)')].filter(live);
    if (buttons.length > 2) issues.push(`${name(footer)}: the footer holds ${buttons.length} buttons`);
    const tops = new Set(buttons.map(node => Math.round(centre(box(node).top, box(node).bottom))));
    if (tops.size > 1) issues.push(`${name(footer)}: the footer's buttons wrap onto ${tops.size} lines`);
  }

  // Menus: items share one height and their highlight is concentric with the menu.
  for (const menu of all('.menu-items').filter(live)) {
    const items = [...menu.querySelectorAll(':scope > .menu-item')].filter(live);
    const heights = new Set(items.map(item => Math.round(box(item).height * 2) / 2));
    if (heights.size > 1) issues.push(`${name(menu)}: menu items have heights ${[...heights].join(', ')}`);
    const outer = px(getComputedStyle(menu).borderTopLeftRadius);
    const inset = px(getComputedStyle(menu).paddingTop);
    for (const item of items) {
      if (Math.abs(px(getComputedStyle(item).borderTopLeftRadius) - (outer - inset)) > tolerance)
        issues.push(`${name(item)}: highlight radius is not concentric with the menu`);
      const label = item.querySelector('.menu-label');
      const text = label && textBox(label);
      const inner = box(item);
      if (text && Math.abs(centre(text.top, text.bottom) - centre(inner.top, inner.bottom)) > tolerance)
        issues.push(`${name(item)}: menu label is off centre`);
    }
  }

  // A selected segment is a fill, never an outline that reads as a focus ring.
  for (const segment of all('.segmented input:checked + span').filter(live)) {
    if (getComputedStyle(segment).boxShadow !== 'none') issues.push(`${name(segment)}: the selected segment draws an outline`);
  }

  // Focus rings are for the keyboard: nothing shows one before a key is pressed. Text fields keep
  // their focus as macOS does; a checkbox or switch is a control like any button.
  for (const node of all(':focus-visible:not(input:is([type=text], [type=password], [type=search], [type=email], [type=url], :not([type])), textarea, [contenteditable])')) {
    const style = getComputedStyle(node);
    if (style.outlineStyle !== 'none' && px(style.outlineWidth) > 0 && !window.bleibKeyboardUsed)
      issues.push(`${name(node)}: shows a focus ring without keyboard use`);
  }
  // Concentric corners (macOS 27): a rounded child set in from a rounded parent by an even, small inset takes the
  // parent's radius minus that inset. Capsules and circles keep their own shape.
  const radius = node => px(getComputedStyle(node).borderTopLeftRadius);
  // Only drawn corners count: a fill, an edge or a shadow.
  const drawn = node => {
    const style = getComputedStyle(node);
    return !/^(?:transparent|rgba\(0, 0, 0, 0\))$/u.test(style.backgroundColor) || px(style.borderTopWidth) > 0 || style.boxShadow !== 'none';
  };
  const rounded = node => {
    if (!drawn(node)) return false;
    const r = radius(node);
    const { width, height } = box(node);
    return r > 0 && r < Math.min(width, height) / 2 - 0.5;
  };
  for (const child of all('*').filter(live).filter(rounded)) {
    let parent = child.parentElement ?? (child.parentNode instanceof ShadowRoot ? child.parentNode.host : null);
    while (parent && !(radius(parent) > 0 && drawn(parent))) parent = parent.parentElement;
    if (!parent || !live(parent)) continue;
    const outer = box(parent);
    const inner = box(child);
    const style = getComputedStyle(parent);
    const dx = inner.left - outer.left - px(style.borderLeftWidth);
    const dy = inner.top - outer.top - px(style.borderTopWidth);
    if (dx < 0 || dy < 0 || dx > 12.5 || Math.abs(dx - dy) > 0.5) continue;
    const expected = radius(parent) - dx;
    if (expected > 0 && Math.abs(radius(child) - expected) > 1)
      issues.push(`${name(child)}: corner ${radius(child)} px is not concentric with its parent (${radius(parent)} − ${dx.toFixed(1)} = ${expected.toFixed(1)} px)`);
  }
  // macOS 27 hides menu item icons: commands are text-led, and only a check or a key equivalent sits beside a label.
  for (const item of all('[role=menu] :is([role=menuitem], [role=menuitemradio])').filter(live)) {
    if (item.querySelector('svg, img')) issues.push(`${name(item)}: a menu command shows a symbol`);
  }
  // Toolbar search (macOS 27) and counted pills: a fill and no edge, no ring but the keyboard's, the glyph centred.
  const ringed = node => {
    const style = getComputedStyle(node);
    return style.outlineStyle !== 'none' && px(style.outlineWidth) > 0;
  };
  for (const field of all('.search-field > input').filter(live)) {
    const style = getComputedStyle(field);
    const rect = box(field);
    if (edges(style) || style.boxShadow !== 'none') issues.push(`${name(field)}: the search field draws an edge`);
    if (style.backgroundColor !== resolve(field.parentElement, 'background-color', 'var(--fill)')) issues.push(`${name(field)}: the search field is not on the quiet fill`);
    if (px(style.borderTopLeftRadius) < rect.height / 2 - tolerance) issues.push(`${name(field)}: the search field is not a capsule`);
    if (Math.abs(rect.height - px(resolve(field.parentElement, 'width', 'var(--control-height)'))) > tolerance)
      issues.push(`${name(field)}: the search field is ${rect.height} px tall, not the regular control height`);
    if (ringed(field) && (!field.matches(':focus-visible, [data-state=focus]') || field.hasAttribute('data-initial-focus')))
      issues.push(`${name(field)}: the search field shows a ring without typing`);
    const glyph = field.parentElement.querySelector(':scope > .owner-icon');
    if (glyph && live(glyph)) {
      const dy = centre(box(glyph).top, box(glyph).bottom) - centre(rect.top, rect.bottom);
      if (Math.abs(dy) > tolerance) issues.push(`${name(field)}: the magnifier is ${dy.toFixed(2)} px off the field's centre`);
      if (getComputedStyle(glyph).color !== resolve(field.parentElement, 'color', 'var(--label-2)')) issues.push(`${name(field)}: the magnifier is not secondary ink`);
    }
  }
  for (const control of all('.category-pill').filter(live)) {
    const pill = control.querySelector(':scope > .pill');
    if (!pill) continue;
    const style = getComputedStyle(control);
    const look = getComputedStyle(pill);
    if (!/^(?:transparent|rgba\(0, 0, 0, 0\))$/u.test(style.backgroundColor) || style.boxShadow !== 'none' || edges(style) || ringed(control))
      issues.push(`${name(control)}: the pill's target draws around the pill`);
    if (edges(look) || look.boxShadow !== 'none') issues.push(`${name(control)}: the pill draws an edge or ring`);
    if (ringed(pill) && !control.matches('[data-state=focus]') && !(control.matches(':focus-visible') && window.bleibKeyboardUsed)) issues.push(`${name(control)}: the pill shows a focus ring without keyboard use`);
    const selected = control.getAttribute('aria-pressed') === 'true';
    const fills = (selected ? ['var(--selection-fill)', 'var(--selection-fill-hover)', 'var(--selection-fill-pressed)'] : ['var(--fill)', 'var(--fill-hover)', 'var(--fill-pressed)'])
      .map(value => resolve(control, 'background-color', value));
    if (!fills.includes(look.backgroundColor)) issues.push(`${name(control)}: the ${selected ? 'selected' : 'unselected'} pill fill is ${look.backgroundColor}`);
    if (selected && look.color !== resolve(control, 'color', 'var(--selection-ink)')) issues.push(`${name(control)}: the selected pill text is ${look.color}`);
    const dy = centre(box(pill).top, box(pill).bottom) - centre(box(control).top, box(control).bottom);
    if (Math.abs(dy) > tolerance) issues.push(`${name(control)}: the pill is ${dy.toFixed(2)} px off its target's centre`);
  }
  return issues;
}
