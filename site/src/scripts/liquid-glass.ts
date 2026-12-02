const svgNamespace = 'http://www.w3.org/2000/svg';
const displacementScale = 20;

/** Red and green encode the rounded edge's outward normal. The center stays neutral. */
function displacementMap(width: number, height: number, radius: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width / 2);
  canvas.height = Math.ceil(height / 2);
  const context = canvas.getContext('2d');
  if (!context) return '';

  const pixels = context.createImageData(canvas.width, canvas.height);
  const band = Math.min(20, height / 3, width / 3);
  const strength = band * 0.34;
  for (let row = 0; row < canvas.height; row++) {
    const y = (row + 0.5) * height / canvas.height - height / 2;
    const qy = Math.abs(y) - height / 2 + radius;
    for (let column = 0; column < canvas.width; column++) {
      const x = (column + 0.5) * width / canvas.width - width / 2;
      const qx = Math.abs(x) - width / 2 + radius;
      const corner = qx > 0 && qy > 0;
      const length = corner ? Math.hypot(qx, qy) : Math.max(qx, qy);
      const depth = (radius - length) / band;
      const amount = depth > 0 && depth < 1 ? strength * Math.sin(Math.PI * depth) ** 1.4 : 0;
      const nx = Math.sign(x) * (corner ? qx / length : Number(qx > qy));
      const ny = Math.sign(y) * (corner ? qy / length : Number(qy >= qx));
      const index = (row * canvas.width + column) * 4;
      pixels.data[index] = 127.5 + nx * amount / displacementScale * 255;
      pixels.data[index + 1] = 127.5 + ny * amount / displacementScale * 255;
      pixels.data[index + 2] = 128;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}

function createLens(index: number) {
  const filter = document.createElementNS(svgNamespace, 'filter');
  const image = document.createElementNS(svgNamespace, 'feImage');
  const bend = document.createElementNS(svgNamespace, 'feDisplacementMap');
  filter.id = `bleib-glass-lens-${index}`;
  filter.setAttribute('x', '0%');
  filter.setAttribute('y', '0%');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('result', 'edge');
  bend.setAttribute('in', 'SourceGraphic');
  bend.setAttribute('in2', 'edge');
  bend.setAttribute('scale', String(displacementScale));
  bend.setAttribute('xChannelSelector', 'R');
  bend.setAttribute('yChannelSelector', 'G');
  filter.append(image, bend);
  return { filter, image };
}

function initLiquidGlass(pageWallpaper: HTMLElement): void {
  const body = document.body;
  const lenses = [...body.querySelectorAll<HTMLElement>('.glass-card-optics')].flatMap((optics, index) => {
    const wallpaper = optics.querySelector<HTMLElement>(':scope > .glass-card-wallpaper');
    if (!wallpaper) return [];
    const { filter, image } = createLens(index);
    wallpaper.style.setProperty('--glass-wallpaper-filter', `url(#${filter.id})`);
    return [{ optics, wallpaper, filter, image, shape: '', ready: false }];
  });
  if (!lenses.length) return;

  // The filter bends a copy of the page's neutral wallpaper. Content and input controls stay outside it.
  const definitions = document.createElementNS(svgNamespace, 'svg');
  definitions.setAttribute('aria-hidden', 'true');
  definitions.setAttribute('focusable', 'false');
  definitions.setAttribute('width', '0');
  definitions.setAttribute('height', '0');
  definitions.style.position = 'absolute';
  definitions.append(...lenses.map(({ filter }) => filter));
  body.append(definitions);

  const flat = window.matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const active = new Set<typeof lenses[number]>();
  const pending = new Map<typeof lenses[number], { width: number; height: number; radius: number; shape: string }>();
  let frame = 0;
  let mapTimer = 0;
  let needsLayout = true;
  let fixedWallpaper = false;

  function write(wallpaper: HTMLElement, property: string, value: string): void {
    if (wallpaper.style.getPropertyValue(property) !== value) wallpaper.style.setProperty(property, value);
  }

  function renderMaps(): void {
    mapTimer = 0;
    for (const [lens, { width, height, radius, shape }] of pending) {
      lens.shape = shape;
      const map = displacementMap(width, height, radius);
      if (!map) continue;
      const decoded = new Image();
      decoded.onload = () => {
        if (lens.shape !== shape) return;
        lens.image.setAttribute('href', map);
        lens.ready = true;
        if (!flat.matches) lens.optics.dataset.glassReady = '';
      };
      decoded.src = map;
    }
    pending.clear();
  }

  function measure(scrollX: number, scrollY: number): void {
    const page = pageWallpaper.getBoundingClientRect();
    fixedWallpaper = getComputedStyle(pageWallpaper).position === 'fixed';
    const originX = page.left - (fixedWallpaper ? scrollX : 0);
    const originY = page.top - (fixedWallpaper ? scrollY : 0);
    const placements = [...active].map((lens) => {
      const { optics } = lens;
      const style = getComputedStyle(optics);
      return {
        lens,
        rect: optics.getBoundingClientRect(),
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
        corner: Number.parseFloat(style.borderTopLeftRadius) || 0,
      };
    });
    let shapeChanged = false;
    for (const { lens, rect, width, height, corner } of placements) {
      const scale = rect.width / width;
      if (!(width > 0 && height > 0 && scale > 0)) continue;

      const { optics, wallpaper } = lens;
      write(wallpaper, '--glass-wallpaper-x', `${(originX - rect.left) / scale}px`);
      write(wallpaper, '--glass-wallpaper-y', `${(originY - rect.top) / scale}px`);
      write(wallpaper, '--glass-wallpaper-width', `${page.width / scale}px`);
      write(wallpaper, '--glass-wallpaper-height', `${page.height / scale}px`);
      write(wallpaper, '--glass-wallpaper-scale', String(scale));
      if (!optics.hasAttribute('data-glass-aligned')) optics.dataset.glassAligned = '';

      const radius = Math.min(corner, width / 2, height / 2);
      const shape = `${Math.round(width)}:${Math.round(height)}:${radius}`;
      if (lens.ready && !optics.hasAttribute('data-glass-ready')) optics.dataset.glassReady = '';
      if (shape === lens.shape) {
        pending.delete(lens);
      } else if (pending.get(lens)?.shape !== shape) {
        pending.set(lens, { width, height, radius, shape });
        shapeChanged = true;
      }
    }
    // Keep the previous lens during a resize and rebuild only when dimensions settle.
    if (shapeChanged) {
      clearTimeout(mapTimer);
      mapTimer = window.setTimeout(renderMaps, 90);
    }
  }

  function update(): void {
    frame = 0;
    const { scrollX, scrollY } = window;
    if (needsLayout) {
      needsLayout = false;
      measure(scrollX, scrollY);
    }
    for (const { wallpaper } of active) {
      write(wallpaper, '--glass-scroll-x', fixedWallpaper ? `${scrollX}px` : '0px');
      write(wallpaper, '--glass-scroll-y', fixedWallpaper ? `${scrollY}px` : '0px');
    }
  }

  function scheduleUpdate(): void {
    if (!frame && !flat.matches) frame = requestAnimationFrame(update);
  }

  function scheduleLayout(): void {
    needsLayout = true;
    scheduleUpdate();
  }

  flat.addEventListener('change', () => {
    if (flat.matches) {
      cancelAnimationFrame(frame);
      clearTimeout(mapTimer);
      pending.clear();
      frame = 0;
      for (const { optics } of lenses) delete optics.dataset.glassReady;
    } else {
      scheduleLayout();
    }
  });
  const resize = new ResizeObserver(scheduleLayout);
  resize.observe(body);
  resize.observe(pageWallpaper);
  const byElement = new Map(lenses.map((lens) => [lens.optics as Element, lens]));
  const visibility = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const lens = byElement.get(target);
      if (!lens) continue;
      if (isIntersecting) {
        active.add(lens);
        resize.observe(lens.optics);
      } else {
        active.delete(lens);
        pending.delete(lens);
        resize.unobserve(lens.optics);
      }
    }
    scheduleLayout();
  }, { rootMargin: '220px' });
  lenses.forEach(({ optics }) => visibility.observe(optics));
  new MutationObserver(scheduleLayout).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('scroll', () => {
    if (fixedWallpaper && active.size) scheduleUpdate();
  }, { passive: true });
  // A notification can move as it settles without changing its layout box.
  function settle(event: TransitionEvent): void {
    const target = event.target;
    if (event.propertyName === 'transform' && target instanceof Element && [...active].some(({ optics }) => target.contains(optics))) {
      scheduleLayout();
    }
  }
  document.addEventListener('transitionend', settle);
  document.addEventListener('transitioncancel', settle);
  scheduleLayout();
}

const pageWallpaper = document.body.querySelector<HTMLElement>('.site-wallpaper');
if (pageWallpaper) initLiquidGlass(pageWallpaper);
