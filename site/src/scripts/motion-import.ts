const SETTINGS_REVEAL_PAUSE = 680;
const SWITCH_STAGGER = 400;

export function initMemoryImport(): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || !('IntersectionObserver' in window)) return;

  for (const scene of document.querySelectorAll<HTMLElement>('[data-memory-import]')) {
    const settings = scene.querySelector<HTMLElement>('[data-provider-settings]');
    if (!settings) continue;

    const switches = [...settings.querySelectorAll('[data-memory-switch]')];
    const timers: number[] = [];
    let prepared = false;

    const measureSettings = () => scene.style.setProperty('--import-settings-height', `${settings.offsetHeight}px`);
    const layout = new ResizeObserver(measureSettings);
    layout.observe(settings);
    measureSettings();

    function followScene(): void {
      if (!scene.classList.contains('motion-ready')) return;
      if (!prepared) {
        switches.forEach(indicator => indicator.setAttribute('data-on', ''));
        prepared = true;
      }
      if (!scene.classList.contains('s4')) return;

      observer.disconnect();
      layout.disconnect();
      switches.forEach((indicator, index) => {
        timers.push(window.setTimeout(() => indicator.removeAttribute('data-on'), SETTINGS_REVEAL_PAUSE + index * SWITCH_STAGGER));
      });
    }

    const observer = new MutationObserver(followScene);
    observer.observe(scene, { attributes: true, attributeFilter: ['class'] });
    followScene();

    motion.addEventListener('change', () => {
      if (!motion.matches) return;
      observer.disconnect();
      layout.disconnect();
      timers.forEach(timer => window.clearTimeout(timer));
      switches.forEach(indicator => indicator.removeAttribute('data-on'));
    });
  }
}
