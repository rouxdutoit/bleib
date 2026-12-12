import assert from 'node:assert/strict';
import { componentBounds } from './component-bounds.mjs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { checkOwnerDesign, ownerSymbols } from './owner-design-check.mjs';
import { tokenEntries, readDesign } from './design-tokens.mjs';
import { titleCaseIssues } from './title-case.mjs';

const source = fileURLToPath(new URL('../src', import.meta.url));
const css = await readDesign();
const tokens = [...new Set(tokenEntries(css).map(([name]) => name))];
export const desktopSizes = [[1280, 800], [1440, 900]];
export const reviewSizes = [...desktopSizes, [360, 800]];
let desktopChecks = 0;
export const desktopChecksPassed = () => desktopChecks;

async function files(root) {
  const entries = await readdir(root, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? files(path) : path;
  }))).flat();
}

export async function checkStyleOwnership() {
  const glyphs = Object.values(ownerSymbols);
  assert.ok(glyphs.length && new Set(glyphs).size === glyphs.length, 'Each owner action needs a distinct symbol');
  for (const file of await files(source)) {
    const path = relative(source, file);
    if (path === 'ui/design.css') continue;
    assert.doesNotMatch(path, /\.css$/u, 'Use the shared design file');
    if (!path.endsWith('.ts') || path.startsWith('ui/')) continue;
    const content = await readFile(file, 'utf8');
    assert.doesNotMatch(content, /\.style\b|insertRule\s*\(|style\s*=|setAttribute\(\s*['"]style|\.createElement\(\s*['"](?:button|a|input|textarea|select|summary|dialog|progress)['"]/u, path);
  }
  const build = await readFile(new URL('../build.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(build, /<style\b|\bstyle\s*=/iu, 'Build templates use the same stylesheet');
}

export async function checkDesktopDesign(page, name, selector = 'body') {
  const layout = await page.locator(selector).evaluate(componentBounds);
  assert.deepEqual(layout, [], name + ' component bounds');
  const issues = await page.locator(selector).evaluate((surface, tokens) => {
    const root = surface.getRootNode();
    const guideIssues = [...root.querySelectorAll('.guide-outline:not([hidden])')].filter(node => {
      const style = getComputedStyle(node);
      return style.pointerEvents !== 'none' || node.getAttribute('aria-hidden') !== 'true';
    }).map(() => 'guide outline must be decorative and pointer-transparent');
    // No browser validation bubble anywhere (founder, loop 5): a required field must sit in a form that validates
    // itself, and no bleib form leaves validation to the browser.
    guideIssues.push(...[...root.querySelectorAll('[required]')].filter(node => !node.form?.noValidate).map(node => `${node.tagName.toLowerCase()} is required without novalidate`),
      ...[...root.querySelectorAll('form')].filter(form => !form.noValidate).map(() => 'a form leaves validation to the browser'));
    const properties = getComputedStyle(surface);
    const variables = tokens.map(token => [token, properties.getPropertyValue(token).trim()]);
    const probe = document.createElement('span');
    probe.hidden = true;
    surface.append(probe);
    const style = getComputedStyle(probe);
    const fonts = new Set();
    const spacing = new Set(['0px', 'normal', 'auto']);
    const colours = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
    const measures = new Set();
    for (const [name, value] of variables) {
      if (name.startsWith('--type-')) {
        probe.style.font = value;
        const tracking = properties.getPropertyValue(name.replace('--type-', '--track-')).trim();
        probe.style.letterSpacing = tracking === '0' ? '0px' : tracking;
        for (const weight of ['400', '500', '600', '700']) {
          fonts.add([style.fontSize, style.lineHeight, weight, style.letterSpacing === 'normal' ? '0px' : style.letterSpacing].join('/'));
        }
      }
      if (/^--(?:space-|action-gap|section-gap|panel-inset|group-inset|row-(?:gap|inset)|field-(?:block-)?inset|divider-inset|menu-(?:item-)?inset|setup-action-gap|button-(?:block-inset|inline-inset|gap)|memory-pill-(?:gap|inline-end)|chat-facts-gap|bleib-card-(?:gap|leading|inset)|notice-(?:pill-[a-z-]+|primary-[a-z]+)|tip-inset|focus-width|rule|removable-inset)/u.test(name)) {
        probe.style.paddingTop = value;
        spacing.add(style.paddingTop);
      }
      if (/^--(?:target|control-height|row-height|menu-item-height|button-height|chat-ask-button-height|composer-send|bleib-card-remove$|notice-x$|memory-(?:search|row)-height)/u.test(name)) {
        probe.style.width = value;
        measures.add(parseFloat(style.width));
      }
      if (CSS.supports('color', value) && !value.startsWith('var(')) {
        probe.style.color = value;
        colours.add(style.color);
        probe.style.backgroundColor = value;
        colours.add(style.backgroundColor);
      }
      if (/^--(?:radius|capsule)/u.test(name)) {
        probe.style.borderTopLeftRadius = value;
        spacing.add(style.borderTopLeftRadius);
      }
    }
    probe.remove();
    const issue = [];
    const found = (node, reason) => {
      const label = node.getAttribute('aria-label') ?? node.textContent.trim().replace(/\s+/gu, ' ').slice(0, 55);
      issue.push(node.tagName.toLowerCase() + (node.className ? '.' + node.className : '') + ' “' + label + '” ' + reason);
    };
    const visible = node => {
      const disclosure = node.closest('details:not([open])');
      if (disclosure && !disclosure.querySelector(':scope > summary')?.contains(node)) return false;
      return node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    };
    const expected = Object.fromEntries(variables.map(([token, value]) => [token.slice(2), value]));
    const buttonStyle = document.createElement('span');
    buttonStyle.hidden = true;
    buttonStyle.style.cssText = 'font:var(--type-button);letter-spacing:var(--track-button);' +
      'border-radius:var(--button-radius);min-block-size:var(--button-height);' +
      'padding:var(--button-block-inset) var(--button-inline-inset);gap:var(--button-gap);width:var(--button-icon-size)';
    surface.append(buttonStyle);
    const footerReference = getComputedStyle(buttonStyle);
    // Rows, toolbars and pop-ups use one control size; only footers carry the site's capsule at the Mac large size.
    const controlStyle = document.createElement('button');
    controlStyle.hidden = true;
    controlStyle.style.cssText = 'font:var(--type-control);letter-spacing:var(--track-control);' +
      'border-radius:var(--button-radius);min-block-size:var(--control-height);' +
      'padding:0 var(--control-inline-inset);gap:var(--button-gap);width:var(--button-icon-size)';
    surface.append(controlStyle);
    const controlReference = getComputedStyle(controlStyle);
    const footer = ':is(.setup-actions, .sheet-actions, .alert-actions, .footer-actions, .empty-state) > :is(button, .action), ' +
      ':is(.setup-actions, .sheet-actions, .alert-actions, .footer-actions) > .menu-anchor > .menu-trigger, ' +
      '.review-split .split-detail .actions > button:not(.pill-remove)';
    let reference = footerReference;
    const pixels = token => {
      const value = expected[token];
      return parseFloat(value) * (value.endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1);
    };
    const buttonMetrics = ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'borderTopLeftRadius',
      'minBlockSize', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'columnGap'];
    const checkButton = (control, style) => {
      reference = control.matches(footer) ? footerReference : controlReference;
      if (control.matches('.pill-preview-trigger')) {
        if (!control.getAttribute('aria-label') || !control.getAttribute('aria-controls') ||
            !control.hasAttribute('aria-expanded') || style.fontSize !== '13px' || style.lineHeight !== '18px' ||
            style.fontWeight !== expected['weight-medium'] || parseFloat(style.paddingBlockStart) !== pixels('notice-pill-block') ||
            style.paddingInlineStart !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          found(control, 'pill preview must keep the pill label and expose a separate full-detail action');
        }
        return;
      }
      if (control.matches('.composer-send')) {
        const icon = control.querySelector('svg');
        if (control.offsetHeight !== pixels('composer-send') || control.offsetWidth !== control.offsetHeight ||
            style.borderTopLeftRadius !== expected['radius-round'] || !control.getAttribute('aria-label') || !icon ||
            getComputedStyle(icon).width !== expected['composer-icon'] || getComputedStyle(icon).height !== expected['composer-icon']) {
          found(control, 'composer send button must match the site');
        }
        return;
      }
      if (control.matches('.automatic-add-toggle')) {
        const expanded = control.getAttribute('aria-expanded') === 'true';
        const mark = expanded ? control.parentElement.querySelector('.bleib-card-mark') : control;
        const icon = mark?.querySelector('svg.brand-mark')?.getBoundingClientRect();
        const target = control.getBoundingClientRect();
        const size = pixels(expanded ? 'target-accessory' : 'target');
        const radius = pixels(expanded ? 'bleib-card-tile-radius' : 'radius-control');
        if (target.width !== size || target.height !== size || parseFloat(style.borderTopLeftRadius) !== radius ||
            !control.getAttribute('aria-label') || !icon ||
            Math.abs(icon.left + icon.width / 2 - target.left - target.width / 2) > 0.5 ||
            Math.abs(icon.top + icon.height / 2 - target.top - target.height / 2) > 0.5) {
          found(control, 'automatic toggle needs a centred, named mark in its target');
        }
        return;
      }
      // bleib's round icon accessories: Use from bleib at the composer and the composer's + are 28 px (the site's send size),
      // the ask row's … is 24 px; each carries one centred glyph and a name.
      if (control.matches('.composer-use, .add-menu, .more-menu')) {
        const tokenSize = token => {
          const sample = document.createElement('span');
          sample.style.cssText = `position:absolute;visibility:hidden;inline-size:var(--${token})`;
          control.append(sample);
          const size = sample.getBoundingClientRect().width;
          sample.remove();
          return size;
        };
        const size = tokenSize(control.matches('.more-menu') ? 'target-accessory' : 'composer-send-size');
        const height = control.matches('.more-menu') ? tokenSize('chat-ask-button-height') : size;
        const glyph = tokenSize(control.matches('.composer-use') ? 'chat-ask-mark' : 'compact-glyph');
        const icon = control.querySelector('svg')?.getBoundingClientRect();
        const box = control.getBoundingClientRect();
        if (box.width !== size || box.height !== height || !control.getAttribute('aria-label') || !icon || Math.abs(icon.width - glyph) > 0.01 ||
            Math.abs(icon.left + icon.width / 2 - box.left - box.width / 2) > 0.5 || Math.abs(icon.top + icon.height / 2 - box.top - box.height / 2) > 0.5) {
          found(control, `icon accessory must use its own size, glyph and name (${box.width} × ${box.height}, glyph ${icon?.width})`);
        }
        return;
      }
      if (control.matches('.reveal-field > .reveal-toggle')) {
        const size = pixels('target');
        const field = control.parentElement.querySelector('input');
        if (control.offsetWidth !== size || control.offsetHeight !== size || !control.getAttribute('aria-label') ||
            !control.querySelector('svg') || !field || parseFloat(style.borderTopLeftRadius) !== pixels('radius-control')) {
          found(control, 'passphrase reveal must be a named accessory inside its field');
        }
        return;
      }
      // A select's pop-up face fills its select, which carries the fill and the corner; geometry.mjs measures its title,
      // chevrons and insets against the select, as it does a menu pop-up.
      if (control.matches('.pop-up-face')) {
        const select = control.parentElement;
        const icon = control.querySelector(':scope > svg.pop-up-chevrons.button-icon')?.getBoundingClientRect();
        if (!select.matches('select') || control.offsetHeight !== select.clientHeight || control.offsetWidth !== select.clientWidth ||
            !icon || Math.abs(icon.width - pixels('compact-glyph')) > 0.01 || style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          found(control, 'a select pop-up face must fill its select and end in the 14 px chevrons');
        }
        return;
      }
      // The sealed Share uses Add's primary button and keeps its own press guard.
      if (control.matches('.private-head > .private-share')) {
        if (!control.matches('.chat-ask-button.primary') || style.fontWeight !== expected['weight-semibold'] || style.lineHeight !== '18px' ||
            parseFloat(style.minBlockSize) !== pixels('target-accessory') ||
            parseFloat(style.paddingBlockStart) !== pixels('notice-primary-block') ||
            parseFloat(style.paddingInlineStart) !== pixels('notice-header-primary-inline') || style.backdropFilter !== 'none') {
          found(control, 'Private Share must use the same primary capsule as Add');
        }
        return;
      }
      // macOS 27 sidebars: regular rows and the heavier weight only on the selected row.
      // Add and Replace are the site's Add at weight 600, and a tip's actions are plain text (TipKit).
      const labelWeight = control.matches(':is(.owner-window, .gallery-sidebar) .owner-nav .nav-item[aria-current=page], .popup .popup-provider-rows > .owner-cell, .chat-ask .primary') ? expected['weight-semibold'] :
        control.matches('.menu-item, :is(.owner-window, .gallery-sidebar) .owner-nav .nav-item, .tip-action, .popup .popup-main > .module-list > .owner-cell') ? expected['weight-regular'] : expected['weight-medium'];
      if (style.fontWeight !== labelWeight) found(control, 'button label weight ' + style.fontWeight);
      if (control.matches('.owner-cell, .nav-item, .menu-item, .category-pill, .popup-search-results button')) return;
      // Every × on a card, ask or tip is the site's 18 px circle with its 12 px cross centred, a name, and a 28 px hit area.
      if (control.matches('.notice-x')) {
        const icon = control.querySelector('svg.cross-glyph');
        const box = control.getBoundingClientRect();
        const glyph = icon?.getBoundingClientRect();
        const ink = icon?.querySelector('path')?.getBoundingClientRect();
        const hit = getComputedStyle(control, '::after');
        if (!control.getAttribute('aria-label') || box.width !== pixels('notice-x') || box.height !== pixels('notice-x') ||
            !glyph || glyph.width !== pixels('notice-x-glyph') || glyph.height !== pixels('notice-x-glyph') || icon.getAttribute('viewBox') !== '0 0 12 12' ||
            Math.abs(ink.left + ink.width / 2 - box.left - box.width / 2) > 0.5 || Math.abs(ink.top + ink.height / 2 - box.top - box.height / 2) > 0.5 ||
            parseFloat(hit.width) < pixels('notice-x-target') || parseFloat(hit.height) < pixels('notice-x-target') ||
            control.matches('.pill-remove') && !control.closest('.pill')) {
          found(control, `× must be the site's circle with its centred cross and a full hit area (${box.width} × ${box.height}, glyph ${glyph?.width}, hit ${hit.width})`);
        }
        return;
      }
      if (control.matches('.chat-ask-button')) {
        buttonStyle.style.minBlockSize = 'var(--chat-ask-button-height)';
        if (style.minBlockSize !== footerReference.minBlockSize || style.backdropFilter !== 'none') found(control, 'chat ask must use its compact action size');
        buttonStyle.style.minBlockSize = 'var(--button-height)';
        return;
      }
      if (control.matches('.tip-action')) {
        if (style.minBlockSize !== expected['target-accessory'] && parseFloat(style.minBlockSize) !== pixels('target-accessory') ||
            style.paddingLeft !== '0px' || style.paddingRight !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          found(control, 'a tip action must be a text button');
        }
        return;
      }
      const compact = control.matches('.close, .import-remove, .row-remove, .search-clear, .memory-add, .memory-select, .toolbar-lock, .detail-back, .tip-dismiss, .disclosure-toggle, .copy-command, .sidebar-disclosure');
      const iconOnly = compact || control.dataset.ui === 'icon-button';
      if (iconOnly && !control.getAttribute('aria-label')?.trim()) found(control, 'icon button needs an accessible name');
      if (control.matches('.form-popup, .settings-form .owner-cell > :is(button, .action)')) {
        buttonStyle.style.minBlockSize = 'var(--form-popup-height)';
        if (style.minBlockSize !== footerReference.minBlockSize || style.backdropFilter !== 'none') found(control, 'form popup must use the compact form style');
        buttonStyle.style.minBlockSize = 'var(--button-height)';
      } else if (control.matches('.draft-warning-dismiss, .quiet-action')) {
        buttonStyle.style.minBlockSize = 'var(--target)';
        if (style.minBlockSize !== footerReference.minBlockSize || style.backdropFilter !== 'none' || !control.matches('.plain')) {
          found(control, 'draft warning dismissal must use the quiet text style');
        }
        buttonStyle.style.minBlockSize = 'var(--button-height)';
      } else if (!compact) {
        // A pop-up gives its chevron's empty margin back at the trailing edge; geometry.mjs measures the result.
        for (const name of buttonMetrics.filter(name => !(name === 'paddingRight' && control.matches('.menu-trigger')))) {
          if (style[name] !== reference[name]) found(control, `button ${name} ${style[name]} expected ${reference[name]}`);
        }
      }
      for (const icon of [...control.querySelectorAll('svg')].filter(icon => visible(icon) && !icon.closest('.done-label[aria-hidden=true]'))) {
        const box = icon.getBoundingClientRect();
        const size = parseFloat(reference.width);
        if (!icon.matches('.button-icon') || Math.abs(box.height - size) > 0.01 || Math.abs(box.width - size) > 0.01) {
          found(control, `button icon must use its ${size} px square`);
        }
        if (iconOnly) {
          const buttonBox = control.getBoundingClientRect();
          if (Math.abs(box.top + box.height / 2 - buttonBox.top - buttonBox.height / 2) > 0.5) {
            found(control, 'button icon differs from the target centre by over 0.5 px');
          }
          continue;
        }
        const label = icon.parentElement.querySelector(':scope > .button-label');
        if (!label) { found(control, 'button icon needs a label to align with'); continue; }
        const labelBox = label.getBoundingClientRect();
        const gap = Math.max(labelBox.left - box.right, box.left - labelBox.right);
        if (Math.abs(gap - parseFloat(reference.columnGap)) > 0.5) found(control, `button icon gap ${gap} px`);
        const baseline = document.createElement('span');
        baseline.style.cssText = 'display:inline-block;vertical-align:baseline;inline-size:0;block-size:0;' +
          'padding:0;border:0;margin:0';
        if (icon.previousElementSibling === label) label.append(baseline);
        else label.prepend(baseline);
        const baselineY = baseline.getBoundingClientRect().top;
        baseline.style.inlineSize = 'calc((1cap + 1ex) / 4)';
        const opticalCentre = baselineY - baseline.getBoundingClientRect().width;
        baseline.remove();
        // A pop-up's up/down chevrons centre on the control, as on macOS; geometry.mjs measures them there.
        if (icon.matches('.pop-up-chevrons')) continue;
        if (Math.abs(box.top + box.height / 2 - opticalCentre) > 0.5) found(control, 'button icon optical centre differs by over 0.5 px');
      }
    };
    const interactive = 'button, a[href], input, textarea, select, summary, [role=button], [role=menuitem], [role=menuitemradio]';
    const nodes = [surface, ...surface.querySelectorAll('*')].filter(node => node instanceof HTMLElement && visible(node));
    for (const node of nodes) {
      const computed = getComputedStyle(node);
      // Founder, loop 5: one sentence per line in short blocks. A second sentence starts its own line, so no single run
      // of text in a short block holds a sentence break.
      if (node.matches('p, li, dd, small, figcaption, .secondary, .chat-title-text, [role=alert], [role=status]') &&
          !node.closest('[contenteditable], textarea, pre, code, .memory-detail-text, .history, .visually-hidden') && (node.textContent ?? '').length <= 320) {
        for (const child of node.childNodes) {
          if (child.nodeType !== Node.TEXT_NODE) continue;
          const text = child.data;
          for (const match of text.matchAll(/([.!?…✓])(\s+)(?=[\p{Lu}„“"‘(]|bleib\b)/gu)) {
            const before = text.slice(0, match.index + 1);
            if (/(?:\be\.g|\bi\.e|\bz\.\s?B|\bu\.\s?a|\bbzw|\betc|\bvs|\bNr|\bca|\bDr|\bSt|\bMr|\bMrs|\bNo)\.$/u.test(before)) continue;
            found(node, `one sentence per line: "${text.trim().slice(0, 80)}"`);
            break;
          }
        }
      }
      if (node.matches('[role=switch]')) {
        const track = node.nextElementSibling;
        const knob = track && getComputedStyle(track, '::after');
        const label = node.closest('label[data-ui=switch]');
        const row = label?.closest('.owner-cell');
        // HIG Toggles: mini in a grouped-form row, regular only for the primary setting.
        const size = node.parentElement?.matches('.switch-control.regular') ? 'regular' : 'mini';
        if (!node.matches('input[type=checkbox]') || !label || label.offsetHeight < pixels('target') ||
            row && row.offsetHeight < pixels('row-height-single') ||
            !track?.matches('.switch-track') || track.offsetWidth !== parseFloat(expected[`switch-${size}-width`]) ||
            track.offsetHeight !== parseFloat(expected[`switch-${size}-height`]) || knob.width !== expected[`switch-${size}-thumb`] ||
            knob.height !== expected[`switch-${size}-thumb`] || knob.top !== expected['switch-pad'] || knob.left !== expected['switch-pad'] ||
            parseFloat(knob.width) + 2 * parseFloat(expected['switch-pad']) !== track.offsetHeight) {
          found(node, `switch must use the native library macOS ${size} control and site styling`);
        }
        if (node.checked && track?.matches('.switch-track') && !node.disabled) {
          const onCard = node.closest('.bleib-card, .chat-ask, .guidance-tip, .tour-card');
          const probe = document.createElement('span');
          probe.style.cssText = `display:none;background-color:var(${onCard ? '--notice-ink' : '--system-green'});color:${onCard ? 'var(--tell-fill)' : 'var(--switch-knob-color)'}`;
          track.parentElement.append(probe);
          const want = getComputedStyle(probe);
          if (getComputedStyle(track).backgroundColor !== want.backgroundColor || knob.backgroundColor !== want.color) {
            found(node, onCard ? 'a notice switch keeps a contrasting knob' : 'a checked switch is Apple green with a white knob');
          }
          probe.remove();
        }
      }
      // The private ask's holder on the page is only a hidden stand-in and bleib's sealed frame (private-ask-frame.ts); the
      // notice a person sees is drawn inside that frame, and test/chrome-private-ask.mjs checks its look there.
      if (node.matches('.chat-card:not(.chat-ask, .private-ask), .notification')) {
        const title = node.querySelector(':scope > .chat-title');
        const tile = title?.querySelector(':scope > .bleib-card-mark');
        const headline = title && getComputedStyle(title);
        const pills = [...node.querySelectorAll('.bleib-card-pills')];
        const expectedInset = pixels('bleib-card-inset') + 'px';
        const tileFits = tile?.offsetWidth === pixels('bleib-card-tile') && tile.offsetHeight === pixels('bleib-card-tile');
        if (node.dataset.ui !== 'bleib-card' || !tile || !tile.querySelector('svg.brand-mark') ||
            !tileFits || computed.paddingTop !== expectedInset || computed.paddingRight !== expectedInset || computed.paddingBottom !== expectedInset ||
            parseFloat(computed.paddingInlineStart) !== pixels('bleib-card-leading') ||
            // A tip folded over the card takes its top corners (loop-1 P2-1), so the card's own corner is a lower one.
            parseFloat(computed.borderBottomLeftRadius) !== pixels('bleib-card-radius') || parseFloat(computed.gap) !== pixels('bleib-card-gap') ||
            headline.fontSize !== '13px' || headline.lineHeight !== '18px' || headline.fontWeight !== '400' ||
            pills.some(list => parseFloat(getComputedStyle(list).gap) !== pixels('chat-facts-gap') ||
              [...list.children].some(row => row.tagName !== 'LI' || !(row.querySelector(':scope > .pill[data-ui=pill]') ||
                list.matches('.compact-pills') && row.matches('.compact-more') && row.querySelector('details > summary.pill'))))) {
          found(node, 'notification must use the website BleibCard geometry');
        }
        if ([...node.querySelectorAll('button')].some(control => !control.matches('.pill-remove') &&
            /^(Undo|Rückgängig)(?:$|:)/u.test(control.getAttribute('aria-label') || control.textContent))) {
          found(node, 'Undo belongs on its pill');
        }
      }
      if (node.matches('.chat-suggestion')) {
        const head = node.querySelector(':scope > .chat-ask-head');
        const title = head?.querySelector('.chat-title-text');
        const sub = head?.querySelector('.chat-ask-sub');
        const tile = head?.querySelector('.bleib-card-mark');
        const primary = head?.querySelector('.chat-ask-button.primary');
        // Decision 17's two-line prompt may have no button; one that has one must use the header's primary. Hidden buttons
        // don't count: this check's own reference control sits hidden inside the surface it measures.
        if (!head || !title || !sub || !tile || !primary && (!node.classList.contains('tour-card') || [...node.querySelectorAll('button')].some(visible)) ||
            parseFloat(computed.paddingTop) !== pixels('bleib-card-inset') ||
            parseFloat(computed.paddingInlineStart) !== pixels('bleib-card-leading') ||
            parseFloat(computed.borderBottomLeftRadius) !== pixels('radius-chat-card') ||
            getComputedStyle(title).fontWeight !== expected['weight-semibold'] ||
            getComputedStyle(sub).lineHeight !== '18px' ||
            parseFloat(getComputedStyle(tile).borderRadius) !== pixels('notice-header-tile-radius') ||
            primary && parseFloat(getComputedStyle(primary).paddingInlineStart) !== pixels('notice-header-primary-inline')) {
          found(node, 'chat suggestion must match the current website two-line header and card insets ' + JSON.stringify({
            parts: [Boolean(head), Boolean(title), Boolean(sub), Boolean(tile), Boolean(primary)],
            padding: [computed.paddingBlockStart, computed.paddingInlineStart], radius: computed.borderBottomLeftRadius,
            title: title && getComputedStyle(title).fontWeight, sub: sub && getComputedStyle(sub).lineHeight,
            tile: tile && getComputedStyle(tile).borderRadius, primary: primary && getComputedStyle(primary).paddingInlineStart,
            buttons: [...node.querySelectorAll('button')].map(control => control.outerHTML.slice(0, 160)) }));
        }
      }
      if (node.matches('.site-composer') && (parseFloat(computed.minHeight) !== pixels('target-large') ||
          parseFloat(computed.borderTopLeftRadius) !== pixels('radius-composer') || parseFloat(computed.gap) !== pixels('composer-gap') ||
          computed.padding !== (node.querySelector(':scope > .menu-anchor:first-child') ? '8px' : '8px 8px 8px 16px') ||
          !node.querySelector('textarea + .composer-send'))) {
        found(node, 'composer must match the site geometry');
      }
      const colourSurface = node.matches('body, .card, .glass, .chip, .pill, .owner-nav, dialog, button, .action, input, select, textarea');
      if (colourSurface) for (const property of ['color', 'backgroundColor']) {
        if (!colours.has(computed[property])) found(node, property + ' ' + computed[property]);
      }
      const hasText = [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
      if (hasText || node.matches('input:not([type=file], [type=radio], [type=checkbox]), textarea, select')) {
        const tracking = computed.letterSpacing === 'normal' ? '0px' : computed.letterSpacing;
        const type = [computed.fontSize, computed.lineHeight, computed.fontWeight, tracking].join('/');
        if (!fonts.has(type)) found(node, 'type ' + type);
      }
      if (node.matches(interactive)) {
        if (!node.dataset.ui) found(node, 'bypasses the component library');
        const target = node.getBoundingClientRect();
        const wrapper = node.matches('input:is([type=checkbox], [type=radio])') && node.closest('label');
        const hit = wrapper ? wrapper.getBoundingClientRect() : target;
        const proseLink = node.matches('a:not(.action)');
        if (node.matches('button, .action')) checkButton(node, computed);
        if (!proseLink && !node.matches('.site-composer textarea, .notice-x') &&
            (Math.floor(hit.width + 0.1) < pixels('target-accessory') || Math.floor(hit.height + 0.1) < pixels('target-accessory'))) {
          found(node, 'hit target ' + Math.round(hit.width) + ' × ' + Math.round(hit.height));
        }
        if (node.matches('button, .action, input:not([type=checkbox], [type=radio]), select')) {
          const minimum = parseFloat(computed.minBlockSize);
          if (!measures.has(minimum)) found(node, 'control minimum ' + computed.minBlockSize);
          if (target.height + 0.1 < minimum) found(node, 'control clips below its minimum');
        }
      }
      if (node.matches('.card, .glass, .chip, .pill, dialog, button, .action, input:not([type=radio], [type=checkbox]), select, textarea')) {
        if (!spacing.has(computed.borderTopLeftRadius)) found(node, 'radius ' + computed.borderTopLeftRadius);
      }
      if (node.matches('.actions, .sheet-actions, .setup-actions, .alert-actions, .card, .stack, .menu-items, .pill, .chip, .owner-cell')) {
        for (const property of ['columnGap', 'rowGap', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) {
          if (!spacing.has(computed[property])) found(node, property + ' ' + computed[property]);
        }
      }
      if (node.matches('.setup-actions, .sheet-actions, .alert-actions')) {
        const controls = [...node.querySelectorAll(':scope > button:not([hidden])')].filter(visible);
        const primary = controls.findIndex(control => control.classList.contains('primary'));
        if (primary >= 0) {
          const after = controls.slice(primary + 1).filter(control => control.offsetTop > controls[primary].offsetTop);
          if (after.length > 1) found(node, 'more than one secondary stacked below the primary');
        }
        const rows = [...new Set(controls.map(control => control.offsetTop))];
        if (rows.length > 2) {
          const gaps = rows.slice(1).map((top, index) => top - controls.findLast(control => control.offsetTop === rows[index]).offsetHeight - rows[index]);
          if (Math.max(...gaps) - Math.min(...gaps) > 1) found(node, 'uneven action gaps');
        }
      }
      if (node.matches('.setup-flow, .lock-card, .chat-card, .alert-panel')) {
        // Setup centers its title and explanation. Hints within fields follow the field's leading edge.
        const selector = node.matches('.setup-flow') ? '.setup-title h1, .setup-body > p:first-child, .setup-body > p.file-notice' : 'h1, h2, p';
        const copy = [...node.querySelectorAll(selector)].filter(child => visible(child) && child.textContent.trim());
        const alignments = new Set(copy.map(child => getComputedStyle(child).textAlign.replace(/^(left|start)$/u, 'start')));
        if (alignments.size > 1) found(node, 'mixed text alignment');
      }
    }
    buttonStyle.remove();
    controlStyle.remove();
    return { issues: [...new Set([...guideIssues, ...issue])], fits: root instanceof ShadowRoot || document.documentElement.scrollWidth <= innerWidth };
  }, tokens);
  assert.equal(issues.fits, true, name + ' fits the viewport');
  assert.deepEqual(issues.issues, [], name);
  if (selector === 'body') assert.deepEqual(await checkOwnerDesign(page.locator(selector)), [], name);
  // A surface inside a provider's page checks only bleib's own labels, never the provider's.
  const labels = await page.evaluate(titleCaseIssues, selector === 'body' ? undefined : selector);
  assert.deepEqual(labels, [], name + ' title-style labels');
  desktopChecks++;
}

// Loop 4 design P1-1: in forced colours a selection is the system highlight (or at least an outline), never weight
// alone, and every filled control keeps an edge. Runs in the page.
export function forcedColoursIssues() {
  const probe = document.createElement('span');
  probe.style.color = 'Highlight';
  document.body.append(probe);
  const highlight = getComputedStyle(probe).color;
  probe.remove();
  const name = node => `${node.tagName.toLowerCase()}.${[...node.classList].join('.')}`;
  const issues = [];
  for (const node of document.querySelectorAll('.nav-item[aria-current="page"], .memory-choice[aria-pressed="true"], .popup-provider-rows [aria-pressed="true"]')) {
    const style = getComputedStyle(node);
    if (node.checkVisibility() && style.backgroundColor !== highlight && style.outlineStyle === 'none') issues.push(`${name(node)} is selected without the highlight`);
  }
  for (const node of document.querySelectorAll('button:not(.plain, .owner-cell, .nav-item, .menu-item, .category-pill), .menu-trigger, .search-field input, .pill')) {
    if (node.checkVisibility() && node.closest('.switch-control') === null && parseFloat(getComputedStyle(node).borderTopWidth) < 1) issues.push(`${name(node)} has no edge`);
  }
  return issues;
}
