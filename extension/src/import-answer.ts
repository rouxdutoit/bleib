import { composer, visible } from './providers';
import { composerFrame } from './ui/position';
import { importGroups, importLimit, type ReplySite } from '../../wallet/src/provider-reply';

// The answer the import prompt asks for, read from the AI's own conversation so the person never copies it (journey loop 4
// P1-1). The store notes promise bleib reads only the AI's answer to its import prompt, so that is all it reads (loop 5
// security P1-2): the code blocks of the AI's reply that appeared after Send, once that reply has finished writing, and
// from them only the bleib-import JSON object, never the words around it. Blocks that were on the page before Send, in the
// person's own message, or anywhere outside the AI's replies (sidebars, menus, drafts) are never read.

// Each AI's own reply turn, today's mark first (spike, 29 Nov 2026), then older layouts. The person's turn and the
// page's chrome never match.
const replies: Record<ReplySite, string> = {
  chatgpt: '[data-markdown-text-style^="assistant-message"], [data-message-author-role="assistant"]',
  claude: '[data-testid="assistant-message"], [data-is-streaming], .font-claude-response',
  // Gemini's December 2026 page marks its turns with data-test-id (real-site run, 14 Dec 2026).
  gemini: 'model-response, [data-test-id="model-response"]',
};
const userTurns: Record<ReplySite, string> = {
  // ChatGPT's December 2026 bubble shows the question re-rendered, so it is never matched as the request; a sent
  // question with no recognised request turn is read from the reply that follows (real-site run, 14 Dec 2026).
  chatgpt: '[data-message-author-role="user"], [data-turn="user"]',
  claude: '[data-testid="user-message"]',
  // Gemini's December 2026 question turn also holds its icon names, so it is excluded from reading but never matched.
  gemini: 'user-query',
};
// Copy is available on intermediate steps too. Generation controls take precedence.
const stopping = '[data-testid="stop-button"], [data-testid="stop-response"], button[aria-label^="Stop" i], ' +
  'button[aria-label*="anhalten" i], button[aria-label*="stoppen" i], button[aria-label="Abbrechen" i], .stop-icon';
const streaming = '.result-streaming, [data-is-streaming="true"], [data-streaming="true"], [aria-busy="true"], ' +
  '[data-test-id="model-response"][data-turn-status]:not([data-turn-status="settled"])';
// Since December 2026 ChatGPT and Gemini hide Send while the message box is empty (real-site run, 14 Dec 2026). With no
// Stop in sight, ChatGPT's voice button in its place, or Gemini's own settled mark on the reply, means the turn is done.
const idleComposer = 'button[data-composer-voice-start]';
const progress = '[role="status"], [role="progressbar"], [data-testid*="thinking" i], [data-testid*="reasoning" i], ' +
  '[data-testid*="tool-" i], [data-testid*="subagent" i], [data-message-author-role="tool"], model-thoughts, .thinking-block';
const send = 'button[data-testid="send-button"]:not([aria-label]), button[aria-label="Send" i], button[aria-label="Send message" i], ' +
  'button[aria-label="Send prompt" i], button[aria-label="Senden" i], button[aria-label="Nachricht senden" i], button[aria-label="Prompt senden" i], button[aria-label="Anfrage senden" i]';

// Never substitute an arbitrary form submit, Stop, dictation or model control for Send.
export function importSend(site: ReplySite, editor: HTMLElement) {
  const frame = composerFrame(editor, send, site);
  const scope = frame === editor ? editor.closest('form, fieldset, input-area-v2') ?? editor.parentElement :
    site === 'gemini' && !frame.querySelector(send) ? frame.closest('input-area-v2, .input-area, form') ?? frame : frame;
  const buttons = [...scope?.querySelectorAll<HTMLButtonElement>(send) ?? []].filter(node =>
    visible(node) && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0 && !node.matches(stopping) && !node.querySelector(stopping));
  return buttons.length === 1 ? buttons[0] : undefined;
}

const outside = '[contenteditable], textarea, form, fieldset, rich-textarea, nav, aside, header, footer, [role="navigation"], ' +
  '[data-user-message-bubble], [data-message-author-role="user"], [data-testid="user-message"], user-query, [data-test-id="user-query"]';

// What was on the page before Send: no reply turn or code block there then is ever the answer.
export type AnswerBaseline = { turns: WeakSet<Element>; blocks: WeakSet<Element> };
export const emptyBaseline = (): AnswerBaseline => ({ turns: new WeakSet<Element>(), blocks: new WeakSet<Element>() });
export function answerBaseline(root: ParentNode = document): AnswerBaseline {
  return extendBaseline(emptyBaseline(), root);
}
// Anything already on the page when the prompt leaves is still not the answer.
export function extendBaseline(baseline: AnswerBaseline, root: ParentNode = document) {
  for (const turn of root.querySelectorAll([...Object.values(replies), ...Object.values(userTurns)].join(', '))) baseline.turns.add(turn);
  for (const block of root.querySelectorAll('pre, code')) baseline.blocks.add(block);
  return baseline;
}

// The newest reply turn of this AI, when it appeared after the baseline.
export function newReply(site: ReplySite, baseline: AnswerBaseline, root: ParentNode = document) {
  const turns = [...root.querySelectorAll<HTMLElement>(replies[site])].filter(turn => !turn.parentElement?.closest(replies[site]) && !turn.closest(progress + ', [hidden], [aria-hidden=true]'));
  const latest = turns.at(-1);
  return latest && !baseline.turns.has(latest) && !latest.closest(outside) ? latest : undefined;
}

const topLevel = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)]
  .filter(turn => !turn.parentElement?.closest(selector) && !turn.closest('nav, aside, header, footer, [role="navigation"], [contenteditable], form'));
const normalized = (text: string) => text.replace(/\s+/gu, ' ').trim();
const matchesPrompt = (turn: Element, prompt: string) => {
  const body = turn.querySelector('.whitespace-pre-wrap, .query-text, [data-testid="user-message-text"]') ?? turn;
  return normalized(body.textContent ?? '') === normalized(prompt);
};

// A paused tour keeps the original Send baseline for as long as that document is alive. Another exchange makes a
// newly visible reply ambiguous, even if it happens to contain import JSON.
export function recoverableReply(site: ReplySite, baseline: AnswerBaseline, prompt: string, sent: boolean, root: ParentNode = document) {
  const fresh = (selector: string) => topLevel(root, selector).filter(turn => !baseline.turns.has(turn));
  const requests = fresh(userTurns[site]);
  if (requests.length > 1 || (requests[0] ? !matchesPrompt(requests[0], prompt) : !sent)) return;
  // Tool calls may each produce an assistant turn. Only the latest can contain the final answer.
  const reply = newReply(site, baseline, root);
  return reply && (!requests[0] || requests[0].compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING) ? reply : undefined;
}

// A reloaded document has no baseline. Use this only at the conversation address recorded when the prompt went.
export function findImportExchange(site: ReplySite, prompt: string, root: ParentNode = document) {
  const requests = topLevel(root, userTurns[site]);
  const latest = requests.at(-1);
  if (!latest || !matchesPrompt(latest, prompt)) return;
  const answers = topLevel(root, replies[site]).filter(turn => !turn.closest(outside) &&
    latest.compareDocumentPosition(turn) & Node.DOCUMENT_POSITION_FOLLOWING);
  return { reply: answers.filter(turn => !turn.closest(progress + ', [hidden], [aria-hidden=true]')).at(-1) };
}

export function stillWriting(site: ReplySite, reply: Element, root: Document = document) {
  if (reply.closest(streaming) || reply.querySelector(streaming)) return true;
  if ([...root.querySelectorAll<HTMLElement>(stopping + ', .result-streaming, [data-is-streaming=true], [data-streaming=true]')].some(node => {
    const rect = node.getBoundingClientRect();
    return visible(node) && rect.width && rect.height;
  })) return true;
  // Empty composers normally disable Send. It must be back in place, even when disabled, or the page's own done mark.
  const editor = composer(site, root);
  if (!editor || editor.closest(streaming)) return true;
  if (importSend(site, editor)) return false;
  if (site === 'gemini') return !reply.matches('[data-test-id="model-response"][data-turn-status="settled"]');
  const scope = editor.closest('form') ?? composerFrame(editor, send, site);
  return ![...scope?.querySelectorAll<HTMLElement>(idleComposer) ?? []].some(visible);
}

export function answerBody(reply: HTMLElement) {
  if (reply.closest(progress)) return;
  const body = reply.cloneNode(true) as HTMLElement;
  for (const step of body.querySelectorAll(progress + ', button, [hidden], [aria-hidden="true"]')) step.remove();
  return body.textContent?.trim() || undefined;
}

// The bleib-import JSON in the AI's new reply, or nothing while there is none.
export function importAnswerText(site: ReplySite, reply: Element, baseline: AnswerBaseline) {
  let found: string | undefined;
  let empty: string | undefined;
  for (const block of reply.querySelectorAll<HTMLElement>('pre, code')) {
    if (baseline.blocks.has(block) || block.closest(outside + ', ' + progress + ', [hidden], [aria-hidden="true"]') || block.parentElement?.closest('pre, code')) continue;
    const text = block.textContent ?? '';
    if (text.length > importLimit) continue;
    // A list with something in it wins over an empty one the reply may also quote.
    found = answerJson(text, site, false) ?? found;
    empty = answerJson(text, site) ?? empty;
  }
  return found ?? empty;
}

// The one bleib-import object in a block's text, exactly as written, with anything before or after it dropped.
export function answerJson(text: string, site?: ReplySite, empty = true) {
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    const end = objectEnd(text, start);
    if (end < 0) continue;
    const json = text.slice(start, end + 1);
    if (answerObject(json, site, empty)) return json;
  }
  return undefined;
}

// Where the JSON object opened at `start` closes, skipping braces inside strings; -1 when it never does.
function objectEnd(text: string, start: number) {
  let depth = 0;
  let quoted = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '\\') index++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index;
  }
  return -1;
}

export function answerItemText(item: unknown, version: unknown) {
  if (typeof item === 'string') return item.trim();
  if (version === 2 && item && typeof item === 'object' && 'text' in item && typeof item.text === 'string') return item.text.trim();
  return '';
}

// A complete bleib-import object for this AI. In the AI's own reply after Send, a block with every list empty is an
// answer too: that AI remembers nothing (spike: Claude with memory off), which is a result, not a wait. Elsewhere (the
// clipboard) the prompt's own empty example never counts, so `empty` is false there.
export function answerObject(json: string, site?: ReplySite, empty = true) {
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.format !== 'bleib-import') return false;
    if (value.version !== undefined && value.version !== 1 && value.version !== 2) return false;
    if (value.source !== undefined && site && value.source !== site) return false;
    const lists = importGroups.filter(group => Array.isArray(value[group]));
    if (lists.length !== importGroups.length) return false;
    return empty || lists.some(group => (value[group] as unknown[]).some(item => answerItemText(item, value.version)));
  } catch { return false; }
}

// An AI writes its answer a piece at a time: the block is taken once it has stayed the same for a moment.
export function answerWatcher(settle = 1200, now = () => Date.now()) {
  let candidate: { text: string; since: number } | undefined;
  return (text: string | undefined) => {
    if (!text) { candidate = undefined; return undefined; }
    if (candidate?.text !== text) { candidate = { text, since: now() }; return undefined; }
    return now() - candidate.since >= settle ? text : undefined;
  };
}
