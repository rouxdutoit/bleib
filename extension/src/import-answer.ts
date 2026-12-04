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
  gemini: 'model-response',
};
const userTurns: Record<ReplySite, string> = {
  chatgpt: '[data-message-author-role="user"], [data-turn="user"]',
  claude: '[data-testid="user-message"]',
  gemini: 'user-query',
};
// What each AI shows while it is still writing a reply. ChatGPT keeps its Stop button in the page at zero size once the
// reply is done, so only a Stop button with a size counts.
const writing: Record<ReplySite, string> = {
  chatgpt: '[data-testid="stop-button"], .result-streaming',
  claude: '[data-is-streaming="true"], button[aria-label="Stop response"]',
  gemini: 'model-response [aria-busy="true"], button[aria-label="Stop response"]',
};
// What each AI adds to a reply once it is finished: ChatGPT's Copy message button under the turn.
const finished: Partial<Record<ReplySite, string>> = {
  chatgpt: 'button[aria-label="Copy message"], button[data-testid="copy-turn-action-button"]',
};
const outside = '[contenteditable], textarea, form, fieldset, rich-textarea, nav, aside, header, footer, [role="navigation"], ' +
  '[data-message-author-role="user"], [data-testid="user-message"], user-query';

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
  const turns = [...root.querySelectorAll<HTMLElement>(replies[site])].filter(turn => !turn.parentElement?.closest(replies[site]));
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
  if (fresh(replies[site]).length !== 1) return;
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
  return { reply: answers.length === 1 ? answers[0] : undefined };
}

const sized = (node: Element) => node.matches('.result-streaming, [data-is-streaming="true"], [aria-busy="true"]') ||
  node.getClientRects().length > 0 && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
export function stillWriting(site: ReplySite, reply: Element, root: ParentNode = document) {
  const done = finished[site];
  const turn = reply.closest('article, [data-testid^="conversation-turn"]') ?? reply;
  if (done && turn.querySelector(done)) return false;
  return reply.matches(writing[site]) || [...reply.querySelectorAll(writing[site]), ...root.querySelectorAll(writing[site])].some(sized);
}

// The bleib-import JSON in the AI's new reply, or nothing while there is none.
export function importAnswerText(site: ReplySite, reply: Element, baseline: AnswerBaseline) {
  let found: string | undefined;
  let empty: string | undefined;
  for (const block of reply.querySelectorAll<HTMLElement>('pre, code')) {
    if (baseline.blocks.has(block) || block.closest(outside) || block.parentElement?.closest('pre, code')) continue;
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

// A complete bleib-import object for this AI. In the AI's own reply after Send, a block with every list empty is an
// answer too: that AI remembers nothing (spike: Claude with memory off), which is a result, not a wait. Elsewhere (the
// clipboard) the prompt's own empty example never counts, so `empty` is false there.
export function answerObject(json: string, site?: ReplySite, empty = true) {
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.format !== 'bleib-import') return false;
    if (value.source !== undefined && site && value.source !== site) return false;
    const lists = importGroups.filter(group => Array.isArray(value[group]));
    if (lists.length !== importGroups.length) return false;
    const hasStrings = lists.some(group => (value[group] as unknown[]).some(item => typeof item === 'string' && item.trim()));
    // The existing tour counts string items. Route a v2 answer without strings to Paste Answer so it cannot be called empty.
    if (value.version === 2 && !hasStrings && lists.some(group => (value[group] as unknown[]).length)) return false;
    return empty || hasStrings;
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
