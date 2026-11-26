import { DraftProvenance, type Span } from './draft-provenance';
import { inspectDraft, inspectionLimit, type SecretKind } from './draft-secrets';
import type { Reply } from './messages';
import { draft, replaceDraftRange } from './insert';
import { actions, button, element } from './ui/elements';
import { chatPanel, completionNotice } from './ui/layout';

const words: Record<SecretKind, [string, string, string, string]> = {
  token: ['an API key or token', 'einem API-Schlüssel oder Token', 'API key', 'API-Schlüssel'],
  password: ['a password', 'einem Passwort', 'Password', 'Passwort'],
  key: ['a private key', 'einem privaten Schlüssel', 'Private key', 'Privater Schlüssel'],
  iban: ['an IBAN', 'einer IBAN', 'IBAN', 'IBAN'],
  card: ['a card number', 'einer Kartennummer', 'Card number', 'Kartennummer'],
  address: ['a street address', 'einer Adresse', 'Address', 'Adresse'],
  phone: ['a phone number', 'einer Telefonnummer', 'Phone number', 'Telefonnummer'],
  email: ['an email address', 'einer E-Mail-Adresse', 'Email address', 'E-Mail-Adresse'],
  tax: ['a German tax ID', 'einer Steuer-ID', 'Tax ID', 'Steuer-ID'],
  insurance: ['a German social insurance number', 'einer Sozialversicherungsnummer', 'Social insurance number', 'Sozialversicherungsnummer'],
};

const sendSelector = 'button[data-testid="send-button"], button[data-testid="composer-submit-button"], button[aria-label="Send message"], button[aria-label="Nachricht senden"], form button[type="submit"], #provider-send';
export const isSendControl = (target: EventTarget | null) => target instanceof HTMLElement && Boolean(target.closest(sendSelector));

function draftSelection(editor: HTMLElement): Span | undefined {
  if (editor instanceof HTMLTextAreaElement) return { start: editor.selectionStart, end: editor.selectionEnd };
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return;
  const selected = selection.getRangeAt(0);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEnd(selected.startContainer, selected.startOffset);
  const start = range.toString().length;
  return { start, end: start + selected.toString().length };
}

export function draftCheck(signal: AbortSignal, language: 'en' | 'de', name: () => string,
  present: (node: HTMLElement) => void, clear: () => void, scope: () => string,
  request: (action: string, values?: Record<string, unknown>) => Promise<Reply>) {
  const provenance = new DraftProvenance();
  const exceptions = new Set<string>();
  const dismissed = new Map<string, Set<SecretKind>>();
  let salt: string = crypto.randomUUID();
  const preferences = request('draft-guard-preferences').then(({ value }) => {
    const prefs = value as { salt: string; digests: string[] } | undefined;
    if (!prefs || signal.aborted) return;
    salt = prefs.salt;
    for (const digest of prefs.digests) exceptions.add(digest);
  }).catch(() => {});
  let before: { text: string; selection?: Span; type: string; payload: string | null } | undefined;
  let pasted: string | null = null;
  let eraseClipboard: ReturnType<typeof setTimeout>;
  let expireUndo: ReturnType<typeof setTimeout>;
  let revision = 0;
  let mutating = false;
  let showing: HTMLElement | undefined;
  let dismissKind: (() => boolean) | undefined;
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const hash = async (value: string) => {
    const bytes = new TextEncoder().encode(salt + value);
    try { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join(''); }
    finally { bytes.fill(0); }
  };

  function discardNotice() {
    if (showing?.isConnected) clear();
    showing = dismissKind = undefined;
  }

  function reset() {
    revision++;
    before = undefined;
    pasted = null;
    clearTimeout(eraseClipboard);
    clearTimeout(expireUndo);
    provenance.clear();
    discardNotice();
  }

  function capturePaste(event: ClipboardEvent) {
    pasted = event.isTrusted ? event.clipboardData?.getData('text/plain').slice(0, inspectionLimit + 1) ?? null : null;
    clearTimeout(eraseClipboard);
    eraseClipboard = setTimeout(() => { pasted = null; }, 0);
  }

  function input(editor: HTMLElement, event: InputEvent) {
    revision++;
    if (showing?.isConnected) discardNotice();
    if (!event.isTrusted || !before || event.isComposing || event.inputType !== before.type) {
      provenance.clear();
      before = undefined;
      return;
    }
    provenance.observe(before.text, draft(editor), before.payload, event.inputType.startsWith('delete'), before.selection);
    before = undefined;
    pasted = null;
  }

  async function check(editor: HTMLElement, current: () => boolean) {
    const value = draft(editor);
    const observed = ++revision;
    const findings = inspectDraft(value);
    if (!findings.length) return false;
    await preferences;
    const chat = scope();
    for (const item of findings) {
      if (dismissed.get(chat)?.has(item.kind) || !provenance.owns(value, item)) continue;
      const secret = value.slice(item.start, item.end);
      const digest = exceptions.size ? await hash(secret) : undefined;
      if (signal.aborted || revision !== observed || !current() || draft(editor) !== value) return true;
      if (digest && exceptions.has(digest)) continue;
      const [en, de, englishLabel, germanLabel] = words[item.kind];
      const placeholder = t(`[${englishLabel} removed]`, `[${germanLabel} entfernt]`);
      const provider = name();
      const title = t(`This looks like ${en}.`, `Das sieht nach ${de} aus.`);
      const valid = () => !signal.aborted && current() && revision === observed && draft(editor) === value;
      dismissKind = () => {
        if (!valid()) return false;
        const ignored = dismissed.get(chat) ?? new Set();
        ignored.add(item.kind);
        if (!dismissed.has(chat) && dismissed.size >= 32) dismissed.delete(dismissed.keys().next().value!);
        dismissed.set(chat, ignored);
        discardNotice();
        return true;
      };
      const skip = button(t('Send anyway', 'Trotzdem senden'), () => { dismissKind?.(); });
      const ignore = button(t('Not a secret', 'Nicht geheim'), async () => {
        const key = digest ?? await hash(secret);
        if (!valid()) return;
        if (exceptions.size >= 64) exceptions.delete(exceptions.values().next().value!);
        exceptions.add(key);
        await request('draft-guard-exception', { digest: key }).catch(() => {});
        if (valid()) discardNotice();
      });
      const replace = button(t('Replace with placeholder', 'Durch Platzhalter ersetzen'), () => {
        if (!valid()) return;
        mutating = true;
        const changed = replaceDraftRange(editor, value, item.start, item.end, placeholder);
        mutating = false;
        if (!changed) {
          present(chatPanel(t('The draft changed.', 'Der Entwurf hat sich geändert.')));
          return;
        }
        dismissKind = undefined;
        const replaced = draft(editor);
        provenance.replaceRange(value, replaced, item.start, item.end, placeholder, false);
        let undoText: string | undefined = secret;
        const undo = button(t('Undo', 'Rückgängig'), () => {
          if (!undoText || !current() || signal.aborted || draft(editor) !== replaced) return;
          mutating = true;
          if (replaceDraftRange(editor, replaced, item.start, item.start + placeholder.length, undoText)) {
            provenance.replaceRange(replaced, draft(editor), item.start, item.start + placeholder.length, undoText, true);
          }
          mutating = false;
          undoText = undefined;
          discardNotice();
        });
        clearTimeout(expireUndo);
        expireUndo = setTimeout(() => { undoText = undefined; undo.remove(); }, 10_000);
        showing = chatPanel(t('Replaced in your draft', 'Im Entwurf ersetzt'),
          completionNotice(t('Placeholder added', 'Platzhalter eingefügt'), ''), actions(undo));
        present(showing);
      }, true);
      showing = chatPanel(title, element('p', t(`Share it with ${provider}?`, `Mit ${provider} teilen?`)),
        actions(replace, skip, ignore));
      present(showing);
      return true;
    }
    return true;
  }

  signal.addEventListener('abort', reset, { once: true });
  return { reset, check, capturePaste, input, mutating: () => mutating,
    visible: () => showing?.isConnected === true,
    dismiss: () => showing?.isConnected && dismissKind?.() === true,
    beforeInput(editor: HTMLElement, event: InputEvent) {
      const text = draft(editor);
      if (text.length > inspectionLimit) { before = undefined; return; }
      const type = event.inputType;
      // Compare the actual edit with the browser payload captured before the page edits the DOM.
      const payload = type === 'insertFromPaste' ? pasted ?? event.dataTransfer?.getData('text/plain') ?? event.data :
        ['insertLineBreak', 'insertParagraph'].includes(type) ? '\n' : event.data;
      before = { text, type, payload, selection: draftSelection(editor) };
    },
    shiftPrefix: (before: string, prefix: string) => provenance.shiftPrefix(before, prefix) };
}
