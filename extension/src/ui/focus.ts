// Focus that bleib moves, rather than the person, shows no ring until they use the keyboard (founder item 6).
// Return and Space still act on the control; any other key, or leaving it, brings the ring back.
export function focusQuietly(control: HTMLElement) {
  control.dataset.quietFocus = '';
  const reveal = (event: Event) => {
    if (event instanceof KeyboardEvent && (event.key === 'Enter' || event.key === ' ')) return;
    delete control.dataset.quietFocus;
    control.removeEventListener('keydown', reveal);
    control.removeEventListener('blur', reveal);
  };
  control.addEventListener('keydown', reveal);
  control.addEventListener('blur', reveal);
  control.focus({ preventScroll: true });
}
