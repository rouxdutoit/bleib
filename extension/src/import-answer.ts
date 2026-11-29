import { importGroups, importLimit, type ReplySite } from '../../wallet/src/provider-reply';

// The answer the import prompt asks for, read from the AI's own conversation so the person never copies it (journey loop 4
// P1-1). The store notes promise bleib reads only the AI's answer to its import prompt, so that is all it reads (loop 5
// security P1-2): the code blocks of the AI's reply that appeared after Send, once that reply has finished writing, and
// from them only the bleib-import JSON object, never the words around it. Blocks that were on the page before Send, in the
// person's own message, or anywhere outside the AI's replies (sidebars, menus, drafts) are never read.

// Each AI's own reply turn. The person's turn and the page's chrome never match.
const replies: Record<ReplySite, string> = {
  chatgpt: '[data-message-author-role="assistant"]',
  claude: '[data-is-streaming], .font-claude-response',
  gemini: 'model-response',
};
// What each AI shows while it is still writing a reply.
const writing: Record<ReplySite, string> = {
  chatgpt: '[data-testid="stop-button"], .result-streaming',
  claude: '[data-is-streaming="true"], button[aria-label="Stop response"]',
  gemini: 'model-response [aria-busy="true"], button[aria-label="Stop response"]',
};
const outside = '[contenteditable], textarea, form, fieldset, rich-textarea, nav, aside, header, footer, [role="navigation"], ' +
  '[data-message-author-role="user"], [data-testid="user-message"], user-query';

// What was on the page before Send: no reply turn or code block there then is ever the answer.
export type AnswerBaseline = { turns: WeakSet<Element>; blocks: WeakSet<Element> };
export function answerBaseline(root: ParentNode = document): AnswerBaseline {
  return extendBaseline({ turns: new WeakSet<Element>(), blocks: new WeakSet<Element>() }, root);
}
// Anything already on the page when the prompt leaves is still not the answer.
export function extendBaseline(baseline: AnswerBaseline, root: ParentNode = document) {
  for (const turn of root.querySelectorAll(Object.values(replies).join(', '))) baseline.turns.add(turn);
  for (const block of root.querySelectorAll('pre, code')) baseline.blocks.add(block);
  return baseline;
}

// The newest reply turn of this AI, when it appeared after the baseline.
export function newReply(site: ReplySite, baseline: AnswerBaseline, root: ParentNode = document) {
  const turns = [...root.querySelectorAll<HTMLElement>(replies[site])].filter(turn => !turn.parentElement?.closest(replies[site]));
  const latest = turns.at(-1);
  return latest && !baseline.turns.has(latest) && !latest.closest(outside) ? latest : undefined;
}

export const stillWriting = (site: ReplySite, reply: Element, root: ParentNode = document) =>
  reply.matches(writing[site]) || Boolean(reply.querySelector(writing[site]) || root.querySelector(writing[site]));

// The bleib-import JSON in the AI's new reply, or nothing while there is none.
export function importAnswerText(site: ReplySite, reply: Element, baseline: AnswerBaseline) {
  let found: string | undefined;
  for (const block of reply.querySelectorAll<HTMLElement>('pre, code')) {
    if (baseline.blocks.has(block) || block.closest(outside) || block.parentElement?.closest('pre, code')) continue;
    const text = block.textContent ?? '';
    if (text.length > importLimit) continue;
    found = answerJson(text, site) ?? found;
  }
  return found;
}

// The one bleib-import object in a block's text, exactly as written, with anything before or after it dropped.
export function answerJson(text: string, site?: ReplySite) {
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    const end = objectEnd(text, start);
    if (end < 0) continue;
    const json = text.slice(start, end + 1);
    if (answerObject(json, site)) return json;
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

// A complete bleib-import object for this AI with something in it: the prompt's own empty example never counts.
export function answerObject(json: string, site?: ReplySite) {
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.format !== 'bleib-import') return false;
    if (value.source !== undefined && site && value.source !== site) return false;
    return importGroups.some(group => Array.isArray(value[group]) && (value[group] as unknown[]).some(item => typeof item === 'string' && item.trim()));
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
