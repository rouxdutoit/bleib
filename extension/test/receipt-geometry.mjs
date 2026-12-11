import assert from 'node:assert/strict';

export async function receiptGeometry(card) {
  return card.evaluate(root => {
    const rect = node => node.getBoundingClientRect();
    const textRects = node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = new Map();
      for (const { top, left } of range.getClientRects()) lines.set(top, Math.min(lines.get(top) ?? Infinity, left));
      return [...lines.values()];
    };
    const leading = (selector, scope = root) => [...scope.querySelectorAll(selector)]
      .filter(node => node.checkVisibility()).map(node => rect(node).left);
    const textLeading = selector => [...root.querySelectorAll(selector)]
      .filter(node => node.checkVisibility()).flatMap(textRects);
    const cells = [...root.querySelectorAll('.text-rows .owner-cell')];
    const rows = cells.map(cell => {
      const [label, value] = cell.children;
      return { label: label.textContent, stacked: rect(label).bottom <= rect(value).top,
        labelSize: parseFloat(getComputedStyle(label.firstElementChild).fontSize),
        valueSize: parseFloat(getComputedStyle(value).fontSize) };
    });
    const first = cells[0];
    const groupInset = rect(first).left + parseFloat(getComputedStyle(first).paddingInlineStart);
    return {
      groupInset, rows,
      edges: {
        back: leading(':scope > .split-back .chevron', root.parentElement),
        provider: leading('.card-identity > .owner-icon'),
        heading: textLeading('.group-heading'),
        labels: textLeading('.text-rows .cell-copy strong'),
        values: textLeading('.text-rows .owner-cell > .secondary'),
        shared: textLeading(':scope > h3'),
        pills: leading('.shared-values .symbol'),
        exactChevron: leading('.receipt-disclosure:has(.receipt-exact) > summary .chevron'),
        exactText: textLeading('.receipt-exact'),
        notShared: leading('.receipt-withheld h3 > .owner-icon'),
        moreChevron: leading('.receipt-disclosure:has(.receipt-technical) > summary .chevron'),
        moreText: textLeading('.receipt-technical > :is(p, code)'),
      },
    };
  });
}

export function assertReceiptGeometry({ groupInset, rows, edges }) {
  assert.ok(rows.length >= 3);
  assert.ok(rows.every(row => row.stacked && row.labelSize < row.valueSize), JSON.stringify(rows));
  for (const [name, positions] of Object.entries(edges)) {
    assert.ok(positions.length || ['back', 'shared', 'exactChevron', 'exactText', 'pills'].includes(name), name);
    for (const x of positions) assert.ok(Math.abs(groupInset - x) <= 0.5, `${name} starts at ${x}px, expected ${groupInset}px`);
  }
}
