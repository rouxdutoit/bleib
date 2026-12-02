// Measures each × circle's drawn ink in real Chrome pixels (founder item 2): the cross's ink must be centred in its
// 18 px circle to ±0.5 CSS px at the page's device scale. The circle's own fill, sampled on a ring outside the cross,
// is the background; each pixel weighs in by its luminance difference from the background.
import { PNG } from 'pngjs';

const tolerance = 0.5;

export async function crossInkIssues(page, selector = '.notice-x', label = '') {
  const issues = [];
  await page.mouse.move(0, 0);
  const scale = await page.evaluate(() => devicePixelRatio);
  const circles = await page.locator(selector).evaluateAll(nodes => nodes.filter(node =>
    node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !node.closest('[inert]'))
    .map(node => {
      const box = node.getBoundingClientRect();
      return { name: node.getAttribute('aria-label'), x: box.left + scrollX, y: box.top + scrollY, size: box.width, height: box.height };
    }));
  for (const circle of circles) {
    if (circle.size !== circle.height) { issues.push(`${label}${circle.name}: the × is not a circle`); continue; }
    const image = PNG.sync.read(await page.screenshot({ clip: { x: circle.x, y: circle.y, width: circle.size, height: circle.size }, fullPage: true }));
    const radius = image.width / 2;
    const luminance = (x, y) => {
      const at = (y * image.width + x) * 4;
      return 0.2126 * image.data[at] + 0.7152 * image.data[at + 1] + 0.0722 * image.data[at + 2];
    };
    const ring = [];
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const distance = Math.hypot(x + 0.5 - radius, y + 0.5 - radius) / scale;
      if (distance > 6 && distance < 7.5) ring.push(luminance(x, y));
    }
    ring.sort((a, b) => a - b);
    const fill = ring[Math.floor(ring.length / 2)];
    let weight = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      if (Math.hypot(x + 0.5 - radius, y + 0.5 - radius) / scale > 6) continue;
      const ink = Math.max(0, Math.abs(fill - luminance(x, y)) - 4);
      weight += ink;
      sumX += ink * (x + 0.5);
      sumY += ink * (y + 0.5);
    }
    if (!weight) { issues.push(`${label}${circle.name}: the × draws no ink`); continue; }
    const dx = (sumX / weight - radius) / scale;
    const dy = (sumY / weight - radius) / scale;
    if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) {
      issues.push(`${label}${circle.name}: the × ink is ${dx.toFixed(2)}, ${dy.toFixed(2)} px off its circle's centre at ${scale}×`);
    }
  }
  return { issues, measured: circles.length };
}
