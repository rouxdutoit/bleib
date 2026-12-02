export function initMemoryImport(): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || !('IntersectionObserver' in window)) return;

  for (const scene of document.querySelectorAll<HTMLElement>('[data-memory-import]')) {
    const switches = [...scene.querySelectorAll<HTMLInputElement>('[data-provider-settings] input[role="switch"]')];
    const touched = new Set<HTMLInputElement>();
    const timers: number[] = [];
    let prepared = false;

    for (const control of switches) {
      control.addEventListener('change', () => touched.add(control), { once: true });
    }

    function setSwitch(control: HTMLInputElement, checked: boolean): void {
      if (!touched.has(control)) control.checked = checked;
    }

    function followScene(): void {
      if (!scene.classList.contains('motion-ready')) return;
      if (!prepared) {
        switches.forEach(control => setSwitch(control, true));
        prepared = true;
      }
      if (!scene.classList.contains('s4')) return;

      observer.disconnect();
      switches.forEach((control, index) => {
        timers.push(window.setTimeout(() => setSwitch(control, false), 560 + index * 340));
      });
    }

    const observer = new MutationObserver(followScene);
    observer.observe(scene, { attributes: true, attributeFilter: ['class'] });
    followScene();

    motion.addEventListener('change', () => {
      if (!motion.matches) return;
      observer.disconnect();
      timers.forEach(timer => window.clearTimeout(timer));
      switches.forEach(control => setSwitch(control, false));
    });
  }
}
