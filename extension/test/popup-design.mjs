import assert from 'node:assert/strict';

export function popupMetrics() {
  const root = document.documentElement;
  const popup = document.body;
  const words = [...popup.querySelectorAll('h1, h2, p, button, label')]
    .flatMap(block => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const broken = [];
      while (walker.nextNode()) {
        const text = walker.currentNode;
        for (const token of text.textContent.matchAll(/[\p{L}\p{N}]+/gu)) {
          const range = document.createRange();
          range.setStart(text, token.index);
          range.setEnd(text, token.index + token[0].length);
          const lines = [...range.getClientRects()].filter(rect => rect.width > 0).map(rect => rect.top);
          if (new Set(lines).size > 1) broken.push(token[0]);
        }
      }
      return broken;
    });
  const style = getComputedStyle(root);
  const header = popup.querySelector('.popup-header .module-title');
  const mark = header?.querySelector('.brand-mark');
  const search = popup.querySelector('.popup-main .search-field input');
  return {
    viewport: innerWidth, width: popup.getBoundingClientRect().width, height: innerHeight,
    expected: parseFloat(style.getPropertyValue('--popup-width')) * parseFloat(style.fontSize),
    overflow: root.scrollWidth > innerWidth, broken: words,
    titleSize: getComputedStyle(popup.querySelector('h1')).fontSize,
    header: mark ? { mark: [mark.getBoundingClientRect().width, mark.getBoundingClientRect().height],
      label: header.textContent, weight: getComputedStyle(header).fontWeight, gap: getComputedStyle(header).columnGap } : undefined,
    searchHeight: search?.getBoundingClientRect().height,
    locked: Boolean(popup.querySelector('.popup-locked > h1')),
  };
}

export function checkPopup(metrics, native = false) {
  assert.ok(metrics.width >= 320 && metrics.width <= 360, JSON.stringify(metrics));
  assert.ok(Math.abs(metrics.width - metrics.expected) <= 1, JSON.stringify(metrics));
  if (native) assert.ok(Math.abs(metrics.viewport - metrics.width) <= 1 && metrics.height <= 600, JSON.stringify(metrics));
  assert.equal(metrics.overflow, false);
  assert.deepEqual(metrics.broken, []);
  // The header's title is the headline; the locked popup's lock card is titled at Title 2, as the bleib window's (loop 2 P2-5).
  assert.equal(metrics.titleSize, metrics.locked ? '17px' : '13px');
  if (metrics.header) assert.deepEqual(metrics.header, { mark: [18, 18], label: 'bleib', weight: '600', gap: '8px' });
  if (metrics.searchHeight !== undefined) assert.equal(metrics.searchHeight, 36);
}
