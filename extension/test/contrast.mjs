// WCAG 2 contrast for colours as getComputedStyle gives them: rgb(), rgba() or color(srgb …). The browser checks read
// the colours in the page and measure them here, so a switch's knob (chrome-geometry.mjs) and a notice's primary button
// (chrome-chat-surfaces.mjs) are held to the same sums.
const channels = value => {
  const srgb = value.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?/u);
  if (srgb) return [...srgb.slice(1, 4).map(Number), Number(srgb[4] ?? 1)];
  const [red = 0, green = 0, blue = 0, alpha = 1] = (value.match(/[\d.]+/gu) ?? []).map(Number);
  return [red / 255, green / 255, blue / 255, alpha];
};
const luminance = value => channels(value).slice(0, 3).map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
  .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);

export function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// The colour that shows through translucent layers, listed back to front: each is drawn over all before it, on white.
export function flatten(layers) {
  const shown = layers.reduce((under, layer) => {
    const [red, green, blue, alpha] = channels(layer);
    return [red, green, blue].map((part, index) => part * alpha + under[index] * (1 - alpha));
  }, [1, 1, 1]);
  return `rgb(${shown.map(part => Math.round(part * 255)).join(', ')})`;
}
