import { DraftProvenance, inputPayload, type Span } from './draft-provenance';
import { inspectDraft, inspectionLimit, type SecretKind } from './draft-secrets';
import type { Reply } from './messages';
import { draft, replaceDraftRange } from './insert';
import { askButton, chatAsk, shortAskLabel } from './ui/chat-ask';
import { chatPanel, notification } from './ui/layout';
import { cardPills, pillRemove } from './ui/bleib-card';
import { symbolPill } from './ui/forms';
import { materialSymbol } from './ui/icons';
import { menuButton } from './ui/menu';
import { composerFrame } from './ui/position';
import type { Site } from './providers';

const words: Record<SecretKind, [string, string, string, string]> = {
  token: ['Possible API key', 'Möglicher API-Schlüssel', 'API key', 'API-Schlüssel'],
  password: ['Possible password', 'Mögliches Passwort', 'Password', 'Passwort'],
  key: ['Possible private key', 'Möglicher privater Schlüssel', 'Private key', 'Privater Schlüssel'],
  iban: ['Possible IBAN', 'Mögliche IBAN', 'IBAN', 'IBAN'],
  card: ['Possible card number', 'Mögliche Kartennummer', 'Card number', 'Kartennummer'],
  address: ['Possible address', 'Mögliche Adresse', 'Address', 'Adresse'],
  phone: ['Possible phone number', 'Mögliche Telefonnummer', 'Phone number', 'Telefonnummer'],
  email: ['Possible email address', 'Mögliche E-Mail-Adresse', 'Email address', 'E-Mail-Adresse'],
  tax: ['Possible tax ID', 'Mögliche Steuer-ID', 'Tax ID', 'Steuer-ID'],
  insurance: ['Possible social insurance number', 'Mögliche Sozialversicherungsnummer', 'Social insurance number', 'Sozialversicherungsnummer'],
};

export const sendSelector = 'button[data-testid="send-button"], button[data-testid="composer-submit-button"], button[aria-label="Send"], button[aria-label="Send message"], button[aria-label="Nachricht senden"], form button[type="submit"], #provider-send';
// A click on a send button usually lands on its icon, an SVG element inside it (real-site finding, ChatGPT 0.9.11).
export const isSendControl = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(sendSelector));

export function composerSendControl(target: EventTarget | null, editor: HTMLElement, site: Site, point?: { x: number; y: number }) {
  const button = target instanceof Element ? target.closest(sendSelector) : null;
  if (!(button instanceof HTMLButtonElement) || button.matches(':disabled, [aria-disabled="true"]') ||
      button.closest('[inert], [hidden], [aria-hidden="true"]') ||
      !button.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const region = editor.closest('form, fieldset, rich-textarea, [role="region"], [role="group"]') ?? composerFrame(editor, sendSelector, site);
  if (!region.contains(button)) return false;
  const box = button.getBoundingClientRect();
  const draftBox = editor.getBoundingClientRect();
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // A control carried outside the composer by page layout does not count as its Send.
  const dx = Math.max(draftBox.left - center.x, center.x - draftBox.right, 0);
  const dy = Math.max(draftBox.top - center.y, center.y - draftBox.bottom, 0);
  if (dx > 160 || dy > 160) return false;
  const { x, y } = point ?? center;
  return button.contains(document.elementFromPoint(x, y));
}

function draftSelection(editor: HTMLElement): Span | undefined {
  if (editor instanceof HTMLTextAreaElement) return { start: editor.selectionStart, end: editor.selectionEnd };
  const selection = document.getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return;
  const selected = selection.getRangeAt(0);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEnd(selected.startContainer, selected.startOffset);
  const start = range.toString().length;
  return { start, end: start + selected.toString().length };
}

export function draftCheck(signal: AbortSignal, language: 'en' | 'de',
  present: (node: HTMLElement, resolved?: boolean) => void, clear: (node: HTMLElement) => void,
  request: (action: string, values?: Record<string, unknown>) => Promise<Reply>) {
  const provenance = new DraftProvenance();
  const exceptions = new Set<string>();
  const dismissed = new Set<number>();
  let dismissedDraft: string | undefined;
  let partialDismissed = false;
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
    if (showing?.isConnected) clear(showing);
    showing = dismissKind = undefined;
  }

  // Only an exact, already-proven typed draft may keep its owned spans across a carried route; transient UI always ends.
  function reset(keepOwned = false) {
    revision++;
    dismissed.clear();
    dismissedDraft = undefined;
    partialDismissed = false;
    before = undefined;
    pasted = null;
    clearTimeout(eraseClipboard);
    clearTimeout(expireUndo);
    if (keepOwned !== true) provenance.clear();
    discardNotice();
  }

  function capturePaste(event: ClipboardEvent) {
    pasted = event.isTrusted ? event.clipboardData?.getData('text/plain').slice(0, inspectionLimit + 1) ?? null : null;
    clearTimeout(eraseClipboard);
    eraseClipboard = setTimeout(() => { pasted = null; }, 0);
  }

  function input(editor: HTMLElement, event: InputEvent, keyed = false) {
    revision++;
    dismissed.clear();
    dismissedDraft = undefined;
    if (showing?.isConnected) discardNotice();
    if (!(event.isTrusted || keyed) || !before || event.isComposing && event.inputType !== 'insertCompositionText' || event.inputType !== before.type) {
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
    if (dismissedDraft !== value) dismissed.clear();
    await preferences;
    if (signal.aborted || revision !== observed || !current() || draft(editor) !== value) return true;
    for (const item of findings) {
      if (dismissed.has(item.start) || !provenance.owns(value, item)) continue;
      const secret = value.slice(item.start, item.end);
      const digest = exceptions.size ? await hash(secret) : undefined;
      if (signal.aborted || revision !== observed || !current() || draft(editor) !== value) return true;
      if (digest && exceptions.has(digest)) continue;
      const [en, de, englishLabel, germanLabel] = words[item.kind];
      const placeholder = t(`[${englishLabel} removed]`, `[${germanLabel} entfernt]`);
      const title = t(en, de);
      const valid = () => !signal.aborted && current() && revision === observed && draft(editor) === value;
      dismissKind = () => {
        if (!valid()) return false;
        dismissedDraft = value;
        dismissed.add(item.start);
        discardNotice();
        return true;
      };
      const leave = () => { if (dismissKind?.()) editor.focus({ preventScroll: true }); };
      const ignore = async () => {
        const key = digest ?? await hash(secret);
        if (!valid()) return;
        if (exceptions.size >= 64) exceptions.delete(exceptions.values().next().value!);
        exceptions.add(key);
        await request('draft-guard-exception', { digest: key }).catch(() => {});
        if (valid()) {
          discardNotice();
          editor.focus({ preventScroll: true });
        }
      };
      const replace = askButton(t('Replace', 'Ersetzen'), () => {
        if (!valid()) {
          showing = notification(t('Your draft changed. Check it again.', 'Dein Entwurf hat sich geändert. Prüfe ihn noch einmal.'));
          present(showing);
          return;
        }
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
        const memory = symbolPill(placeholder, 'lock');
        const undo = pillRemove(memory, t('Undo', 'Rückgängig'), () => {
          if (!undoText || !current() || signal.aborted || draft(editor) !== replaced) return;
          mutating = true;
          if (replaceDraftRange(editor, replaced, item.start, item.start + placeholder.length, undoText)) {
            provenance.replaceRange(replaced, draft(editor), item.start, item.start + placeholder.length, undoText, true);
          }
          mutating = false;
          undoText = undefined;
          dismissKind = undefined;
          discardNotice();
        });
        clearTimeout(expireUndo);
        expireUndo = setTimeout(() => { undoText = undefined; undo.remove(); }, 10_000);
        dismissKind = () => { undoText = undefined; discardNotice(); return true; };
        showing = notification(t('Replaced in this draft.', 'In diesem Entwurf ersetzt.'), cardPills(memory));
        showing.classList.add('draft-warning');
        present(showing, true);
      }, true);
      replace.setAttribute('aria-label', t('Replace with Placeholder', 'Durch Platzhalter ersetzen'));
      // The row keeps Replace and ×; the rarer answers wait in the … menu, led by a warning symbol.
      const ask = chatAsk(title, t('Not Now', 'Nicht jetzt'), leave, true, materialSymbol('warning'));
      shortAskLabel(ask.heading, t(englishLabel, germanLabel) + '?');
      const more = menuButton('', [
        { label: t('Not a Secret', 'Nicht geheim'), run: ignore },
        { label: t('Keep as Written', 'So lassen'), run: leave },
      ], t('More options', 'Weitere Optionen'), 'more');
      ask.addAction(more.root);
      ask.addAction(replace);
      showing = ask.row;
      showing.classList.add('draft-warning');
      present(showing);
      return true;
    }
    if (value.length > inspectionLimit && !partialDismissed) {
      dismissKind = () => { partialDismissed = true; discardNotice(); return true; };
      const ask = chatAsk(t('Only the start of this long draft was checked.', 'Nur der Anfang dieses langen Entwurfs wurde geprüft.'),
        t('Dismiss', 'Schließen'), () => { dismissKind?.(); editor.focus({ preventScroll: true }); }, true, materialSymbol('warning'));
      showing = ask.row;
      showing.classList.add('draft-warning');
      present(showing);
      return true;
    }
    if (value.length <= inspectionLimit) partialDismissed = false;
    return findings.length > 0;
  }

  signal.addEventListener('abort', () => reset(), { once: true });
  return { reset, check, capturePaste, input, mutating: () => mutating,
    cancelBeforeInput: () => { before = undefined; },
    visible: () => showing?.isConnected === true,
    dismiss: () => showing?.isConnected && dismissKind?.() === true,
    beforeInput(editor: HTMLElement, event: InputEvent, text: string) {
      const type = event.inputType;
      // Compare the actual edit with the browser payload captured before the page edits the DOM. Text counts as pasted
      // only on a real paste; a composed or dictated key is the person's typing and is checked the same way.
      const payload = type === 'insertFromPaste' ? pasted ?? event.dataTransfer?.getData('text/plain') ?? event.data : inputPayload(event);
      before = { text: text.slice(0, inspectionLimit + 1), type, payload: payload?.slice(0, inspectionLimit + 1) ?? null, selection: text.length <= 2 * inspectionLimit ? draftSelection(editor) : undefined };
    },
    shiftPrefix: (before: string, prefix: string) => provenance.shiftPrefix(before, prefix),
    changePrefix: (before: string, oldPrefix: string, newPrefix: string, after: string) =>
      provenance.replaceRange(before, after, 0, oldPrefix.length, newPrefix, false) };
}
