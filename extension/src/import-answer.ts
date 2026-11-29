import { bleibImportBlock, importGroups, importLimit, type ReplySite } from '../../wallet/src/provider-reply';

// The answer the import prompt asks for, read from the AI's own conversation so the person never copies it (journey loop 4
// P1-1). Only a code block holding a complete bleib-import JSON object with something in it counts: the prompt itself
// carries the format with empty lists, a draft is never read, and the text stays untrusted until the person's review.
export function importAnswerText(site: ReplySite, root: ParentNode = document) {
  let found: string | undefined;
  for (const block of root.querySelectorAll<HTMLElement>('pre, code')) {
    if (block.closest('[contenteditable], textarea, form, fieldset, rich-textarea') || block.parentElement?.closest('pre, code')) continue;
    const text = block.textContent ?? '';
    if (text.length > importLimit || !bleibImportBlock(text) || !answerObject(text, site)) continue;
    found = text.trim();
  }
  return found;
}

function answerObject(text: string, site: ReplySite) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return false;
  try {
    const value = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || value.format !== 'bleib-import') return false;
    if (value.source !== undefined && value.source !== site) return false;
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
