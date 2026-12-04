import { element } from './elements';

// Rule 7: success and new asks are spoken once from a polite status that is mounted before anything can appear.
// Screen readers ignore a live region inserted together with its text, so the region stays and only its text changes.
// Long enough for a screen reader to read a queued sentence in full.
const announcedFor = 8000;

export function announcer() {
  const node = element('p', '', 'visually-hidden');
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  node.setAttribute('aria-atomic', 'true');
  let pending: ReturnType<typeof setTimeout> | undefined;
  let spoken: ReturnType<typeof setTimeout> | undefined;
  return {
    node,
    say(text: string) {
      clearTimeout(pending);
      clearTimeout(spoken);
      node.textContent = '';
      // A new sentence after an empty frame, so the same words twice are spoken twice. Once it has been read out it
      // goes, so an old "Added …" never lingers into the next chat where the page could find it (0.9.11 P2).
      if (text) pending = setTimeout(() => {
        node.textContent = text;
        spoken = setTimeout(() => { node.textContent = ''; }, announcedFor);
      }, 50);
    },
  };
}

// The words a card shows: its title, each pill's label and any line under them, never the controls' names.
export function cardSentence(card: HTMLElement) {
  const title = card.getAttribute('aria-label') ?? card.querySelector('.chat-title-text, h2, h3')?.textContent ?? '';
  const pills = [...card.querySelectorAll<HTMLElement>('.pill')].map(pill =>
    pill.querySelector('.chat-ask-label-hidden')?.textContent ?? pill.querySelector(':scope > span')?.textContent ?? '').filter(Boolean);
  const lines = [...card.querySelectorAll<HTMLElement>(':scope > p.secondary')].map(line => line.textContent ?? '');
  // A compact ask's approval line carries its scope ("For all your AIs and tools", "Replaces Berlin"), so it is spoken too.
  const approval = card.querySelector<HTMLElement>(':scope > .chat-ask-head > .chat-ask-sub')?.textContent ?? '';
  return [title.trim(), approval.trim(), pills.join(', '), ...lines].filter(Boolean).join(' ');
}
