import { idleLimit, lockChoices, lockSettings, type LockAfter, type LockSettings } from './lock-settings';
import { words } from './memory-library-copy';
import type { OwnerView } from './owner-controls';
import { ownerMessage } from './owner-transport';
import { requestDialogClose, showAlert } from './ui/dialog';
import { button, element } from './ui/elements';
import { input, switchField } from './ui/forms';
import { formGroup, groupFooter, textPair } from './ui/layout';
import { menuButton } from './ui/menu';

// Settings → How Your bleib Opens → Lock: the "Lock after" pop-up of Passwords' settings and macOS Lock Screen,
// and the device-lock switch. Each change commits at once and rolls back if bleib refuses it.
type T = (en: string, de: string) => string;

function span(after: LockAfter, t: T) {
  const minutes = (idleLimit(after) ?? 0) / 60_000;
  if (minutes >= 60) return minutes === 60 ? t('1 hour', '1 Stunde') : t(`${minutes / 60} hours`, `${minutes / 60} Stunden`);
  return minutes === 1 ? t('1 minute', '1 Minute') : t(`${minutes} minutes`, `${minutes} Minuten`);
}

// Menu items are title-style in English (After 10 Minutes), as Mac menus are.
export function lockChoiceLabel(after: LockAfter, t: T) {
  if (after === 'quit') return t('When the Browser Quits', 'Beim Beenden des Browsers');
  if (after === 'never') return t('Never', 'Nie');
  const amount = span(after, t);
  return t(`After ${amount.replace(/\b[a-z]/gu, letter => letter.toUpperCase())}`, `Nach ${amount}`);
}

// The Setup Check names what actually locks bleib today.
export function lockSummary(lock: LockSettings & { deviceSignal: boolean }, t: T) {
  if (lock.after === 'never') return t('Always unlocked', 'Immer entsperrt');
  const device = lock.withDevice && lock.deviceSignal;
  if (lock.after === 'quit') {
    return device ? t('Locks when the browser quits and with the device', 'Sperrt beim Beenden des Browsers und mit dem Gerät')
      : t('Locks when the browser quits', 'Sperrt beim Beenden des Browsers');
  }
  const amount = span(lock.after, t);
  return device ? t(`Locks after ${amount} and with the device`, `Sperrt nach ${amount} und mit dem Gerät`)
    : t(`Locks after ${amount}`, `Sperrt nach ${amount}`);
}

export function lockWarning(lock: LockSettings & { deviceSignal: boolean }, t: T) {
  if (lock.after === 'never') return t('Anyone who uses this browser can open your bleib.', 'Wer diesen Browser nutzt, kann dein bleib öffnen.');
  if (!lock.deviceSignal) return t('This browser doesn’t say when your computer locks.', 'Dieser Browser meldet nicht, wann dein Computer gesperrt wird.');
  return t('Doesn’t lock when your computer locks.', 'Sperrt nicht, wenn dein Computer gesperrt wird.');
}

// Never is allowed, not recommended: NSAlert with Keep Locked as the default and the destructive choice trailing.
// Its message teaches the core idea in the founder's words: leaving memories readable is what an AI company does.
export function confirmNever(view: OwnerView) {
  const t: T = (en, de) => words(view.language, en, de);
  return new Promise<boolean>(resolve => {
    let keep = false;
    const shell = showAlert(view.stage, t('Keep bleib unlocked?', 'bleib entsperrt lassen?'), dialog => {
      const unlocked = button(t('Keep Unlocked', 'Entsperrt lassen'), () => { keep = true; dialog.close(); });
      unlocked.classList.add('destructive');
      return { message: t('Anyone who uses this browser could read your memories, the same way an AI company can read the memories it keeps for you. Locked, they’re yours alone.',
        'Jeder, der diesen Browser nutzt, könnte deine Erinnerungen lesen – so wie ein KI-Unternehmen die Erinnerungen lesen kann, die es für dich speichert. Gesperrt gehören sie nur dir.'),
      cancel: button(t('Keep Locked', 'Gesperrt lassen'), () => requestDialogClose(dialog), true), actions: [unlocked] };
    });
    shell.classList.add('lock-never');
    // NSAlert stacks these long labels with the default on top; side by side the default would trail. Keep Locked
    // keeps focus either way.
    const footer = shell.querySelector('.sheet-actions');
    const keepLocked = footer?.querySelector('.primary');
    if (footer && keepLocked instanceof HTMLElement) {
      // Moving the focused default blurs it, so it takes focus again.
      footer.append(keepLocked);
      footer.classList.add('alert-stacked');
      keepLocked.focus();
    }
    shell.addEventListener('close', () => resolve(keep), { once: true });
  });
}

async function save(view: OwnerView, settings: LockSettings) {
  const reply = await ownerMessage({ action: 'lock-settings-change', settings });
  return view.report(reply) ? lockSettings(reply.value) : undefined;
}

export async function lockGroup(view: OwnerView): Promise<HTMLElement> {
  const t: T = (en, de) => words(view.language, en, de);
  const reply = await ownerMessage({ action: 'lock-settings' });
  let current = lockSettings(reply.value);
  let group = render();

  function redraw(focus: 'popup' | 'switch') {
    const next = render();
    group.replaceWith(next);
    group = next;
    group.querySelector<HTMLElement>(focus === 'popup' ? '.menu-trigger' : 'input[role=switch]')?.focus();
  }

  async function choose(after: LockAfter) {
    if (after === current.after || after === 'never' && !await confirmNever(view)) return redraw('popup');
    current = await save(view, { ...current, after }) ?? current;
    redraw('popup');
  }

  function render() {
    const label = t('Lock Automatically', 'Automatisch sperren');
    const value = lockChoiceLabel(current.after, t);
    const entries = lockChoices.flatMap(after => [...(after === 'quit' ? ['separator' as const] : []),
      { label: lockChoiceLabel(after, t), checked: after === current.after, run: () => choose(after) }]);
    const popup = menuButton(value, entries, `${label}, ${value}`, 'popup');
    const device = t('Lock When Your Computer Locks', 'Sperren, wenn dein Computer gesperrt wird');
    const toggle = input('', 'checkbox');
    toggle.checked = current.withDevice;
    toggle.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      toggle.disabled = true;
      current = await save(view, { ...current, withDevice: toggle.checked }) ?? current;
      redraw('switch');
    });
    const next = formGroup(t('Lock', 'Sperren'), [[textPair(label), popup.root], [textPair(device), switchField(device, toggle, false)]]);
    next.dataset.lockSettings = current.after;
    // While Never is on, Settings says so plainly, as Bitwarden's vault timeout warning does.
    if (current.after === 'never') {
      const note = groupFooter(t('Always unlocked. Anyone using this browser can read your bleib.',
        'Immer entsperrt. Jeder, der diesen Browser nutzt, kann dein bleib lesen.'));
      // A prose link back to the pop-up, as a System Settings footer's link: it opens the choice in place.
      const back = element('a', label, 'footer-link');
      back.href = '#';
      back.addEventListener('click', event => { event.preventDefault(); popup.open(); });
      note.append(' ', back);
      next.append(note);
    }
    return next;
  }
  return group;
}
