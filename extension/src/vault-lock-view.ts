import { button, element, quietButton, submitButton, setLines } from './ui/elements';
import { alert, field, password } from './ui/forms';
import { mark } from './ui/icons';
import { ownerCall } from './owner-transport';
import { canUsePasskey, passkeyAction } from './passkey';
import { vaultCopy } from './vault-copy';
import { deutsch, english } from './owner-copy';
import { focusQuietly } from './ui/focus';
import { menuButton } from './ui/menu';
import { setupActions } from './ui/setup';
import type { Reply } from './messages';
import type { VaultStatus } from './vault-onboarding';

// What a lock surface (the bleib window, the chat's unlock window, the toolbar popup) gives the shared lock card.
export type LockSurface = {
  language: 'en' | 'de';
  // Writes a failed reply's one sentence into `output` and answers whether the reply succeeded.
  report(reply: Reply, output?: HTMLElement): boolean;
  unlocked(): Promise<void>;
  // Open with Recovery Kit; `back` returns to the resting card.
  recover?(back: () => void): void;
  // Forgot Passphrase?: the other ways in that exist, then Erase and Start Over (founder, loop 5: never a dead end).
  forgot?(ways: { passkey?: () => void; recover?: () => void }): void;
  // The small unlock window over a chat: Forgot Passphrase? joins Other Ways to Unlock instead of taking a line.
  compact?: boolean;
};

export type LockHead = { nodes: Element[]; heading: HTMLElement; line: HTMLElement; resting: string };

let heads = 0;
// Every lock surface leads with the bleib mark at Setup Assistant's size, then the state and one line, as Passwords'
// locked window ("Passwords Is Locked"). The line also says what is happening while a passkey request waits.
export function lockHead(title: string, resting = ''): LockHead {
  const symbol = mark();
  symbol.classList.add('lock-mark');
  symbol.setAttribute('aria-hidden', 'true');
  const heading = element('h1', title);
  heading.id = `lock-title-${++heads}`;
  const line = element('p', resting, 'lock-line');
  line.setAttribute('aria-live', 'polite');
  return { nodes: [symbol, heading, line], heading, line, resting };
}

function phraseUnlock(surface: LockSurface, other?: HTMLElement) {
  const copy = surface.language === 'de' ? deutsch : english;
  const proof = password();
  proof.autofocus = true;
  const output = alert();
  output.id = `unlock-feedback-${heads}`;
  proof.setAttribute('aria-describedby', output.id);
  const form = element('form', '', 'unlock-form');
  const submit = submitButton(copy.unlock);
  // Unlock stays dimmed until the field has text, so an empty submit can't happen (no browser bubble; founder, loop 5).
  const ready = () => { submit.disabled = !proof.value; };
  proof.addEventListener('input', ready);
  ready();
  form.append(field(copy.passphrase, proof), output, setupActions(submit, other));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled || !proof.value) return;
    submit.disabled = true;
    try {
      const result = await ownerCall({ action: 'unlock', passphrase: proof.value });
      if (surface.report(result, output)) { proof.value = ''; await surface.unlocked(); }
      else if (proof.isConnected) rejected(proof);
    } finally { ready(); }
  });
  return form;
}

// A wrong passphrase, as the macOS login answers it: the field shakes (not with reduced motion), its text is selected so
// typing replaces it, and the one-line reason sits under it. The field says it holds the mistake until the person types
// again (P2-19).
export function rejected(field: HTMLInputElement) {
  field.setAttribute('aria-invalid', 'true');
  field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
  field.classList.remove('field-shake');
  void field.offsetWidth;
  field.classList.add('field-shake');
  field.addEventListener('animationend', () => field.classList.remove('field-shake'), { once: true });
  field.focus();
  field.select();
}

// The lock card's controls: Other Ways to Unlock leading and the unlock action trailing on one line, as Setup
// Assistant's footer and Apple's button order. `atOnce` starts the passkey request as the card opens, as AutoFill asks
// for Touch ID at the field: the chat's unlock window was opened by pressing Unlock, so one touch is all that is left.
//
// While the browser's passkey sheet is up the card stays calm, as Passwords does under the system sheet: the default
// button keeps its look, the line reads "Waiting for your passkey…", and Other Ways to Unlock or Escape withdraws the
// request. A dismissed or failed request returns to the resting card with Try Again.
export function vaultUnlockControls(surface: LockSurface, panel: HTMLElement, head: LockHead, vault?: VaultStatus, atOnce = false) {
  const copy = vaultCopy(surface.language);
  const intro = [...panel.children];
  const passkey = vault?.passkey;
  const labelledBy = panel.getAttribute('aria-labelledby');
  let method: 'key' | 'phrase' = canUsePasskey && passkey ? 'key' : 'phrase';
  let ceremony: AbortController | undefined;
  let start: (() => Promise<void>) | undefined;

  const rest = () => {
    setLines(head.line, head.resting);
    panel.classList.remove('lock-waiting');
  };
  function cancel() {
    if (!ceremony) return;
    ceremony.abort();
    ceremony = undefined;
    rest();
  }
  const escape = (event: KeyboardEvent) => {
    if (!panel.isConnected) { panel.ownerDocument.removeEventListener('keydown', escape); return; }
    if (event.key !== 'Escape' || !ceremony || event.defaultPrevented) return;
    event.preventDefault();
    cancel();
  };
  panel.ownerDocument.addEventListener('keydown', escape);

  function passkeyButton() {
    // The action returns at once, so the button never takes the dimmed busy look while the sheet is up.
    const unlock = button(copy.withPasskey, () => { void start?.(); }, true);
    unlock.autofocus = true;
    start = async () => {
      if (!passkey || ceremony) return;
      const stop = ceremony = new AbortController();
      setLines(head.line, copy.waitingPasskey);
      panel.classList.add('lock-waiting');
      const result = await passkeyAction(passkey, { action: 'vault-passkey-unlock' }, stop.signal);
      if (stop.signal.aborted || !unlock.isConnected) return;
      ceremony = undefined;
      rest();
      if (surface.report(result, head.line)) { await surface.unlocked(); return; }
      // Try Again stays the default button, answering Return without a ring (founder item 6).
      unlock.textContent = copy.tryAgain;
      focusQuietly(unlock);
    };
    return unlock;
  }

  function render(focus = false) {
    cancel();
    // Another way to unlock starts clean: a failed passkey's sentence never sits above the passphrase (loop 4 journey P2-14).
    rest();
    const owner = surface.language === 'de' ? deutsch : english;
    const alternatives = [
      ...(method === 'key' && vault?.passphrase ? [{ label: owner.passphrase, run: () => { method = 'phrase' as const; render(true); } }] : []),
      ...(method === 'phrase' && canUsePasskey && passkey ? [{ label: copy.withPasskey, run: () => { method = 'key' as const; render(true); } }] : []),
      ...(vault && surface.recover ? [{ label: copy.withRecovery, run: () => surface.recover!(back) }] : []),
    ];
    const forgotten = (passkeyGone = false) => surface.forgot!({
      passkey: canUsePasskey && passkey && !passkeyGone ? () => { method = 'key'; render(true); } : undefined,
      recover: vault?.kitSaved && surface.recover ? () => surface.recover!(back) : undefined,
    });
    const offerForgot = method === 'phrase' && vault?.passphrase !== false && surface.forgot;
    if (offerForgot && surface.compact) alternatives.push({ label: copy.forgot, run: () => forgotten() });
    // A bleib that opens only with a passkey still has a way on when the passkey is gone: the kit, or Erase and Start Over.
    if (method === 'key' && vault?.passphrase === false && surface.forgot) alternatives.push({ label: copy.lostPasskey, run: () => forgotten(true) });
    const more = alternatives.length ? menuButton(copy.otherWays, alternatives).root : undefined;
    // Choosing another way withdraws a passkey request still waiting, as Cancel on the system sheet would.
    more?.addEventListener('click', cancel, true);
    more?.addEventListener('keydown', event => { if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) cancel(); }, true);
    const methods = element('div', '', 'unlock-methods');
    if (method === 'key') methods.append(setupActions(passkeyButton(), more));
    else if (vault?.passphrase !== false) methods.append(phraseUnlock(surface, more));
    else if (more) methods.append(setupActions(more));
    // Forgot Passphrase? is quiet text under the field, as the macOS login offers its hint (founder, loop 5).
    if (offerForgot && !surface.compact) {
      const forgot = quietButton(copy.forgot, () => forgotten());
      forgot.classList.add('lock-forgot');
      methods.append(forgot);
    }
    panel.replaceChildren(...intro, methods);
    if (labelledBy) panel.setAttribute('aria-labelledby', labelledBy);
    if (focus) panel.querySelector<HTMLElement>('[autofocus]')?.focus({ preventScroll: true });
  }
  function back() {
    render();
    panel.querySelector<HTMLElement>('.menu-trigger')?.focus({ preventScroll: true });
  }
  render();
  if (atOnce && method === 'key') void start?.();
  return { recover: () => { if (vault) surface.recover?.(back); } };
}

// Focus bleib moves on load stays quiet: the default button answers Return without a ring (founder item 6).
export function focusLockDefault(panel: HTMLElement) {
  const target = panel.querySelector<HTMLElement>('[autofocus]');
  if (!target) return;
  if (target.matches('input')) target.focus({ preventScroll: true });
  else focusQuietly(target);
}
