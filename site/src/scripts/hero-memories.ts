const SCROLL_PIXELS_PER_SECOND = 7.5;

type Memory = { text: string; provider: string };
type Line = { text: string; center: number; provider?: string };

function wrapMemory(text: string, context: CanvasRenderingContext2D, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  const previous = lines.at(-1);
  if (previous && !line.includes(' ')) {
    const split = previous.lastIndexOf(' ');
    const balanced = `${previous.slice(split + 1)} ${line}`;
    if (split > 0 && context.measureText(balanced).width <= width) {
      lines[lines.length - 1] = previous.slice(0, split);
      line = balanced;
    }
  }
  lines.push(line);
  return lines;
}

function prepareRoll(
  stream: HTMLElement,
  track: HTMLElement,
  firstRow: HTMLElement,
  target: CanvasRenderingContext2D,
  memories: Memory[],
  providerImages: Map<string, HTMLImageElement>,
) {
  const { width, height } = stream.getBoundingClientRect();
  const density = Math.min(window.devicePixelRatio || 1, 3);
  const { canvas } = target;
  canvas.width = Math.max(1, Math.round(width * density));
  canvas.height = Math.max(1, Math.round(height * density));
  const row = getComputedStyle(firstRow);
  const rowPadding = parseFloat(row.paddingBlockStart);
  const lineHeight = parseFloat(row.lineHeight);
  const iconWidth = parseFloat(getComputedStyle(firstRow.querySelector('img')!).width);
  const textStart = iconWidth + parseFloat(row.columnGap);
  const font = `${row.fontWeight} ${row.fontSize} ${row.fontFamily}`;
  const color = row.color;
  const icons = new Map<string, HTMLCanvasElement>();
  const iconPixels = Math.round(iconWidth * density);
  const tiles = new Map<number, HTMLCanvasElement>();
  const lines: Line[] = [];
  const rowPositions: number[] = [];
  let cursor = parseFloat(getComputedStyle(stream).paddingBlockStart);

  target.font = font;
  if ('letterSpacing' in target) target.letterSpacing = row.letterSpacing;
  for (const memory of memories) {
    rowPositions.push(cursor);
    cursor += rowPadding;
    wrapMemory(memory.text, target, width - textStart).forEach((text, index) => {
      lines.push({ text, center: cursor + lineHeight / 2, provider: index === 0 ? memory.provider : undefined });
      cursor += lineHeight;
    });
    cursor += rowPadding;
  }
  const end = Math.max(0, cursor + parseFloat(getComputedStyle(track).paddingBlockEnd) - height);

  for (const [provider, image] of providerImages) {
    if (!image.complete || !image.naturalWidth) continue;
    const icon = document.createElement('canvas');
    icon.width = icon.height = iconPixels;
    const ink = icon.getContext('2d');
    if (!ink) continue;
    ink.drawImage(image, 0, 0, iconPixels, iconPixels);
    if (image.classList.contains('mono')) {
      ink.globalCompositeOperation = 'source-in';
      ink.fillStyle = color;
      ink.fillRect(0, 0, iconPixels, iconPixels);
    }
    icons.set(provider, icon);
  }

  function tile(index: number) {
    const cached = tiles.get(index);
    if (cached) return cached;
    const next = document.createElement('canvas');
    next.width = canvas.width;
    next.height = canvas.height;
    const ink = next.getContext('2d');
    if (!ink) return next;
    const top = index * canvas.height / density;
    ink.scale(density, density);
    ink.font = font;
    if ('letterSpacing' in ink) ink.letterSpacing = row.letterSpacing;
    ink.fillStyle = color;
    ink.textBaseline = 'middle';
    for (const line of lines) {
      const y = line.center - top;
      if (y < -lineHeight || y > height + lineHeight) continue;
      ink.fillText(line.text, textStart, y);
      const icon = line.provider && icons.get(line.provider);
      if (icon) ink.drawImage(icon, 0, y - iconWidth / 2, iconWidth, iconWidth);
    }
    tiles.set(index, next);
    return next;
  }

  function drawAt(pixel: number, weight: number) {
    const index = Math.floor(pixel / canvas.height);
    const y = index * canvas.height - pixel;
    target.globalAlpha = weight;
    target.drawImage(tile(index), 0, y);
    if (y < 0) target.drawImage(tile(index + 1), 0, y + canvas.height);
  }

  function draw(distance: number) {
    const physicalOffset = distance * density;
    const pixel = Math.floor(physicalOffset);
    const fraction = physicalOffset - pixel;
    const firstTile = Math.floor(pixel / canvas.height);
    for (const index of tiles.keys()) if (index < firstTile) tiles.delete(index);
    target.clearRect(0, 0, canvas.width, canvas.height);
    // Blend adjacent device-pixel positions so motion advances between pixels without rerasterizing glyphs.
    target.globalCompositeOperation = 'lighter';
    drawAt(pixel, 1 - fraction);
    if (fraction) drawAt(pixel + 1, fraction);
  }

  return { draw, end, rowPositions };
}

async function startMemoryRoll(stream: HTMLElement) {
  const canvas = stream.querySelector('canvas');
  const track = stream.querySelector('ul');
  const firstRow = track?.querySelector('li');
  const context = canvas?.getContext('2d');
  if (!canvas || !track || !firstRow || !context) return;

  const providerImages = new Map<string, HTMLImageElement>();
  const memories = [...track.querySelectorAll('li')].map((row) => {
    const image = row.querySelector('img')!;
    const provider = image.alt;
    if (!providerImages.has(provider)) providerImages.set(provider, image);
    return { text: row.querySelector('.memory-stream-text')!.textContent, provider };
  });
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  let visible = false;
  let distance = 0;
  let frame = 0;
  let previousTime: number | undefined;
  let needsLayout = true;
  let roll: ReturnType<typeof prepareRoll> | undefined;
  let viewportWidth = window.innerWidth;
  let deviceDensity = window.devicePixelRatio;

  const tick = (time: number) => {
    frame = 0;
    if (needsLayout) {
      const previous = roll?.rowPositions;
      roll = prepareRoll(stream, track, firstRow, context, memories, providerImages);
      const row = previous?.findLastIndex((position) => position <= distance) ?? -1;
      if (previous && row >= 0) distance += roll.rowPositions[row] - previous[row];
      needsLayout = false;
    }
    if (!roll) return;
    const elapsed = previousTime === undefined ? 0 : Math.min(time - previousTime, 50) / 1000;
    distance = Math.min(roll.end, distance + elapsed * SCROLL_PIXELS_PER_SECOND);
    roll.draw(distance);
    stream.dataset.canvasReady = '';
    previousTime = time;
    if (distance < roll.end) frame = requestAnimationFrame(tick);
  };

  function sync() {
    if (!visible || !motion.matches || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      previousTime = undefined;
      return;
    }
    if (!frame && (needsLayout || !roll || distance < roll.end)) frame = requestAnimationFrame(tick);
  }

  function invalidate() {
    needsLayout = true;
    sync();
  }

  await Promise.all([document.fonts.ready, ...[...providerImages.values()].map((image) => image.decode().catch(() => undefined))]);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(stream);
  new ResizeObserver(invalidate).observe(stream);
  new MutationObserver(invalidate).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  window.addEventListener('resize', () => {
    const width = window.innerWidth;
    const density = window.devicePixelRatio;
    if (viewportWidth === width && deviceDensity === density) return;
    viewportWidth = width;
    deviceDensity = density;
    invalidate();
  });
  motion.addEventListener('change', () => {
    if (!motion.matches) stream.removeAttribute('data-canvas-ready');
    invalidate();
  });
  document.addEventListener('visibilitychange', sync);
}

const stream = document.querySelector<HTMLElement>('[data-memory-stream]');
if (stream) void startMemoryRoll(stream);
