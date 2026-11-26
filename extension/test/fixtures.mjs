export const fixturePaths = {
  chatgpt: { chat: '/chatgpt/', memory: '/chatgpt/?memory=1#settings/Personalization' },
  claude: { chat: '/claude/new', memory: '/claude/settings/your-claude' },
  gemini: { chat: '/gemini/app', memory: '/gemini/saved-info' },
};

const chat = {
  chatgpt: `<form data-type="unified-composer">
<div id="prompt-textarea" class="ProseMirror" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div></form>`,
  claude: `<fieldset><legend>Draft</legend>
<div class="tiptap ProseMirror" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div></fieldset>`,
  gemini: `<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox" aria-label="Message"><p><br></p></div></rich-textarea>`,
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
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Local fixture</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:24px;font:16px system-ui;color:#222;background:white}
fieldset{min-inline-size:0;}
[contenteditable],textarea{display:block;min-height:80px;border:1px solid #666;padding:12px;max-width:420px;overflow-wrap:anywhere;}
@media(prefers-color-scheme:dark){body{background:#111;color:white}}</style></head>
<body><main ${url.searchParams.has('unknownAccount') ? '' : 'data-fixture-recipient="account-a"'} data-provider-memory="${url.searchParams.has('memoryOff') ? 'off' : 'on'}"><h1>Local fixture</h1>${content}
<script>
window.events = [];
document.addEventListener('input', event => {
  if (event.target.matches('[contenteditable], textarea'))
    window.events.push({ type: event.type, value: event.target.value ?? event.target.innerText });
});
document.addEventListener('submit', event => { event.preventDefault(); window.events.push({ type: 'submit' }); });
</script></main></body></html>`;
}
