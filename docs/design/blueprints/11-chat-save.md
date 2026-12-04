# In chat · Saved to bleib and Save to bleib?

## Apple original

Use macOS 27 Safari saving credentials after AutoFill for a clear private-storage decision. Use the quiet, actionable banner behavior of Notification Center for a completed local save. The card stays beside the text that prompted it and offers a correction. [Apple Support · Passwords and automatic saving](https://support.apple.com/guide/passwords/the-passwords-app-mchl901b1b95/mac) · [Apple Support · Get notifications on Mac](https://support.apple.com/en-gb/guide/mac-help/mchle7f8a9b0/27/mac/27) · [HIG · Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) · [HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers)

## Anatomy and actions

Use [shared chat anchoring](10-chat-add.md) on ChatGPT, Claude and Gemini. A save shows no card on the page ([founder decision 17](00-founder-decisions.md)): a committed save closes any open ask, the toolbar badge ticks briefly, and the save joins **Recently Saved**, the first group of the unlocked toolbar popup and a group in [Activity](04-activity.md), which lists up to five recent chat captures with a one-tap Undo for ten minutes. A duplicate closes the ask quietly and adds no Undo item. Save to bleib? is the only page surface, and it is the compact permission ask of [decision 17](00-founder-decisions.md): the visible question with its short approval line and the trailing Save, then one band of short pills with exact previews that never wraps (+N opens the rest). Plain 12/15 “Only you can open it in your bleib.” may stand as the approval line. Nothing is written on dismiss, and no check or status appears on the page after the save commits. Live announcements carry the outcome only; a potentially sensitive pill name stays inside the ask.

Tab enters the named card only when the person moves focus and follows preview, Not now, Save or Undo. Return activates the focused control. Escape dismisses and restores composer focus. Do not attach global Return or Cmd/Ctrl+Z to a background notification in a host editor. Use working Undo with its own hit target, and expose the resulting memory in Your bleib for later correction.

## States and assistance

- Nothing saves while the person types. As Passwords offers to save after you submit, bleib holds a typed fact until its message is seen to go (the composer empties after Send or Return), then saves it or asks Save to bleib?; a draft that changes or is cleared first drops it (loop 1 P1-7). The background refuses a chat capture that is not marked sent.
- Clear, low-risk everyday facts can save locally, with one Undo. Do not consider copied/imported or injected text the person’s assertion. Sensitive or uncertain facts use Save to bleib? and no write on dismiss. Keep private status if confirmed.
- No fact: no card. Busy save: keep controls fixed, Disable Save and show “Saving to bleib…” after the shared delay. Originating draft changed: discard the pending decision. “This didn’t save. Try again.” appears beside Save only while the same ticket and draft are valid. “Removed from your bleib.” after Undo. An Undo error retains the verified Saved state. Locked: no preview, with “Open your bleib to save this.” only after an explicit attempt.
- Let long content wrap and scroll within the card. Defer to the higher-priority before-send warning or consent. Keep the originating undo reachable until invalidated by navigation, lock, a new save or transaction expiry. Pause dismissal while keyboard focus is inside.

## Delta to today

J39 implements [decision 17](00-founder-decisions.md): no Saved card on the page in any feedback mode, Save to bleib? as the compact permission ask, and Recently Saved with one-tap Undo in the toolbar popup and Activity (`recent-chat-saves.ts`, `recent-saves-view.ts`). Only a reference and the existing scoped Undo capability are kept, in extension-only session storage, for ten minutes and at most five items. Undo uses the existing capture and rule Undo semantics.

## Learned working rules

Use the same compact permission ask for a repeated everyday instruction. Keep the editor focused and leave room for the person's draft and Send button. Show the suggested rule as a labelled editable pill with Save rule and Not now. Escape dismisses the suggestion. After saving, the ask closes and the rule joins Recently Saved, where its Undo is; nothing else appears on the page. The before-you-send warning takes precedence.
