// A page an AI's site shows before the chat itself: Cloudflare's "Just a moment…" and Turnstile check, or a Google
// sign-in or consent step. bleib waits quietly through it and carries on by itself when the chat box appears; it is
// never "the page changed" (founder, loop 5).
const challengeSelectors = [
  '#challenge-form', '#challenge-running', '#challenge-stage', '#cf-challenge-running', '#cf-please-wait', '.cf-turnstile',
  'iframe[src*="challenges.cloudflare.com"]', 'script[src*="challenges.cloudflare.com"]', 'form[action*="consent.google.com"]',
  'form[action*="accounts.google.com"]',
].join(', ');

export function challengePage(root: Document = document) {
  if (/^(?:just a moment|einen moment|un instant|attention required)/iu.test(root.title.trim())) return true;
  return Boolean(root.querySelector(challengeSelectors));
}
