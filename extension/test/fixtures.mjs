export const fixturePaths = {
  chatgpt: { chat: '/chatgpt/', memory: '/chatgpt/?memory=1#settings/Personalization' },
  claude: { chat: '/claude/new', memory: '/claude/settings/your-claude' },
  gemini: { chat: '/gemini/app', memory: '/gemini/saved-info' },
};

const chat = {
  chatgpt: `<form data-type="unified-composer">
<div id="prompt-textarea" class="ProseMirror" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div><button id="provider-send" type="submit" aria-label="Send"><span aria-hidden="true">↑</span></button></form>`,
  claude: `<fieldset aria-label="Draft">
<div class="tiptap ProseMirror" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div><button id="provider-send" type="button" aria-label="Send"><span aria-hidden="true">↑</span></button></fieldset>`,
  gemini: `<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div><button id="provider-send" type="button" aria-label="Send"><span aria-hidden="true">→</span></button></rich-textarea>`,
};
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
const conversation = exchanges.map(([question, answer]) =>
  `<p class="user-message">${question}</p><p class="assistant-message">${answer}</p>`).join('');

export function fixture(url) {
  const site = url.pathname.split('/')[1];
  let content = chat[site] ?? '';
  if (url.searchParams.has('unknown')) content = '<div contenteditable="true" role="textbox" aria-label="Message"></div>';
  else if (url.searchParams.has('textarea')) content = '<textarea id="prompt-textarea" aria-label="Message"></textarea>';
  else if (url.searchParams.has('ambiguous')) content += content;
  else if (url.searchParams.has('memory') || /settings|saved-info/.test(url.pathname)) content = memories[site];
  if (url.searchParams.has('memorySwitch')) {
    const label = { chatgpt: 'Enable memory', claude: 'Memory from chats', gemini: 'Past Gemini chats' }[site];
    const control = `<button type="button" role="switch" aria-label="${label}" aria-checked="${url.searchParams.get('memorySwitch') === 'on'}">${label}</button>`;
    content = site === 'chatgpt' ? content.replace('</dialog>', `${control}</dialog>`) : content + control;
  }
  const isChat = content !== memories[site] && !/settings|saved-info/.test(url.pathname) && !url.searchParams.has('memory');
  const name = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' }[site] ?? 'Local fixture';
  const title = isChat ? '<h1>' + name + '</h1>' : '<h1>' + name + ' settings</h1>';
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
.history p{max-width:85%;margin:0 0 24px}
.history .user-message{margin-left:auto;width:max-content;border-radius:18px;background:var(--bubble);padding:12px 18px}
.composer-dock{position:fixed;bottom:20px;left:50%;translate:-50%;width:min(var(--column),calc(100% - 32px));display:grid;gap:4px}
.claude{--column:736px} .gemini{--column:760px}
.composer-dock :is(form,fieldset,rich-textarea){min-width:0;margin:0;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;padding:12px;border:1px solid var(--line);border-radius:20px;background:var(--panel)}
.composer-dock :is([contenteditable],textarea){display:block;min-height:48px;max-height:35vh;overflow:auto;overflow-wrap:anywhere;padding:4px;outline-offset:2px}
.composer-dock [contenteditable] p{margin:0}
.composer-dock textarea{field-sizing:content}
.composer-dock button{font:20px/1 system-ui;display:grid;place-items:center;inline-size:36px;block-size:36px;border:0;border-radius:50%;background:var(--ink);color:var(--panel);cursor:pointer}
@media(max-height:380px){.composer-dock{bottom:8px}}
</style></head>
<body><main class="${isChat ? 'conversation ' + site : ''}" ${url.searchParams.has('unknownAccount') ? '' : url.searchParams.has('freshRecipient') ? 'data-fixture-recipient="account-b"' : 'data-fixture-recipient="account-a"'} data-provider-memory="${url.searchParams.has('memoryOff') ? 'off' : 'on'}">${title}${isChat
  ? `<section class="history" tabindex="0" aria-label="${name} conversation">${conversation}</section><div class="composer-dock">${content}</div>` : content}
<script>
window.events = [];
const historyPanel = document.querySelector('.history');
if (historyPanel) historyPanel.scrollTop = historyPanel.scrollHeight;
document.addEventListener('click', event => {
  const send = event.target.closest('#provider-send');
  if (!send) return;
  event.preventDefault();
  const editor = send.parentElement.querySelector('[contenteditable], textarea');
  if (editor) {
    if (editor instanceof HTMLTextAreaElement) editor.value = '';
    else editor.replaceChildren();
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  window.events.push({ type: 'user-send' });
});
document.addEventListener('input', event => {
  if (event.target.matches('[contenteditable], textarea'))
    window.events.push({ type: event.type, value: event.target.value ?? event.target.innerText });
});
document.addEventListener('submit', event => { event.preventDefault(); window.events.push({ type: 'submit' }); });
</script></main></body></html>`;
}
