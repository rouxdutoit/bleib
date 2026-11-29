// Live canary for the AI pages bleib relies on (founder, loop 5; not part of CI). It attaches to a Chrome you are signed
// in to and checks, read-only, each provider's selectors and routes: the account control, the composer, the temporary
// chat control, the reply and "finished" marks on an open conversation, and the memory settings page with its switches.
// It opens its own tabs, types nothing, clicks nothing and closes what it opened.
//
// Start Chrome with a debugging port, sign in to ChatGPT, Claude and Gemini, then run:
//   google-chrome --remote-debugging-port=9222        (a profile you are signed in to)
//   node extension/tools/live-canary.mjs [http://127.0.0.1:9222]
// Optional: open one conversation per AI that has a finished reply first; the canary checks the reply marks there.
import { chromium } from 'playwright';

const endpoint = process.argv[2] ?? 'http://127.0.0.1:9222';
const checks = {
  chatgpt: {
    chat: 'https://chatgpt.com/',
    account: 'button[aria-label="Open profile menu"]',
    composer: '[role="textbox"][contenteditable="true"][data-composer-markdown]',
    // The temporary-chat button lost its data-testid (real-site run, 30 Nov 2026, finding 30).
    temporary: 'button[aria-label="Temporary chat"]',
    reply: '[data-markdown-text-style="assistant-message"]',
    finished: 'button[aria-label="Copy message"]',
    settings: 'https://chatgpt.com/settings/personalization',
    switches: ['Enable ChatGPT memory'],
    // Either label of the chat-history switch counts; ChatGPT now writes "record history" (finding 12).
    optionalSwitches: ['Reference saved memories', 'Reference chat history', 'Reference record history'],
    signIn: 'https://chatgpt.com/auth/login',
  },
  claude: {
    chat: 'https://claude.ai/new',
    account: '[data-testid="user-menu-button"]',
    composer: '[role="textbox"].tiptap.ProseMirror[contenteditable="true"]',
    reply: '[data-testid="assistant-message"]',
    finished: '[data-testid="assistant-message"][data-is-streaming="false"]',
    settings: 'https://claude.ai/new#settings/personalization',
    switches: ['Generate memory from chats', 'Search and reference chats'],
    signIn: 'https://claude.ai/login',
  },
  gemini: {
    chat: 'https://gemini.google.com/app',
    account: 'a[aria-label^="Google Account"]',
    composer: 'rich-textarea [role="textbox"][contenteditable="true"]',
    temporary: 'button[aria-label="Turn on temporary chat"], button[aria-label="Turn off temporary chat"]',
    reply: 'model-response',
    settings: 'https://gemini.google.com/saved-info',
    switches: ['Enables or disables the use of personal Gemini context', 'Enables or disables the saved info feature'],
    signIn: 'https://accounts.google.com/ServiceLogin?passive=1209600&osid=1&continue=https://gemini.google.com/app',
  },
};

const browser = await chromium.connectOverCDP(endpoint);
const context = browser.contexts()[0];
const opened = [];
let failures = 0;
const report = (site, what, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${site.padEnd(8)} ${what}${detail ? ` (${detail})` : ''}`);
};
const present = (page, selector, timeout = 8000) => page.locator(selector).first().waitFor({ state: 'attached', timeout }).then(() => true, () => false);
// A switch by its accessible name, as bleib reads it (memory-guide.ts): its aria-label, or the text of the elements its
// aria-labelledby names, which is how Claude labels its switches today (finding 30).
const switchNamed = (page, label, timeout = 8000) => page.waitForFunction(name => [...document.querySelectorAll('[role="switch"]')].some(node => {
  const ids = node.getAttribute('aria-labelledby');
  const text = ids ? ids.trim().split(/\s+/u).map(id => document.getElementById(id)?.textContent ?? '').join(' ') : node.getAttribute('aria-label') ?? '';
  return text.trim() === name;
}), label, { timeout }).then(() => true, () => false);

try {
  for (const [site, check] of Object.entries(checks)) {
    const page = await context.newPage();
    opened.push(page);
    await page.goto(check.chat, { waitUntil: 'domcontentloaded' });
    report(site, 'signed in (account control)', await present(page, check.account));
    report(site, 'composer, exactly one', await present(page, check.composer) && await page.locator(check.composer).count() === 1);
    if (check.temporary) report(site, 'temporary chat control', await present(page, check.temporary, 4000));
    // Reply marks, on a conversation the person already has open in another tab.
    const conversation = context.pages().find(item => !opened.includes(item) && item.url().startsWith(new URL(check.chat).origin) && item.url() !== check.chat);
    if (conversation) {
      report(site, 'reply mark on an open conversation', await present(conversation, check.reply, 3000));
      if (check.finished) report(site, 'finished mark on an open conversation', await present(conversation, check.finished, 3000));
    } else console.log(`SKIP  ${site.padEnd(8)} reply marks (open a conversation with a finished reply to check them)`);
    await page.goto(check.settings, { waitUntil: 'domcontentloaded' });
    for (const label of check.switches) report(site, `memory switch "${label}"`, await switchNamed(page, label));
    for (const label of check.optionalSwitches ?? []) {
      if (await switchNamed(page, label, 1500)) console.log(`INFO  ${site.padEnd(8)} memory switch "${label}" is shown`);
    }
    const login = await context.newPage();
    opened.push(login);
    const response = await login.goto(check.signIn, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
    report(site, 'sign-in address resolves', Boolean(response && response.status() < 400), String(response?.status() ?? 'no response'));
  }
} finally {
  // Only the tabs the canary opened are closed; your Chrome and its other tabs stay as they were.
  for (const page of opened) await page.close().catch(() => {});
}
console.log(failures ? `\n${failures} check(s) failed: a provider changed its page. Update the selectors in providers.ts, import-answer.ts or memory-guide.ts.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
