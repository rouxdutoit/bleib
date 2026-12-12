export function componentBounds(surface = document.body) {
  const issues = [];
  const live = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible' &&
    !node.closest('[hidden], details:not([open]) :not(summary, summary *)');
  const outside = (box, frame) => box.left < frame.left - 1 || box.right > frame.right + 1 ||
    box.top < frame.top - 1 || box.bottom > frame.bottom + 1;
  const label = node => node.getAttribute('aria-label') || node.getAttribute('data-symbol') ||
    node.getAttribute('class') || node.tagName;
  const cap = (icon, token) => {
    const sample = document.createElement('span');
    sample.style.cssText = 'position:absolute;visibility:hidden;padding:0;border:0;margin:0;width:var(' + token + ')';
    icon.parentElement.append(sample);
    const size = sample.getBoundingClientRect().width;
    sample.remove();
    return size;
  };
  for (const icon of [...surface.querySelectorAll('svg, img.provider-icon')].filter(live)) {
    const box = icon.getBoundingClientRect();
    const token = icon.matches('.brand-lockup') ? '--brand-lockup-width' :
      icon.matches('.chat-ask > .brand-mark, .chat-ask > .chat-ask-symbol, .composer-use > .brand-mark') ? '--chat-ask-mark' :
      icon.matches('.chat-suggestion .bleib-card-mark .brand-mark') ? '--notice-header-mark' :
      icon.matches('.private-tile > .brand-mark') ? '--private-mark' :
      icon.matches(':is(.more-menu, .add-menu) .button-icon') ? '--compact-glyph' :
      icon.matches('.notice-x .cross-glyph') ? '--notice-x-glyph' :
      icon.matches('.button-icon, .caps-lock-symbol') ? '--button-icon-size' :
      icon.matches('.composer-send svg') ? '--composer-icon' :
      icon.matches('.search-field .owner-icon') ? '--search-glyph' :
      icon.matches('.sharing-dialog .sheet-header > .owner-icon') ? '--space-8' :
      icon.matches('.sheet-title-row > .reveal-glyph') ? '--reveal-mark' :
      icon.matches('.alert-glyph') ? '--alert-glyph' :
      icon.matches('.request-card > .owner-icon') ? '--target-accessory' :
      icon.matches('.encryption-note .owner-icon, .widget-privacy .owner-icon, .receipt-withheld .owner-icon') ? '--compact-glyph' :
      icon.matches('.file-selection .tick') ? '--target-accessory' :
      icon.matches('.success-moment > .tick') ? '--space-8' :
      icon.matches('.import-checklist-state > .tick') ? '--checkbox-glyph' :
      // Bring your memories' tiles size their mark and check badge by their own tokens (design.css).
      icon.matches('.import-tile-badge > .tick') ? '--import-tile-badge' :
      icon.matches('.import-tile-logo') ? '--import-tile-logo' :
      icon.matches('.chat-add .chat-title .tick') ? '--owner-glyph' :
      icon.matches('.tick') ? '--button-icon-size' :
      icon.matches('.pill .symbol') ? '--memory-pill-icon' :
      icon.matches('.owner-icon') ? '--owner-glyph' : '--symbol-size';
    const size = cap(icon, token);
    const maxHeight = icon.matches('.brand-lockup') ? cap(icon, '--brand-lockup-height') : icon.matches('.brand-mark') ? size * 90 / 80 : size;
    if (icon.matches('.search-field .owner-icon') && (Math.abs(box.width - size) > 0.5 || Math.abs(box.height - size) > 0.5)) {
      issues.push(`${label(icon)} must fill its search glyph token`);
    }
    if (box.width > size + 0.5 || box.height > maxHeight + 0.5) issues.push(`${label(icon)} exceeds ${token} (${box.width} × ${box.height})`);
    const component = icon.closest('.search-field, button, .pill, .chat-title, .owner-cell');
    if (component && outside(box, component.getBoundingClientRect())) issues.push(`${label(icon)} overflows its component`);
  }
  for (const box of [...surface.querySelectorAll('.search-field, .form-popup, .import-review-row, .category-pill, .site-composer')].filter(live)) {
    const frame = box.getBoundingClientRect();
    for (const child of [...box.children].filter(live)) {
      if (outside(child.getBoundingClientRect(), frame)) issues.push(`${label(child)} overflows ${label(box)}`);
    }
  }
  const asks = [...(surface.matches('.chat-ask') ? [surface] : []), ...surface.querySelectorAll('.chat-ask')];
  for (const row of asks.filter(live)) {
    const frame = row.getBoundingClientRect();
    const anchored = row.closest('[data-composer-attached]');
    const limit = anchored && parseFloat(getComputedStyle(anchored).getPropertyValue('--composer-width'));
    // Everyday suggestions use the site's two-line header and separate details, at every width. Warnings have no
    // details and keep the compact row with its leading symbol.
    if (row.matches('.chat-suggestion')) {
      const head = row.querySelector(':scope > .chat-ask-head');
      const tile = head?.querySelector(':scope > .bleib-card-mark');
      const title = head?.querySelector(':scope > .chat-title');
      const sub = head?.querySelector(':scope > .chat-ask-sub');
      const info = row.querySelector(':scope > .chat-ask-info');
      const commands = head?.querySelector(':scope > .chat-ask-actions');
      const pills = [...(info?.querySelectorAll('.pill') ?? [])].filter(live);
      if (!head || !tile || !title || !sub?.textContent.trim() || !commands || !info || !live(title) || !live(sub) ||
          tile.getBoundingClientRect().width !== cap(tile, '--notice-header-tile') ||
          tile.getBoundingClientRect().height !== cap(tile, '--notice-header-tile') ||
          pills.some(pill => pill.getBoundingClientRect().top < head.getBoundingClientRect().bottom + cap(row, '--bleib-card-gap') - 0.5) ||
          [...row.querySelectorAll('button')].filter(live).some(control => !control.closest('.menu-items') && outside(control.getBoundingClientRect(), frame)) ||
          limit && frame.width > limit + 0.5 || row.querySelector('.receipt-popover, .composer-control, .menu-trigger:not(.more-menu)')) {
        issues.push('chat suggestion must show the website header above its details, with every action inside the composer width');
      }
      continue;
    }
    // A warning leads with its symbol instead of the mark (P2-18); either is 16 px.
    const mark = row.querySelector(':scope > svg.brand-mark, :scope > svg.chat-ask-symbol');
    if (frame.height > 44 || (limit && frame.width > limit + 0.5) ||
        !['group', 'toolbar'].includes(row.getAttribute('role') ?? '') || !row.getAttribute('aria-label') || mark?.getBoundingClientRect().width !== 16 ||
        row.querySelector('.receipt-popover, .composer-control, .menu-trigger:not(.more-menu)') ||
        [...row.querySelectorAll('.more-menu')].some(more => more.getBoundingClientRect().width !== cap(more, '--target-accessory') ||
          more.getBoundingClientRect().height !== cap(more, '--chat-ask-button-height')) ||
        [...row.querySelectorAll(':scope > .chat-ask-dismiss')].some(close => close.getBoundingClientRect().height !== cap(close, '--notice-x')) ||
        [...row.querySelectorAll(':scope > button')].some(button => outside(button.getBoundingClientRect(), frame))) {
      issues.push('compact chat ask must stay within 44 px and the composer width, with no receipt in the row');
    }
  }
  if (surface.matches('body.popup')) {
    const frame = surface.getBoundingClientRect();
    for (const node of [...surface.querySelectorAll('*')].filter(live)) {
      if (node instanceof SVGElement && node.tagName !== 'svg') continue;
      const box = node.getBoundingClientRect();
      if (box.width > frame.width + 1 || box.height > frame.height + 1 ||
          box.left < frame.left - 1 || box.right > frame.right + 1) issues.push(`${label(node)} overflows the action popup`);
    }
    for (const row of [...surface.querySelectorAll('.module-list > button')].filter(live)) {
      if (getComputedStyle(row).backdropFilter !== 'none') issues.push(`${label(row)} blurs the action popup`);
    }
  }
  for (const heading of surface.querySelectorAll('h1, .owner-logo')) {
    // The toolbar popup has the compact mark and wordmark specified by blueprint 09; popupMetrics checks their size.
    if (heading.textContent.trim() === 'bleib' && !heading.matches('.popup .popup-header > .module-title')) {
      issues.push('Use the outlined bleib lockup for brand headings');
    }
    const lockup = heading.querySelector('.brand-lockup');
    if (lockup && (lockup.getAttribute('aria-label') !== 'bleib' || lockup.querySelector('text') || lockup.querySelectorAll('path').length !== 6)) {
      issues.push('The bleib lockup must use the accessible outlined brand asset');
    }
  }
  return issues;
}
