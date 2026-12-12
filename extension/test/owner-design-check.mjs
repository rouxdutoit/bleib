import { readFile } from 'node:fs/promises';

const map = await readFile(new URL('../src/ui/owner-symbols.ts', import.meta.url), 'utf8');
export const ownerSymbols = Object.fromEntries([...map.matchAll(/^  (\w+): '(\w+)',/gmu)].map(([, meaning, glyph]) => [meaning, glyph]));

export async function checkOwnerDesign(surface) {
  const owner = await surface.evaluate(body => body.classList.contains('owner'));
  return [...await ownerIssues(surface), ...owner ? await surface.page().evaluate(sidebarIssues) : [],
    ...owner ? await surface.page().evaluate(selectedGlyphIssues) : []];
}

// Keep monochrome provider marks legible on the dark and light selection fills.
export function selectedGlyphIssues() {
  const selected = ':is([aria-pressed="true"], [aria-current]:not([aria-current="false"]), [aria-selected="true"])';
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  return [...document.querySelectorAll(`${selected} .provider-icon:is([data-brand="openai"], [data-brand="gemini"])`)]
    .filter(glyph => glyph.getClientRects().length && getComputedStyle(glyph).filter.includes('invert') !== dark)
    .map(glyph => `${glyph.dataset.brand} mark in a selected row does not take the selection ink`);
}

async function ownerIssues(surface) {
  return surface.evaluate((body, symbols) => {
    if (!body.classList.contains('owner')) return [];
    const issues = [];
    const transparent = 'rgba(0, 0, 0, 0)';
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    const find = selector => [...body.querySelectorAll(selector)].filter(visible);
    const same = (a, b) => Math.abs(a - b) <= 1;
    const problem = (node, reason) => issues.push((node.getAttribute('aria-label') || node.textContent.trim().slice(0, 44) ||
      node.getAttribute('data-symbol') || node.className) + ' ' + reason);
    const probe = document.createElement('span');
    body.append(probe);
    probe.style.backgroundColor = 'var(--selection-fill)';
    probe.style.width = 'var(--form-width)';
    const selection = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = 'var(--fill)';
    const inactiveSelection = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = 'var(--ink)';
    const focusFill = getComputedStyle(probe).backgroundColor;
    const formLimit = parseFloat(getComputedStyle(probe).width);
    probe.style.width = 'var(--toolbar-height)';
    const toolbarHeight = parseFloat(getComputedStyle(probe).width);
    probe.style.width = 'var(--window-gutter)';
    const gutter = parseFloat(getComputedStyle(probe).width);
    probe.remove();

    const frame = body.querySelector('.owner-window');
    if (frame) {
      const sidebar = frame.querySelector('.owner-nav');
      const box = sidebar?.getBoundingClientRect();
      if (frame.querySelector(':scope > header') || find('.owner-toolbar').length > 1) problem(frame, 'repeats the window header');
      if (box && innerWidth >= 720 && (!same(box.top, 0) || !same(box.bottom, innerHeight))) problem(sidebar, 'sidebar does not fill the window');
      if (innerWidth >= 720 && !same(sidebar?.querySelector('.nav-item')?.getBoundingClientRect().top, toolbarHeight)) {
        problem(frame, 'sidebar starts after the shared toolbar band');
      }
      for (const toolbar of find('.owner-toolbar')) if (!same(toolbar.getBoundingClientRect().height, toolbarHeight) ||
          !same(toolbar.getBoundingClientRect().top, 0)) {
        problem(toolbar, 'must use the shared toolbar height');
      }
      const toolbarControls = find('.memory-column-toolbar :is(input, button)').filter(node =>
        !node.matches('.search-clear') && !node.closest('[role="menu"]'));
      const centers = toolbarControls.map(node => {
        const { top, height } = node.getBoundingClientRect();
        return top + height / 2;
      });
      if (centers.some(center => Math.abs(center - centers[0]) > 0.5)) problem(frame, 'toolbar center lines differ by more than 0.5 px');
      if (find('.memory-column-toolbar .destructive').length) problem(frame, 'destructive action in the toolbar');
      const detail = frame.querySelector('.memory-detail-content:has(.memory-detail-heading)');
      if (detail && (detail.querySelectorAll(':scope > .grouped-list').length !== 3 || detail.querySelector('.memory-detail-section'))) {
        problem(detail, 'detail rows must be inside three inset groups');
      }
    }

    for (const icon of find('.owner-icon')) {
      const style = getComputedStyle(icon);
      if (icon.closest('.icon-tile') || style.backgroundColor !== transparent || style.backgroundImage !== 'none' ||
        style.boxShadow !== 'none' || style.borderTopWidth !== '0px' || style.borderTopLeftRadius !== '0px') {
        problem(icon, 'symbol has a backing shape');
      }
    }
    for (const icon of find('[data-owner-symbol]')) {
      if (icon.dataset.symbol !== symbols[icon.dataset.ownerSymbol]) problem(icon, 'glyph does not match its meaning');
    }

    for (const item of find('.owner-nav .nav-item[aria-current="page"]')) {
      const style = getComputedStyle(item);
      // One accented selection at a time: while the content shows a selected row or a list has focus,
      // the sidebar's selection takes the inactive grey unless the sidebar itself has focus, as a macOS source list does.
      const window = item.closest('.owner-window');
      const contentInUse = window?.querySelector('.workspace .memory-choice[aria-pressed="true"], .split-view .owner-cell:focus');
      const fill = contentInUse && !window.querySelector('.owner-nav:focus-within') ? inactiveSelection : selection;
      if (style.backgroundColor !== fill || style.boxShadow !== 'none' || style.borderTopWidth !== '0px' ||
        parseFloat(style.borderTopLeftRadius) === 0) problem(item, 'requires a filled rounded selection without an outline');
      if (item.matches(':focus-visible') === (style.outlineStyle === 'none')) problem(item, 'focus ring must follow keyboard focus');
    }
    for (const row of find('.memory-choice[aria-pressed="true"]')) {
      const fill = row.closest('.owner-window')?.querySelector('.owner-nav:focus-within') ? inactiveSelection : selection;
      if (getComputedStyle(row).backgroundColor !== fill) problem(row, 'selected row must retain its fill under the pointer');
    }
    for (const menu of find('.menu-items')) {
      const items = [...menu.querySelectorAll('button:not(:disabled)')];
      const hovered = menu.hasAttribute('data-pointer-open') ? undefined : items.find(item => item.matches(':hover:not([aria-disabled=true])'));
      const luminance = value => {
        const parts = (value.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number);
        const channels = value.startsWith('color(srgb') ? parts : parts.map(part => part / 255);
        return channels.map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
          .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
      };
      for (const item of items) {
        const style = getComputedStyle(item);
        const ringed = item.matches(':focus-visible');
        const expected = ringed ? focusFill : item === hovered ? selection : transparent;
        if (style.backgroundColor !== expected || style.outlineStyle !== 'none' || style.boxShadow !== 'none' || (ringed && style.opacity !== '1')) {
          problem(item, 'menu must distinguish keyboard focus and pointer hover with fills');
        }
        if (ringed) {
          const [high, low] = [luminance(style.backgroundColor), luminance(getComputedStyle(menu).backgroundColor)].sort((a, b) => b - a);
          if ((high + 0.05) / (low + 0.05) < 3) problem(item, 'keyboard focus must contrast at least 3:1 with the menu surface');
        }
        if (item.matches('[aria-checked]') && item.querySelector('.menu-check')?.textContent.trim() !==
          (item.getAttribute('aria-checked') === 'true' ? '✓' : '')) problem(item, 'menu selection must follow its checkmark');
      }
    }

    for (const group of find('.grouped-list')) {
      const heading = group.querySelector(':scope > .group-heading');
      const rows = group.querySelector(':scope > .group-rows');
      // A heading is optional (System Settings groups a lone drill-down row without one), but sits above the rows.
      if (!rows || heading && (heading.nextElementSibling !== rows ||
          heading.getBoundingClientRect().bottom > rows.getBoundingClientRect().top) ||
          getComputedStyle(group).backgroundColor !== transparent) {
        problem(group, 'section heading must sit above the rounded rows');
        continue;
      }
      if (group.querySelector('.list-count') || parseFloat(getComputedStyle(rows).borderTopLeftRadius) === 0) {
        problem(group, 'group anatomy includes an extra count or square corners');
      }
      const cells = [...rows.children].filter(visible);
      let leading;
      for (const [index, wrapper] of cells.entries()) {
        const cell = wrapper.matches('.owner-cell') ? wrapper : wrapper.querySelector(':scope > .owner-cell');
        // An empty group's one quiet line has no symbol or label by design.
        if (cell?.matches('.placeholder-row')) continue;
        const textOnly = rows.classList.contains('text-rows');
        const [first, second] = cell?.children ?? [];
        const label = textOnly ? first : second;
        if (!label?.matches('.cell-copy') || !textOnly && !first?.matches('svg.row-symbol, img.row-symbol')) {
          problem(wrapper, textOnly ? 'text-only row needs a leading label' : 'row needs a leading symbol and label');
          continue;
        }
        const normalize = text => text.trim().toLocaleLowerCase(document.documentElement.lang);
        const secondary = label.querySelector(':scope > .secondary');
        if (heading && secondary && secondary.textContent.split('·').some(text => normalize(text) === normalize(heading.textContent))) {
          problem(cell, 'secondary text must not repeat the section heading');
        }
        // Rows read from their start edge: the left, or the right in a right-to-left layout.
        const rtl = getComputedStyle(cell).direction === 'rtl';
        const start = rtl ? label.getBoundingClientRect().right : label.getBoundingClientRect().left;
        leading ??= start;
        if (!same(leading, start)) problem(cell, 'row label does not align with its group');
        if (index && !wrapper.previousElementSibling?.hidden) {
          const inset = parseFloat(getComputedStyle(wrapper, '::before').insetInlineStart);
          const edge = rtl ? wrapper.getBoundingClientRect().right - inset : wrapper.getBoundingClientRect().left + inset;
          if (!same(edge, start)) problem(cell, 'separator does not start at the label');
        }
      }
    }
    for (const split of find('.split-view')) {
      const list = split.querySelector('.split-list');
      const detail = split.querySelector('.split-detail');
      const bounds = split.getBoundingClientRect();
      const pane = list?.getBoundingClientRect();
      const right = detail?.getBoundingClientRect();
      // An empty split (Review, Activity and an empty Your bleib) is one full-width pane with one empty state.
      if (split.matches('[data-empty]')) {
        if (!pane || !same(pane.left, bounds.left) || !same(pane.right, bounds.right) || right?.width ||
            [...split.querySelectorAll('.empty-state')].filter(node => node.checkVisibility()).length !== 1) {
          problem(split, 'an empty split shows one full-width pane');
        }
        continue;
      }
      const gauge = document.createElement('span');
      gauge.style.inlineSize = 'var(--memory-list-width)';
      gauge.hidden = true;
      split.append(gauge);
      const expected = parseFloat(getComputedStyle(gauge).inlineSize);
      gauge.remove();
      if (!pane || !right || !same(pane.left, bounds.left) || !same(pane.right, right.left) ||
          !same(right.right, bounds.right) || !same(pane.width, expected) || pane.width < 320 || pane.width > 380) {
        problem(split, 'split view requires a 320–380 px list and remaining detail pane');
      }
      const active = list?.querySelector('.category-pill[aria-pressed="true"] .pill > span')?.textContent;
      for (const control of split.querySelectorAll('.category-pill')) {
        if (!control.querySelector('[data-ui="pill"]')) problem(control, 'category filter must use a shared pill');
      }
      for (const control of split.querySelectorAll('[aria-haspopup="menu"]:not([hidden])')) {
        if (!control.matches('.menu-trigger, .menu-item')) problem(control, 'pull-down must use the shared menu');
      }
      for (const row of split.querySelectorAll('.memory-row')) {
        const rect = row.getBoundingClientRect();
        const [main, secondary, extra] = row.querySelectorAll('.cell-copy > *');
        if (!main?.matches('strong') || !main.textContent.trim() || extra ||
            secondary && (!secondary.matches('.secondary') || !secondary.textContent.trim())) {
          problem(row, 'memory row needs one title and optional metadata');
        }
        if (row.querySelector('.chevron')) problem(row, 'desktop memory rows cannot have disclosure chevrons');
        if (!pane || rect.right > pane.right + 1 || rect.left < pane.left - 1) problem(row, `memory row ${rect.left}–${rect.right} exceeds its list pane ${pane?.left}–${pane?.right}`);
        if (main && getComputedStyle(main).textOverflow !== 'ellipsis') problem(row, 'memory title must truncate');
        if (active && secondary?.textContent.split('·').some(value => value.trim() === active)) {
          problem(row, 'secondary text must not repeat the active category');
        }
      }
    }
    for (const form of find('.settings-form')) {
      const toolbar = find('.owner-toolbar')[0];
      const title = toolbar?.querySelector('h1');
      const overview = form.dataset.settingsPane === 'overview';
      const selected = body.querySelector('.owner-nav [aria-current="page"]')?.textContent?.trim();
      if (!title || !selected || document.title !== title.textContent + ' — bleib' ||
          (overview ? title.textContent !== selected : !toolbar?.querySelector('.detail-back'))) {
        problem(form, 'settings title, sidebar selection and detail navigation must agree');
      }
      if (form.querySelector('details:not([data-provider-steps])') ||
          form.querySelector('[data-provider-steps] :is(button, a, input)') ||
          (!overview && form.querySelector('[data-settings-link]'))) {
        problem(form, 'settings must open in a separate pane');
      }
      // System Settings: the isolated red Delete Everything group has no heading, and rows say "switch", never "provider".
      if (overview && form.querySelector('.grouped-list:has(.destructive) > .group-heading')) problem(form, 'Delete Everything must stand without a heading');
      if (overview && /provider|anbieter/iu.test(form.textContent)) problem(form, 'settings rows must not say provider');
      if (!overview && !form.querySelector('.grouped-list') && form.dataset.settingsPane !== 'ais') {
        problem(form, 'settings details must use grouped rows');
      }
    }

    const workspace = body.querySelector('.owner-unlocked > .workspace:not(.gallery-grid)');
    if (workspace) {
      const app = workspace.parentElement.getBoundingClientRect();
      const rect = workspace.getBoundingClientRect();
      const nav = body.querySelector('.owner-nav')?.getBoundingClientRect();
      const width = rect.width - 2 * gutter;
      if (!nav || !same(nav.right, rect.left) || !same(app.right, rect.right)) problem(workspace, 'workspace must fill the pane beside the sidebar');
      for (const list of find('.receipt-list')) {
        if (!same(list.getBoundingClientRect().width, width)) problem(list, 'list must fill the content pane');
      }
      for (const form of find('.grouped-form')) {
        // Settings centres one readable column in the pane, as System Settings does (--settings-width).
        const gauge = document.createElement('span');
        gauge.style.cssText = 'display:block;inline-size:var(--form-width)';
        form.append(gauge);
        const limit = form.matches('.settings-form') ? gauge.getBoundingClientRect().width : formLimit;
        gauge.remove();
        const box = form.getBoundingClientRect();
        if (!same(box.width, Math.min(width, limit))) problem(form, 'form must use the readable limit');
        if (form.matches('.settings-form') && innerWidth >= 720 && !same(box.left + box.width / 2, rect.left + rect.width / 2)) {
          problem(form, 'settings content must be centred in its pane');
        }
      }
    }
    return issues;
  }, ownerSymbols);
}

// macOS 27 sidebar and Lock (HIG Sidebars, WWDC26 289). Runs inside the page, so the real-Chrome geometry gate uses it too.
export function sidebarIssues() {
  const issues = [];
  const frame = document.querySelector('.owner-window');
  const sidebar = frame?.querySelector('.owner-nav');
  if (!frame || !sidebar) return issues;
  const problem = (node, reason) => issues.push(`${(node.getAttribute('aria-label') || node.textContent.trim().slice(0, 44) || node.className)} ${reason}`);
  const probe = document.createElement('span');
  probe.style.width = 'var(--toolbar-height)';
  probe.style.color = 'var(--card)';
  sidebar.append(probe);
  const toolbarHeight = parseFloat(getComputedStyle(probe).width);
  const hover = getComputedStyle(probe).color;
  probe.remove();
  // Nothing critical at the foot: Lock ends the window toolbar (Passwords, Safari), centred on the toolbar line, at the
  // window's trailing edge and after every other toolbar item, with the browser key in its tooltip.
  const lock = frame.querySelector('.owner-toolbar > .toolbar-lock');
  if (!lock || !lock.checkVisibility()) problem(frame, 'needs the Lock toolbar button');
  else {
    const { top, height, bottom, right } = lock.getBoundingClientRect();
    if (Math.abs(top + height / 2 - toolbarHeight / 2) > 0.5) problem(lock, 'is off the toolbar centre line');
    if (bottom > toolbarHeight) problem(lock, 'sits below the toolbar band');
    if (lock.nextElementSibling) problem(lock, 'is not the toolbar’s last item');
    const trailing = [...frame.querySelectorAll('.owner-toolbar > :not(.detail-heading), .memory-column-toolbar button')]
      .filter(node => node !== lock && node.checkVisibility() && node.getBoundingClientRect().top < toolbarHeight);
    if (trailing.some(node => node.getBoundingClientRect().right > right)) problem(lock, 'has a toolbar item after it');
    if (!/^(?:Lock bleib|bleib sperren)\b/u.test(lock.title)) problem(lock, 'needs the “Lock bleib” tooltip');
  }
  if (sidebar.querySelector('.toolbar-lock, .sidebar-lock')) problem(frame, 'Lock is back in the sidebar');
  if (innerWidth < 720) return issues;
  // Accent-tinted symbols keep 3:1 on the sidebar and the hovered row (WCAG 1.4.11); the selected ink keeps 4.5:1 (1.4.3).
  const channels = value => {
    const srgb = value.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/u);
    if (srgb) return srgb.slice(1, 4).map(Number);
    return (value.match(/[\d.]+/gu) ?? []).slice(0, 3).map(part => Number(part) / 255);
  };
  const luminance = value => channels(value).map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  const surface = getComputedStyle(sidebar).backgroundColor;
  for (const item of sidebar.querySelectorAll('.nav-item')) {
    const glyph = item.querySelector('.owner-icon');
    const style = getComputedStyle(item);
    const current = item.getAttribute('aria-current') === 'page';
    // A translucent selection (the inactive grey while a list has focus) is measured over the sidebar it sits on.
    const alpha = Number(style.backgroundColor.match(/\/\s*([\d.]+)\)|rgba\([^)]*,\s*([\d.]+)\)/u)?.slice(1).find(Boolean) ?? 1);
    const under = channels(surface);
    const fill = alpha < 1 ? `rgb(${channels(style.backgroundColor).map((part, index) => (part * alpha + under[index] * (1 - alpha)) * 255).join(' ')})`
      : style.backgroundColor;
    if (current && contrast(style.color, fill) < 4.5) problem(item, 'selected sidebar ink is under 4.5:1');
    const tint = glyph && getComputedStyle(glyph).color;
    if (!current && tint && Math.min(contrast(tint, surface), contrast(tint, hover)) < 3) problem(item, 'sidebar symbol is under 3:1');
    if (!current && tint === style.color) problem(item, 'sidebar symbol is not in the accent colour');
    // Regular rows; the heavier weight only on the selected row.
    if (style.fontWeight !== (current ? '600' : '400')) problem(item, `sidebar row weight is ${style.fontWeight}`);
  }
  return issues;
}
