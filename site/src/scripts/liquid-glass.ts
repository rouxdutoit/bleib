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
    return [{ optics, filter, image, shape: '', ready: false }];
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
  let frame = 0;
  let needsLayout = true;
  let fixedWallpaper = false;
  let lastScrollX = NaN;
  let lastScrollY = NaN;
  function measure(scrollX: number, scrollY: number): void {
    const page = pageWallpaper.getBoundingClientRect();
    fixedWallpaper = getComputedStyle(pageWallpaper).position === 'fixed';
    const originX = page.left - (fixedWallpaper ? scrollX : 0);
    const originY = page.top - (fixedWallpaper ? scrollY : 0);
    const placements = lenses.map(({ optics }) => {
      const style = getComputedStyle(optics);
      return {
        rect: optics.getBoundingClientRect(),
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
        corner: Number.parseFloat(style.borderTopLeftRadius) || 0,
      };
    });
    lenses.forEach((lens, index) => {
      const { rect, width, height, corner } = placements[index];
      const scale = rect.width / width;
      if (!(width > 0 && height > 0 && scale > 0)) return;

      const { optics } = lens;
      optics.style.setProperty('--glass-wallpaper-x', `${(originX - rect.left) / scale}px`);
      optics.style.setProperty('--glass-wallpaper-y', `${(originY - rect.top) / scale}px`);
      optics.style.setProperty('--glass-wallpaper-width', `${page.width / scale}px`);
      optics.style.setProperty('--glass-wallpaper-height', `${page.height / scale}px`);
      optics.style.setProperty('--glass-wallpaper-scale', String(scale));

      const radius = Math.min(corner, width / 2, height / 2);
      const shape = `${Math.round(width)}:${Math.round(height)}:${radius}`;
      if (shape === lens.shape) {
        if (lens.ready) optics.dataset.glassReady = '';
        return;
      }

      lens.shape = shape;
      const map = displacementMap(width, height, radius);
      if (!map) return;
      const decoded = new Image();
      decoded.onload = () => {
        if (lens.shape !== shape) return;
        lens.image.setAttribute('href', map);
        lens.ready = true;
        if (!flat.matches) optics.dataset.glassReady = '';
      };
      decoded.src = map;
    });
  }

  function update(): void {
    frame = 0;
    const { scrollX, scrollY } = window;
    if (needsLayout) {
      needsLayout = false;
      measure(scrollX, scrollY);
    }
    if (!fixedWallpaper) return;
    if (scrollX !== lastScrollX) {
      body.style.setProperty('--glass-scroll-x', `${scrollX}px`);
      lastScrollX = scrollX;
    }
    if (scrollY !== lastScrollY) {
      body.style.setProperty('--glass-scroll-y', `${scrollY}px`);
      lastScrollY = scrollY;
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
      frame = 0;
      for (const { optics } of lenses) delete optics.dataset.glassReady;
    } else {
      scheduleLayout();
    }
  });
  const resize = new ResizeObserver(scheduleLayout);
  resize.observe(body);
  resize.observe(pageWallpaper);
  for (const { optics } of lenses) resize.observe(optics);
  new MutationObserver(scheduleLayout).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('scroll', () => {
    if (fixedWallpaper) scheduleUpdate();
  }, { passive: true });
  // A notification can move as it settles without changing its layout box.
  function settle(event: TransitionEvent): void {
    const target = event.target;
    if (event.propertyName === 'transform' && target instanceof Element && lenses.some(({ optics }) => target.contains(optics))) {
      scheduleLayout();
    }
  }
  document.addEventListener('transitionend', settle);
  document.addEventListener('transitioncancel', settle);
  scheduleLayout();
}

const pageWallpaper = document.body.querySelector<HTMLElement>('.site-wallpaper');
if (pageWallpaper) initLiquidGlass(pageWallpaper);
