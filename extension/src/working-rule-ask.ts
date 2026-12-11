import { complete, completeButton } from './ui/button-state';
import { bleibCard, cardPills, noticeClose, pillRemove } from './ui/bleib-card';
import { chatAsk, askButton } from './ui/chat-ask';
import { actions, button, setLines } from './ui/elements';
import { editablePill, symbolPill } from './ui/forms';
import { status } from './ui/layout';
import type { Reply } from './messages';

// `from` names the app whose prompts produced the offer; `explicit` means the person asked for a rule outright.
export type RuleOffer = { ticket: string; text: string; explicit?: boolean; from?: string };
export const ruleUpdatesKey = 'working-rule-files-updated';
export const ruleOfferKey = 'working-rule-offer-changed';

// `unlock` opens bleib's unlock window and runs `retry` once it is open, so a locked save is one click away.
export function workingRuleAsk(language: 'en' | 'de', offer: RuleOffer, decide: (request: Record<string, unknown>) => Promise<Reply>,
  replace: (card?: HTMLElement) => void, unlock: (retry: () => Promise<void>) => Promise<void>, inChat = false) {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const edit = editablePill(offer.text, t('Suggested rule', 'Vorgeschlagene Regel'), 180);
  const hint = status('');
  const finish = async (mode: 'save' | 'dismiss' | 'undo') => decide({ ticket: offer.ticket, mode,
    ...(mode === 'save' && { text: edit.value }) });
  const dismiss = async () => { if ((await finish('dismiss')).state === 'dismissed') replace(); };
  const notNow = t('Not Now', 'Nicht jetzt');
  const skip = inChat ? noticeClose(notNow, dismiss) : button(notNow, dismiss);
  if (!inChat) skip.classList.add('plain');
  let saving = false;
  const approve = async () => {
    if (saving) return;
    saving = true;
    let result: Reply;
    try { result = await finish('save'); }
    finally { saving = false; }
    if (result.state === 'locked') {
      setLines(hint, t('bleib is locked.', 'bleib ist gesperrt.'));
      const unlockSave = t('Unlock and Save', 'Entsperren und speichern');
      save.replaceWith(inChat ? askButton(t('Unlock', 'Entsperren'), () => unlock(approve), true) : button(unlockSave, () => unlock(approve), true));
      return;
    }
    if (result.state !== 'saved') {
      hint.textContent = result.state === 'invalid' ? t('Use a short everyday rule.', 'Schreib eine kurze Regel für den Alltag.')
        : t('bleib couldn’t save this rule. Try again.', 'bleib konnte die Regel nicht speichern. Versuch es noch einmal.');
      return;
    }
    complete(save);
    if (inChat) { replace(); return; }
    const detail = symbolPill((result.value as { text: string }).text, 'checklist');
    pillRemove(detail, t('Undo saved rule', 'Regel rückgängig machen'), async () => {
      if ((await finish('undo')).state === 'undone') replace();
    });
    replace(bleibCard(t('Saved. It’s yours now.', 'Gespeichert. Jetzt gehört es dir.'), cardPills(detail)));
  };
  const save = completeButton(inChat ? t('Save', 'Speichern') : t('Save Rule', 'Regel speichern'), t('Saved', 'Gespeichert'), approve);
  const title = offer.from ? t(`Keep a rule for ${offer.from}?`, `Regel für ${offer.from} merken?`)
    : t('Keep a working rule?', 'Arbeitsregel merken?');
  const originalTitle = offer.from ? t(`You often tell ${offer.from} this. Make it a rule for ${offer.from}?`,
    `Das sagst du ${offer.from} öfter. Soll das eine Regel für ${offer.from} werden?`)
    : offer.explicit ? t('Make this a rule for all your AIs?', 'Soll das eine Regel für alle deine KIs werden?')
    : t('You often say this. Make it a rule for all your AIs?', 'Das sagst du öfter. Soll das für alle deine KIs gelten?');
  const footer = actions(skip, save);
  footer.classList.add('save-footer');
  // The approval line says where the rule applies: a chat rule goes to every AI and syncs to connected tools, while one
  // learned from an app's prompts stays with that app (wallet-core.ts decideRuleOffer).
  const scope = offer.from ? t(`Only for ${offer.from}`, `Nur für ${offer.from}`) : t('For all your AIs and tools', 'Für alle deine KIs und Programme');
  const ask = chatAsk(title, undefined, dismiss, true, undefined, scope);
  const pills = cardPills(edit);
  const card = inChat ? ask.row : bleibCard(originalTitle, pills, footer, hint);
  if (inChat) {
    save.classList.add('chat-ask-button');
    ask.addAction(skip);
    ask.addAction(save);
    ask.info.append(pills, hint);
  }
  card.classList.add('working-rule-ask');
  edit.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') { event.stopPropagation(); void dismiss(); }
    if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void approve(); }
  });
  return { card, dismiss };
}
