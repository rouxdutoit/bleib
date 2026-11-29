import outline from '../../../brand/bleib-lockup-current.svg';

export function brandLockup() {
  const vector = new DOMParser().parseFromString(outline, 'image/svg+xml').documentElement;
  const lockup = document.importNode(vector, true) as unknown as SVGSVGElement;
  lockup.classList.add('brand-lockup');
  lockup.setAttribute('role', 'img');
  lockup.setAttribute('aria-label', 'bleib');
  return lockup;
}
