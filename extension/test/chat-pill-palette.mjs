// Runs in the browser so translucent fills are composited before their contrast is measured.
export function readPillPalettes(pills) {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (...colors) => {
    canvas.clearRect(0, 0, 1, 1);
    for (const color of colors) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); }
    return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const luminance = color => color.map(value => value / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  return pills.map(pill => {
    const card = pill.closest('.chat-card-sample, .chat-suggestion');
    const base = getComputedStyle(document.body).backgroundColor;
    const background = getComputedStyle(card).backgroundColor;
    const fill = getComputedStyle(pill).backgroundColor;
    const label = pill.querySelector('.private-words, .private-label, .pill-preview-label') ?? pill;
    const symbol = pill.querySelector('svg.symbol path');
    const adjacent = luminance(rgb(base, background));
    const capsule = luminance(rgb(base, background, fill));
    const contrast = color => {
      const ink = luminance(rgb(base, background, fill, color));
      return (Math.max(ink, capsule) + .05) / (Math.min(ink, capsule) + .05);
    };
    return {
      label: label.dataset.label ?? label.textContent,
      distinct: capsule !== adjacent,
      lighter: capsule > adjacent,
      health: pill.dataset.privacy === 'health',
      textRatio: contrast(getComputedStyle(label).color),
      symbolRatio: symbol ? contrast(getComputedStyle(symbol).fill) : 0,
    };
  });
}
