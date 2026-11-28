# In chat · Saved to bleib and Save to bleib?

## Apple original

Use macOS 27 Safari saving credentials after AutoFill for a clear private-storage decision. Use the quiet, actionable banner behavior of Notification Center for a completed local save. The card stays beside the text that prompted it and offers a correction. [Apple Support · Passwords and automatic saving](https://support.apple.com/guide/passwords/the-passwords-app-mchl901b1b95/mac) · [Apple Support · Get notifications on Mac](https://support.apple.com/en-gb/guide/mac-help/mchle7f8a9b0/27/mac/27) · [HIG · Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) · [HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers)

## Anatomy and actions

Use [shared chat anchoring](10-chat-add.md) on ChatGPT, Claude and Gemini. Both forms use the 368 px max, 16 px radius, 12 px inset, 1 px edge, 18 px mark, 8 px gaps and 13/16 600 header. In Saved, the title “Saved to bleib” and check form a single status. Next row: approved muted memory pill, 13/16, and quiet 32 px Undo at trailing edge. A duplicate reads “Already in your bleib” with no Undo for the existing record. Live announcement contains the outcome only; a potentially sensitive pill name stays inside the local visual card. In Save to bleib?, use the question, one exact wrapped 13/16 preview or pill plus exact detail, and plain 12/15 “Only you can open it in your bleib.” when useful. Footer 12 px below: Not now, then trailing 44 px Save. No check or toast until the save commits. With a supported undo transaction, reuse the same Saved form after explicit Save. Keep the body opaque. Wrap the preview and action row at narrow widths.

Tab enters the named card only when the person moves focus and follows preview, Not now, Save or Undo. Return activates the focused control. Escape dismisses and restores composer focus. Do not attach global Return or Cmd/Ctrl+Z to a background notification in a host editor. Use working Undo with its own hit target, and expose the resulting memory in Your bleib for later correction.

## States and assistance

- Nothing saves while the person types. As Passwords offers to save after you submit, bleib holds a typed fact until its message is seen to go (the composer empties after Send or Return), then saves it or asks Save to bleib?; a draft that changes or is cleared first drops it (loop 1 P1-7). The background refuses a chat capture that is not marked sent.
- Clear, low-risk everyday facts can save locally, with one Undo. Do not consider copied/imported or injected text the person’s assertion. Sensitive or uncertain facts use Save to bleib? and no write on dismiss. Keep private status if confirmed.
- No fact: no card. Busy save: keep controls fixed, Disable Save and show “Saving to bleib…” after the shared delay. Originating draft changed: discard the pending decision. “This didn’t save. Try again.” appears beside Save only while the same ticket and draft are valid. “Removed from your bleib.” after Undo. An Undo error retains the verified Saved state. Locked: no preview, with “Open your bleib to save this.” only after an explicit attempt.
- Let long content wrap and scroll within the card. Defer to the higher-priority before-send warning or consent. Keep the originating undo reachable until invalidated by navigation, lock, a new save or transaction expiry. Pause dismissal while keyboard focus is inside.

## Delta to today

Real Chrome shows the three quiet saves with the same two-row card and trailing Undo. Save to bleib? and Saved variants appear in the provider fixtures. In `cards.ts` preserve that success alignment and remove dependence on a six-second disappearance for the sole Undo. In `content.ts` align confirmed save with the same notification and keep immediate Undo for ordinary saves. The wallet’s current browser Undo authorizes only automatic capture. To offer one-tap Undo for a confirmed private save, add a short-lived token scoped to the same authorized provider, memory ID and version. Until that path exists, link Open your bleib to the saved memory so it can be deleted in the owner surface. A duplicate uses the duplicate sentence. Move the current question’s Save from the header to the shared footer, and unify card placement for all three provider adapters. [Chrome quiet save](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/moments/en-US-light-chatgpt-1440-saved.png>) · [Sensitive save fixture](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/en-US/en-US-light-claude-save-offer-1440.png>) · [Gemini quiet save](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/moments/en-US-light-gemini-1440-saved.png>)

## Learned working rules

Use the same anchored BleibCard for a repeated everyday instruction. Keep the editor focused and leave room for the person's draft and Send button. Show the suggested rule as a labelled editable pill with Save rule and Not now. Escape dismisses the suggestion. After saving, use the usual top-right confirmation and put Undo on the saved pill. The before-you-send warning takes precedence.
