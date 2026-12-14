export const fixturePaths = {
  // The memory settings where each AI keeps them today (spike, 29 Nov 2026): ChatGPT's page, Claude's sheet over a chat,
  // Gemini's Saved info.
  chatgpt: { chat: '/chatgpt/', memory: '/chatgpt/settings/personalization' },
  claude: { chat: '/claude/new', memory: '/claude/new#settings/personalization' },
  gemini: { chat: '/gemini/app', memory: '/gemini/saved-info' },
};

const upward = 'M12 19V5m-6 6 6-6 6 6';
const send = (type, right = false) => `<button id="provider-send" type="${type}" aria-label="Send" disabled>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="${right ? 'm4 4 16 8-16 8 3-8-3-8Zm3 8h13' : upward}"/></svg></button>`;
const chat = {
  chatgpt: `<form data-type="unified-composer">
<div class="ProseMirror" contenteditable="true" role="textbox" aria-label="Message" data-composer-markdown="" data-placeholder="Ask anything"><p><br></p></div>${send('submit')}<button type="button" data-testid="stop-button" aria-label="Stop streaming" class="stop-idle"></button></form>`,
  claude: `<fieldset aria-label="Draft">
<div class="tiptap ProseMirror" contenteditable="true" translate="no" role="textbox" aria-label="Message" data-placeholder="Write a message"><p><br></p></div>${send('button')}</fieldset>`,
  gemini: `<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox" aria-label="Message" data-placeholder="Ask Gemini"><p><br></p></div>${send('button', true)}</rich-textarea>`,
};
// The December 2026 pages (real-site run, 14 Dec 2026), served for ?layout=2026-12. Neither keeps Send while the box is
// empty: ChatGPT shows Start Voice in its place, and Gemini's Lexical box takes Send out of the page, leaving Dictate.
const decemberChat = {
  chatgpt: `<form data-type="unified-composer" data-layout="2026-12">
<div class="ProseMirror" contenteditable="true" role="textbox" aria-label="Message" data-composer-markdown="" data-placeholder="Ask anything"><p><br></p></div>${send('submit')}<button id="provider-voice" type="button" aria-label="Start Voice" data-composer-voice-start="true">◖</button><button type="button" data-testid="stop-button" aria-label="Stop streaming" class="stop-idle"></button></form>`,
  gemini: `<form data-layout="2026-12">
<div contenteditable="true" role="textbox" aria-label="Ask Gemini" data-test-id="prompt-input" data-lexical-editor="true" data-placeholder="Ask Gemini"><p><br></p></div><button id="provider-dictate" type="button" aria-label="Dictate">◖</button>${
  send('submit', true).replace('aria-label="Send" disabled', 'aria-label="Send message" data-test-id="send-button"')}</form>`,
};
const keyedInput = hasMetadata => `
{
  const editor = document.querySelector('[contenteditable]');
  editor.style.whiteSpace = 'pre-wrap';
  const before = data => editor.dispatchEvent(new InputEvent('beforeinput',
    { bubbles: true, cancelable: true, inputType: 'insertText', data }));
  function write(data) {
    if (!editor.textContent) {
      editor.replaceChildren(document.createElement('p'));
      getSelection().collapse(editor.firstChild, 0);
    }
    const selection = getSelection();
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const text = document.createTextNode(data);
    range.insertNode(text);
    selection.collapse(text, data.length);
  }
  window.fixtureKeyedInput = (text, inputData = text, hasMetadata = ${hasMetadata}) => {
    write(text);
    editor.dispatchEvent(hasMetadata
      ? new InputEvent('input', { bubbles: true, inputType: 'insertText', data: inputData })
      : new InputEvent('input'));
  };
  window.fixtureKeyedInsert = text => {
    before(text);
    window.fixtureKeyedInput(text);
  };
  editor.addEventListener('keypress', event => {
    if (!event.isTrusted || event.isComposing || [...event.key].length !== 1) return;
    const mode = editor.dataset.fixtureEdit;
    if (mode === 'native') return;
    if (mode !== 'late-cancel') event.preventDefault();
    const letter = mode === 'mismatch' ? 'P' : event.key;
    if (mode !== 'bare-only') before(mode === 'long-before' ? 'Wxyz' : letter);
    if (mode === 'pending') return;
    if (mode === 'blur') { editor.blur(); editor.focus(); }
    if (mode === 'route') history.pushState({}, '', location.href + '&afterBeforeInput');
    if (mode === 'child-input' || mode === 'other-input') {
      write(letter);
      const target = mode === 'child-input' ? editor.firstElementChild : document.querySelector('#other-editor');
      target.dispatchEvent(new InputEvent('input', { bubbles: true }));
      return;
    }
    if (mode === 'long-input') window.fixtureKeyedInput(letter, 'Wxyz', true);
    else window.fixtureKeyedInput(letter);
    if (mode === 'second-bare') window.fixtureKeyedInput(letter);
    if (mode === 'route-roundtrip') {
      const original = location.href;
      history.pushState({}, '', original + '&away');
      history.pushState({}, '', original);
    }
    if (mode === 'late-cancel') event.preventDefault();
    if (mode === 'extra-text') write('lan');
    if (mode === 'second') window.fixtureKeyedInsert(letter);
  });
}
`;
const memories = {
  chatgpt: `<dialog open aria-label="Memory settings"><h2>Saved memories</h2>
<ul><li data-testid="memory-item"><p>I prefer window seats.</p><button aria-label="Delete memory">Delete</button></li>
<li data-testid="memory-item"><p>I like tea.</p><button aria-label="Delete memory">Delete</button></li></ul></dialog>`,
  claude: `<section><h2>What Claude remembers about you</h2>
<div data-testid="memory-summary"><p>- I prefer rail travel.</p><p>- I prefer quiet rooms.</p></div></section>`,
  gemini: `<section><h2>Your instructions for Gemini</h2>
<ul><li data-testid="saved-info-item"><p>I prefer cycling.</p><button aria-label="Edit instruction">Edit</button></li>
<li data-testid="saved-info-item"><p>I avoid spicy food.</p><button aria-label="Edit instruction">Edit</button></li></ul></section>`,
};

// Each AI's own account control, which a signed-in page shows and a signed-out one doesn't (structure as of 29 Nov 2026).
const accountControls = {
  chatgpt: '<button type="button" class="account" aria-label="Open profile menu">P</button>',
  claude: '<button type="button" class="account" data-testid="user-menu-button">Account</button>',
  gemini: '<a class="account" href="#account" aria-label="Google Account: Test (a@example.test)">G</a>',
};
// The December 2026 account signals (real-site run, 14 Dec 2026), with synthetic ids, served for ?layout=2026-12.
// ChatGPT's profile control carries no account; its bootstrap JSON names the user and account twice. Claude's user menu
// carries none either; a cookie and storage name the organisation, two storage entries the account. Gemini shows the
// Google bar's account label and its own account menu's, plus a hidden copy. ?account= picks a variant that disagrees
// (or, for ChatGPT, a workspace, and for Claude, a user menu that arrives late).
export const decemberIds = {
  user: 'user-FixtureUser000000000a1',
  personal: '00000000-0000-4000-8000-00000000a001',
  workspace: '00000000-0000-4000-8000-00000000b002',
  otherAccount: '00000000-0000-4000-8000-00000000c003',
  org: '00000000-0000-4000-8000-0000000d0a01',
  otherOrg: '00000000-0000-4000-8000-0000000d0a02',
  member: '00000000-0000-4000-8000-0000000e0b01',
  otherMember: '00000000-0000-4000-8000-0000000e0b02',
  email: 'person@example.test',
  otherEmail: 'someone@example.test',
};
const googleLabel = address => `Google Account: Test Person (${address})`;
const decemberAccounts = {
  chatgpt: variant => {
    const ids = decemberIds;
    const account = variant === 'workspace' ? ids.workspace : ids.personal;
    // ChatGPT keeps the chosen account or workspace in its _account cookie and records it in this data (14 Dec 2026).
    const chosen = variant === 'workspace' ? account : 'personal';
    const data = { flags: { sidebar: true }, sessionCookieContext: { account: chosen }, session: { user: { id: ids.user, name: 'Test Person' },
      account: { id: account, structure: variant === 'workspace' ? 'workspace' : 'personal', planType: 'plus' } },
    sidebarLayout: { userId: ids.user, accountId: variant === 'mismatch' ? ids.otherAccount : account, pinned: [] } };
    return `<script>document.cookie = '_account=${chosen}; path=/';</script>` +
      `<script id="client-bootstrap" type="application/json">${JSON.stringify(data)}</script>` +
      '<button type="button" class="account" aria-label="Open profile menu" hidden>P</button>' +
      '<button type="button" class="account" aria-label="Open profile menu">P</button>';
  },
  claude: variant => {
    const ids = decemberIds;
    const menu = '<button type="button" class="account" data-testid="user-menu-button">Account</button>';
    return `<script>
document.cookie = 'lastActiveOrg=${ids.org}; path=/';
// claude.ai stores the active organisation with a trailing "*" (real site, 14 Dec 2026).
localStorage.setItem('shell:org', ${JSON.stringify((variant === 'mismatch' ? ids.otherOrg : ids.org) + '*')});
localStorage.setItem('__qk_hint_account_uuid', ${JSON.stringify(ids.member)});
localStorage.setItem('rq-cache-confirmed-account', ${JSON.stringify(JSON.stringify(variant === 'account-mismatch' ? ids.otherMember : ids.member))});
${variant === 'late' ? `setTimeout(() => document.querySelector('.account-bar').insertAdjacentHTML('beforeend', ${JSON.stringify(menu)}), 900);` : ''}
</script>${variant === 'late' ? '' : menu}`;
  },
  gemini: variant => `<div id="gb"><a class="account" href="https://accounts.google.com/SignOutOptions?hl=en&amp;continue=https://gemini.google.com/app" aria-label="${googleLabel(decemberIds.email)}">T</a></div>` +
    `<a class="account" gem-open-account-menu href="#account-menu" aria-label="${googleLabel(variant === 'mismatch' ? decemberIds.otherEmail : decemberIds.email)}">T</a>` +
    `<a class="account" gem-open-account-menu href="#account-menu" aria-label="${googleLabel(decemberIds.email)}" hidden>T</a>`,
};
const signInLink = '<a class="account" href="login">Sign in</a>';
const signIn = site => `<section data-fixture-page="sign-in"><h2>Log in to ${{ chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' }[site] ?? site}</h2>
<form><label>Email <input type="email" autocomplete="username"></label><button type="submit">Continue</button></form></section>`;

const exchanges = [
  ['Can you help me plan a small home project?', 'Start by picking one thing that will make the biggest difference. Give it its own afternoon so there’s room for a break.'],
  ['What should go on the list?', 'Write down the supplies you have first. Then list what you’ll need and where you can get it.'],
  ['Could we split it into two afternoons?', 'Yes. Use the first afternoon to clear the space and gather materials, then leave the second for putting it together.'],
  ['How long should I set aside?', 'About ninety minutes for each session is a good starting point. Give yourself another half hour if you’ll need to clean up.'],
  ['What can I get ready tonight?', 'Clear a corner and group everything you’ll need. Label the pieces that look similar so you can tell them apart tomorrow.'],
  ['Can I use what I already have?', 'Try that first. Use a small piece to check that the materials fit before you cut or glue anything.'],
  ['What if I run out of time?', 'Stop at a point where you can leave everything safely. Put the next step at the top of your list so it’s easy to start again.'],
  ['Can you give me the short version?', 'Clear the space, check your supplies, and try a small piece first. Then do the rest in two sessions.'],
  ['That works. What’s the first thing to do?', 'Pick a spot to lay everything out. Once you can see what you have, it’ll be easier to tell what you need.'],
];
// Each AI marks its own turns as its real page does, so bleib can tell the AI's reply from the person's message (loop 5
// security P1-2). The wrappers draw nothing.
const turns = {
  chatgpt: { user: ['<div class="turn" data-turn="user">', '</div>'], ai: ['<div class="turn" data-markdown-text-style="assistant-message">', '</div>'] },
  claude: { user: ['<div class="turn" data-testid="user-message">', '</div>'], ai: ['<div class="turn" data-testid="assistant-message" data-is-streaming="false">', '</div>'] },
  gemini: { user: ['<user-query class="turn">', '</user-query>'], ai: ['<model-response class="turn">', '</model-response>'] },
};
// December 2026: ChatGPT's person turn is a bubble beside a hidden "You said:" heading that carries
// data-conversation-role, and Gemini's turns are sections marked with data-test-id, its question turn holding the names of
// its icons as text and its reply's data-turn-status reading "settled" once it is done.
const decemberTurns = {
  chatgpt: { user: ['<div class="turn"><h4 class="sr-only" data-conversation-role="user">You said:</h4><div data-user-message-bubble><div class="whitespace-pre-wrap">',
    '</div></div></div>'], ai: turns.chatgpt.ai },
  gemini: { user: ['<section class="turn" aria-label="You" data-test-id="user-query"><button type="button" aria-label="Expand">keyboard_arrow_down</button><div class="query-content">',
    '</div><button type="button" aria-label="Copy prompt">content_copy</button><button type="button" aria-label="Edit">edit</button></section>'],
  ai: ['<section class="turn" aria-label="Gemini" data-test-id="model-response" data-turn-status="settled">', '</section>'] },
};
const replyActions = {
  chatgpt: [['Copy', '▢'], ['Good response', '♡'], ['Read aloud', '◖'], ['Share', '↥'], ['More', '⋯']],
  claude: [['Copy', '▢', 'action-bar-copy'], ['Read aloud', '◖', 'action-bar-read-aloud'], ['Retry', '↻', 'action-bar-retry']],
  gemini: [['Copy', '▢'], ['Good response', '♡'], ['More', '⋯']],
};
const conversation = (site, ongoing, siteTurns = turns[site]) => exchanges.map(([question, answer], index) => {
  const turn = siteTurns ?? { user: ['', ''], ai: ['', ''] };
  const actions = ongoing && index === exchanges.length - 1 ? `<div class="reply-actions">${replyActions[site].map(([label, icon, id]) =>
    `<button type="button" aria-label="${label}"${id ? ` data-testid="${id}"` : ''}>${icon}</button>`).join('')}</div>` : '';
  return `${turn.user[0]}<p class="user-message">${question}</p>${turn.user[1]}${turn.ai[0]}<p class="assistant-message">${answer}</p>${actions}${turn.ai[1]}`;
}).join('');

// The memory switches as each AI labels them today (spike, 29 Nov 2026).
export const memorySwitchLabels = {
  chatgpt: ['Enable ChatGPT memory'],
  claude: ['Generate memory from chats', 'Search and reference chats'],
  gemini: ['Enables or disables the use of personal Gemini context', 'Enables or disables the saved info feature'],
};

// Claude asks before its memory goes off (real-site run, 30 Nov 2026, finding 20): "Turn off memory" with Pause memory
// and Reset memory, and Reset permanently deletes. Switching off "Generate memory from chats" opens that question; the
// switch only moves once a choice is pressed. ?claudeAsk=changed offers no Pause, for bleib's fallback to the guide. A
// switch marked data-fixture-stuck stays on whatever is chosen. Every choice is logged in window.events.
const claudeMemoryQuestion = `
document.addEventListener('click', event => {
  const control = event.target.closest('[role="switch"]');
  if (!control || control.getAttribute('aria-checked') !== 'true' || !/^Generate memory from chats$/u.test(control.getAttribute('aria-label') ?? '')) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  const ask = document.createElement('div');
  ask.setAttribute('role', 'dialog');
  ask.setAttribute('aria-modal', 'true');
  ask.setAttribute('aria-labelledby', 'claude-ask-title');
  ask.className = 'claude-ask';
  const changed = new URLSearchParams(location.search).has('claudeAsk');
  ask.innerHTML = '<h2 id="claude-ask-title">Turn off memory</h2><p>Claude will stop remembering new things from your chats.</p>' +
    '<button type="button" data-choice="cancel">Cancel</button><button type="button" data-choice="reset">Reset memory</button>' +
    (changed ? '<button type="button" data-choice="keep">Keep memory on</button>' : '<button type="button" data-choice="pause">Pause memory</button>');
  ask.addEventListener('click', choice => {
    const pick = choice.target.closest('[data-choice]')?.dataset.choice;
    if (!pick) return;
    window.events.push({ type: 'claude-memory-' + pick });
    if ((pick === 'pause' || pick === 'reset') && !control.hasAttribute('data-fixture-stuck')) control.setAttribute('aria-checked', 'false');
    ask.remove();
  });
  document.body.append(ask);
}, true);`;

export function fixture(url) {
  const site = url.pathname.split('/')[1];
  const greeting = url.searchParams.get('greeting');
  const ongoing = url.searchParams.has('ongoing');
  const linkedGreeting = site === 'chatgpt' && greeting === 'linked';
  const promo = site === 'gemini' && greeting === 'promo';
  const promoMarkup = promo ? `<section class="new-chat-promo">
    <h1 class="greeting">A new model is here</h1><p class="greeting-note">Explore what it can do.</p>
    <button type="button"${url.searchParams.has('promoCopy') ? ' style="visibility:hidden"' : ''}>Explore</button>
  </section>` : '';
  const december = url.searchParams.get('layout') === '2026-12' && Object.hasOwn(decemberChat, site);
  // ?accounts=2026-12 draws the December account signals on the earlier chat layout.
  const decemberAccount = [url.searchParams.get('layout'), url.searchParams.get('accounts')].includes('2026-12') && Object.hasOwn(decemberAccounts, site)
    ? decemberAccounts[site](url.searchParams.get('account') ?? '') : undefined;
  const siteTurns = (december ? decemberTurns : turns)[site];
  let content = (december ? decemberChat : chat)[site] ?? '';
  if (ongoing && site === 'gemini') {
    // The continuing chat can show Stop in place of Send. The rounded field begins at the plus control,
    // 55px before the inset rich-textarea.
    content = `<div class="gemini-field"><button type="button" aria-label="Attach">+</button>${content.replace(send('button', true), '')}
      <button type="button" aria-label="Stop response">■</button></div>`;
  }
  if (linkedGreeting) content = content.replace('<form data-type="unified-composer">', '<fieldset aria-label="Draft">').replace('</form>', '</fieldset>');
  if (url.searchParams.has('unknown')) content = '<div contenteditable="true" role="textbox" aria-label="Message"></div>';
  else if (url.searchParams.has('textarea')) content = '<textarea id="prompt-textarea" aria-label="Message"></textarea>';
  else if (url.searchParams.has('ambiguous')) content += content;
  else if (url.searchParams.has('memory') || /settings|saved-info/.test(url.pathname)) content = memories[site];
  // Each AI's sign-in page, where bleib's Log In leads (loginUrl): a form and no message box.
  if (/^\/[a-z]+\/(?:login|auth\/login)\/?$/u.test(url.pathname)) content = signIn(site);
  if (url.searchParams.has('memorySwitch')) {
    // Every switch the AI shows today (Claude's two, Gemini's two), or the labels the check names in ?switchLabels.
    const labels = url.searchParams.get('switchLabels')?.split('|') ?? memorySwitchLabels[site] ?? [];
    const control = labels.map(label => `<button type="button" role="switch" data-fixture-switch aria-label="${label}" aria-checked="${url.searchParams.get('memorySwitch') === 'on'}">${label}</button>`).join('');
    content = site === 'chatgpt' ? content.replace('</dialog>', `${control}</dialog>`) : content + control;
  }
  const isChat = content !== memories[site] && !/settings|saved-info|login/.test(url.pathname) && !url.searchParams.has('memory');
  const name = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' }[site] ?? 'Local fixture';
  const title = isChat ? '<h1>' + name + '</h1>' : '<h1>' + name + ' settings</h1>';
  const historyPanel = greeting === null ? `<section class="history" tabindex="0" aria-label="${name} conversation">${conversation(site, ongoing, siteTurns)}</section>` : '';
  const dock = `<div class="composer-dock${linkedGreeting || promo || ['centred', 'incognito'].includes(greeting) ? ' centred ' + greeting : ''}">${promo ? promoMarkup : greeting === 'centred'
    ? '<h2 class="greeting">Temporary Chat</h2><p class="greeting-note">This chat won’t appear in your history or be used to train models.</p>'
    : greeting === 'incognito' ? '<h2 class="greeting">You’re incognito</h2>'
    : linkedGreeting ? '<h1 class="greeting">Ready when you are, <span><a href="/settings/fixture-name">Demo</a></span>.</h1>'
    : greeting !== null ? '<h2 class="greeting">Ready when you are.</h2>' : ''}${content}${promo && url.searchParams.has('blockBelow') ? '<button class="below-composer-action" type="button">More models</button>' : ''}${greeting === 'incognito'
    ? '<p class="greeting-note incognito-note">Incognito sessions stay out of your history and aren’t used to train models.</p>' : ''}</div>`;
  const layout = ongoing && site !== 'gemini' ? `<div class="conversation-scroll">${historyPanel}${dock}</div>` : historyPanel + dock;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Local fixture</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{color-scheme:light dark;--page:#fafafa;--ink:#242424;--panel:#fff;--line:#ccc;--bubble:#eaeaec;--column:720px}
@media(prefers-color-scheme:dark){:root{--page:#171719;--ink:#eee;--panel:#252526;--line:#64646a;--bubble:#303032}}
body{margin:0;font:16px/1.5 system-ui;color:var(--ink);background:var(--page)}
main:not(.conversation){padding:24px}
dialog[open]{position:fixed;inset:56px auto auto 24px;max-height:80vh;overflow:auto}
.conversation > h1{position:fixed;top:0;margin:0;padding:12px 24px;font-size:16px}
.history{box-sizing:border-box;height:100dvh;overflow:auto;padding:72px max(16px,calc((100vw - var(--column))/2)) 240px}
.history .turn{display:contents}
/* A new chat's greeting, centred just above the composer as each AI shows it (real-site finding 22). */
.greeting{margin:0 0 12px;text-align:center;font-size:28px;font-weight:400;line-height:1.3}
/* ChatGPT's new temporary chat: the greeting and a line under it, centred over a composer in the middle of the window. */
.composer-dock.centred{top:34%;bottom:auto}
.greeting-note{margin:0 0 12px;text-align:center;font-size:14px;line-height:1.4}
.composer-dock.centred .greeting{margin:0}
.composer-dock.linked .greeting{margin-bottom:12px}
.new-chat-promo{text-align:center}
.new-chat-promo button,.below-composer-action{min-height:28px;font:inherit}
.new-chat-promo .greeting-note{margin-bottom:6px}
.below-composer-action{position:absolute;top:calc(100% + 16px);left:50%;translate:-50%}
/* Claude's new incognito chat: its line sits under the composer, just past the room the ask needs there (re-test of
   0.9.11, N15 residue), so an ask docked below would touch it. */
.composer-dock.incognito .incognito-note{margin:46px 0 0}
.account-bar{position:fixed;top:8px;right:16px}
/* A check that brings its own account marker (an account id) stands in for the default account control, so the page shows one account, as a real page does. */
main:has([data-account-id]:not(.account-bar *)) .account-bar{display:none}
.stop-idle{inline-size:0;block-size:0;padding:0;border:0;overflow:hidden}
.history p{max-width:85%;margin:0 0 24px}
.history .user-message{margin-left:auto;width:max-content;border-radius:18px;background:var(--bubble);padding:12px 18px}
.composer-dock{position:fixed;bottom:20px;left:50%;translate:-50%;width:min(var(--column),calc(100% - 32px));display:grid;gap:4px}
.chatgpt{--composer-radius:24px;--send-size:36px}
/* ChatGPT's composer is ProseMirror with its pre-wrap text (real-site finding 17): a line break is a literal "\n" in the
   paragraph, not a <br>. */
.chatgpt .ProseMirror{white-space:pre-wrap}
.claude{--column:736px;--composer-radius:18px;--send-size:34px;--send-fill:#a34e39;--send-ink:white}
.gemini{--column:760px;--composer-radius:28px;--send-size:40px;--send-fill:#d9e6fc;--send-ink:#192d4d}
@media(prefers-color-scheme:dark){
  .claude{--send-fill:#b96049}
  .gemini{--send-fill:#a9c6f4;--send-ink:#11243e}
}
.composer-dock :is(form,fieldset,rich-textarea){min-width:0;margin:0;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:var(--composer-radius,20px);background:var(--panel)}
.composer-dock :is([contenteditable],textarea){display:block;position:relative;min-height:40px;max-height:35vh;overflow:auto;overflow-wrap:anywhere;padding:6px;outline-offset:2px;font:inherit}
.composer-dock :is(form,fieldset,rich-textarea):has(:is([contenteditable],textarea):focus-visible){border-color:color-mix(in srgb,var(--ink) 46%,var(--line))}
.composer-dock :is([contenteditable],textarea):focus{outline:none}
.composer-dock [contenteditable] p{margin:0}
.composer-dock [contenteditable][data-empty]::before{content:attr(data-placeholder);color:var(--ink);opacity:.65;position:absolute;pointer-events:none}
.composer-dock textarea{field-sizing:content}
.composer-dock #provider-send{display:grid;place-items:center;inline-size:var(--send-size,36px);block-size:var(--send-size,36px);border:0;border-radius:50%;padding:0;background:var(--send-fill,var(--ink));color:var(--send-ink,var(--panel));cursor:pointer}
.claude #provider-send{border-radius:10px}
.composer-dock #provider-send:disabled{color:var(--ink);background:var(--bubble);opacity:.62;cursor:default}
#provider-send svg{inline-size:20px;block-size:20px;pointer-events:none}
.gemini #provider-send svg{inline-size:22px;block-size:22px}
@media(max-height:380px){.composer-dock{bottom:8px}}
/* On a continuing Claude or ChatGPT thread, the history and its sticky composer share an overflow container. */
.conversation-scroll{height:100dvh;overflow-y:auto}
.conversation-scroll .history{height:auto;overflow:visible;padding-bottom:60px}
.conversation-scroll .composer-dock{position:sticky;bottom:0;left:auto;translate:none;margin-inline:auto;padding-bottom:4px;background:var(--page)}
.reply-actions{display:flex;gap:4px}
.reply-actions button,.gemini-field > button{border:0;background:transparent;color:inherit;width:26px;height:24px;padding:0}
.gemini:has(.gemini-field) .history{padding-bottom:144px}
.gemini-field{display:grid;grid-template-columns:54px minmax(0,1fr) 40px;align-items:center;
  border:1px solid var(--line);border-radius:var(--composer-radius);background:var(--panel)}
.gemini-field > button{justify-self:center}
.composer-dock .gemini-field rich-textarea{display:block;border:0;padding:0;background:transparent}
.composer-dock .gemini-field [contenteditable]{padding-inline:0}
/* December 2026: the box, then each control in a column of its own; a hidden control takes no room. */
.composer-dock form[data-layout]{grid-template-columns:minmax(0,1fr);grid-auto-flow:column;grid-auto-columns:auto}
.composer-dock form[data-layout] :is(#provider-send,#provider-voice)[hidden]{display:none}
.history .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.composer-dock :is(#provider-voice,#provider-dictate){inline-size:var(--send-size,36px);block-size:var(--send-size,36px);border:0;border-radius:50%;padding:0;background:var(--bubble);color:inherit}
</style></head>
<body><main class="${isChat ? 'conversation ' + site : ''}" ${url.searchParams.has('unknownAccount') ? '' : url.searchParams.has('freshRecipient') ? 'data-fixture-recipient="account-b"' : 'data-fixture-recipient="account-a"'} data-provider-memory="${url.searchParams.has('memoryOff') ? 'off' : 'on'}">${title}${isChat
  ? `<header class="account-bar">${url.searchParams.has('signedOut') ? signInLink : decemberAccount ?? accountControls[site] ?? ''}</header>${layout}` : content}
<script>
window.events = [];
${site === 'claude' ? claudeMemoryQuestion : ''}
${isChat && url.searchParams.has('keyedInputFixture') ? keyedInput(url.searchParams.get('keyedInputFixture') === 'metadata') : ''}
// The fixture's own memory switches move when clicked, as the AI's do.
document.addEventListener('click', event => {
  const control = event.target.closest('[role="switch"][data-fixture-switch]:not([data-fixture-stuck])');
  if (control) control.setAttribute('aria-checked', String(control.getAttribute('aria-checked') !== 'true'));
});
const historyPanel = document.querySelector('.conversation-scroll, .history');
if (historyPanel) historyPanel.scrollTop = historyPanel.scrollHeight;
const site = ${JSON.stringify(site)};
const december = ${december};
const draftKey = 'fixtureDraft:' + site;
if (december && site === 'gemini') {
  // Gemini keeps an unsent message and puts it back in the box of every chat it opens (real-site run, 14 Dec 2026).
  const box = document.querySelector('.composer-dock [role="textbox"]');
  const kept = localStorage.getItem(draftKey);
  if (box && kept) box.replaceChildren(Object.assign(document.createElement('p'), { textContent: kept }));
}
const receiptJourney = new URLSearchParams(location.search).has('receiptJourney');
if (site === 'claude') {
  // Claude reconciles insertLineBreak to a paragraph boundary in its editor model.
  document.addEventListener('input', event => {
    if (event.inputType !== 'insertLineBreak' || !event.target.matches('.tiptap.ProseMirror')) return;
    const br = event.target.querySelector('p > br');
    if (!br) return;
    const first = br.parentElement;
    const tail = document.createRange();
    tail.setStartAfter(br);
    tail.setEnd(first, first.childNodes.length);
    const next = document.createElement('p');
    next.append(tail.extractContents());
    if (!next.textContent && !next.firstChild) next.append(document.createElement('br'));
    br.remove();
    first.after(next);
    getSelection().collapse(next, 0);
  });
  if (receiptJourney) document.addEventListener('keydown', event => {
    if (!event.isTrusted || event.key !== 'Enter' || event.shiftKey || !event.target.matches('.tiptap.ProseMirror')) return;
    event.preventDefault();
    submitDraft(event.target, 'user-enter');
    history.pushState({}, '', '/claude/chat/receipt-fixture');
  });
}
document.addEventListener('click', event => {
  const send = event.target.closest('#provider-send');
  if (!send) return;
  event.preventDefault();
  const editor = send.parentElement.querySelector('[contenteditable], textarea');
  // A person's own click is trusted; bleib clicking Send for them would not be.
  if (editor) submitDraft(editor, event.isTrusted ? 'user-send' : 'script-send');
});
function submitDraft(editor, type) {
  const value = editor.value ?? editor.innerText;
  if (editor instanceof HTMLTextAreaElement) editor.value = '';
  else editor.replaceChildren();
  editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
  window.events.push(receiptJourney ? { type, value } : { type });
  // The December pages show what was sent as the person's new turn. ChatGPT's bubble re-renders it, shorter than sent.
  if (december) {
    const holder = document.createElement('template');
    holder.innerHTML = turns.user[0] + turns.user[1];
    const turn = holder.content.firstElementChild;
    const shown = site === 'chatgpt' && value.length > 160 ? value.slice(0, 160) + '…' : value;
    (turn.querySelector('.whitespace-pre-wrap, .query-content') ?? turn)
      .append(Object.assign(document.createElement('p'), { className: 'user-message', textContent: shown }));
    document.querySelector('.history')?.append(turn);
  }
}
// The AI's reply to what was sent, as its page writes it: a new reply turn whose code block streams in, marked as writing
// until it is done. 'where' puts the block somewhere else instead, for the checks that it is never read there.
const turns = ${JSON.stringify(siteTurns ?? null)};
// settleMs can leave the whole block on the page a while before the AI marks the turn done.
window.fixtureReply = (text, { before = '', after = '', where = 'reply', streamMs = 600, settleMs = streamMs } = {}) => {
  const pre = document.createElement('pre');
  const code = document.createElement('code');
  pre.append(code);
  const body = document.createElement('div');
  body.className = 'assistant-message';
  body.append(...(before ? [Object.assign(document.createElement('p'), { textContent: before })] : []), pre,
    ...(after ? [Object.assign(document.createElement('p'), { textContent: after })] : []));
  const history = document.querySelector('.history');
  if (where === 'nav') {
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Chat history');
    nav.append(pre);
    document.body.prepend(nav);
  } else if (where === 'user') {
    const holder = document.createElement('template');
    holder.innerHTML = turns.user[0] + turns.user[1];
    const turn = holder.content.firstElementChild;
    turn.append(pre);
    history.append(turn);
  } else {
    const holder = document.createElement('template');
    holder.innerHTML = turns.ai[0] + turns.ai[1];
    const turn = holder.content.firstElementChild;
    turn.append(body);
    // While writing: ChatGPT shows its Stop button at size, Claude marks the turn streaming, Gemini marks it busy (since
    // December 2026, its turn's status is no longer "settled").
    const stop = document.querySelector('[data-testid="stop-button"]');
    const writing = { chatgpt: () => stop?.classList.remove('stop-idle'), claude: () => turn.setAttribute('data-is-streaming', 'true'),
      gemini: () => december ? turn.setAttribute('data-turn-status', 'pending') : body.setAttribute('aria-busy', 'true') }[site];
    writing?.();
    repaintComposers();
    history.append(turn);
    code.textContent = text.slice(0, Math.floor(text.length / 2));
    setTimeout(() => { code.textContent = text; }, streamMs);
    setTimeout(() => {
      // Done: ChatGPT's Stop button stays in the page at zero size and the turn gains Copy message.
      stop?.classList.add('stop-idle');
      if (site === 'chatgpt') turn.insertAdjacentHTML('beforeend', '<button type="button" aria-label="Copy message">Copy</button>');
      body.removeAttribute('aria-busy');
      if (site === 'claude') turn.setAttribute('data-is-streaming', 'false');
      if (december && site === 'gemini') turn.setAttribute('data-turn-status', 'settled');
      repaintComposers();
    }, settleMs);
    return;
  }
  code.textContent = text;
};
// A copyable intermediate step, a long tool call, then a completed block before Send returns.
window.fixtureThinking = () => {
  const submit = document.querySelector('#provider-send');
  submit.setAttribute('aria-label', { chatgpt: 'Stop generating', claude: 'Stop Response', gemini: 'Stop generating response' }[site]);
  const holder = document.createElement('template');
  holder.innerHTML = turns.ai[0] + turns.ai[1];
  const turn = holder.content.firstElementChild;
  turn.innerHTML = '<div data-testid="thinking" role="status">Thinking through the steps…</div><button aria-label="Copy message">Copy</button>';
  document.querySelector('.history').append(turn);
  window.fixtureStep = text => { turn.firstChild.textContent = text; };
  window.fixturePending = text => {
    submit.hidden = true;
    submit.style.display = 'none';
    window.fixtureReply(text, { streamMs: 20 });
  };
  window.fixtureIdle = () => {
    submit.hidden = false;
    submit.style.display = '';
    submit.setAttribute('aria-label', 'Send');
  };
};
const geminiSend = december && site === 'gemini' ? document.querySelector('#provider-send') : undefined;
function paintSend(editor) {
  const value = editor.value ?? editor.innerText;
  const empty = !value.trim();
  editor.toggleAttribute('data-empty', empty);
  const frame = editor.parentElement;
  // Gemini's December page removes Send from the page while the box is empty and puts it back once there is text.
  if (geminiSend) {
    if (empty) geminiSend.remove();
    else if (!geminiSend.isConnected) frame.append(geminiSend);
    return;
  }
  const send = frame.querySelector('#provider-send');
  if (send) send.disabled = empty;
  if (december && site === 'chatgpt') {
    // ChatGPT's December page hides Send while the box is empty, and shows Start Voice there once the reply is done.
    const working = !frame.querySelector('[data-testid="stop-button"]').classList.contains('stop-idle');
    send.hidden = empty;
    frame.querySelector('#provider-voice').hidden = !empty || working;
  }
}
function repaintComposers() { document.querySelectorAll('.composer-dock [role="textbox"]').forEach(paintSend); }
repaintComposers();
document.addEventListener('input', event => {
  if (!event.target.matches('[contenteditable], textarea')) return;
  paintSend(event.target);
  const value = event.target.value ?? event.target.innerText;
  window.events.push({ type: event.type, value });
  if (december && site === 'gemini') {
    if (value.trim()) localStorage.setItem(draftKey, value.trim());
    else localStorage.removeItem(draftKey);
  }
});
document.addEventListener('submit', event => { event.preventDefault(); window.events.push({ type: 'submit' }); });
</script></main></body></html>`;
}
