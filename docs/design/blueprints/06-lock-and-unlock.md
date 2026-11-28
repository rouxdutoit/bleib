# Lock screen and unlock

## Apple original

Use macOS 27 Passwords unlock for a single gated surface and the Mac login window’s Touch ID/password and recovery progression. System authentication supplies the prompt. The password and recovery route remain reachable after cancellation. [Apple Support · Find saved passwords and passkeys](https://support.apple.com/en-gb/105115) · [Apple Support · Mac login recovery](https://support.apple.com/en-us/102633) · [HIG · Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy) · [HIG · Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) · [HIG · Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)

## Anatomy

Use the reduced owner shell with no unlocked navigation. Use `--page` outside an inset window and `--cell` inside. Center the available lock panel horizontally and vertically, with at least 24 px vertical margin and 16 px horizontal at 360. Max `--proof-width` 448 px, 24 px padding, 16 px radius, 1 px edge. Top to bottom, 32 px lock glyph, 12 gap, “bleib is locked” (“bleib ist gesperrt”, as Passwords' “Passwords Is Locked”) `--type-large-title` 26/32 700, 8 gap, “Unlock your bleib to see your memories.” 15/20 400, 16 gap then active method. A quieter named “Other ways to unlock” 32 px pull-down is below the active control at 8 px with only existing viable alternatives. Keep a single left alignment for the lock content and right-align the main footer button within its panel.

| Active method | Controls and order |
| --- | --- |
| Passkey, where configured and usable | One approved 36 px “Unlock with a passkey” capsule. Other ways offers Passphrase when configured and Recovery kit when available. Use browser/OS passkey prompt. |
| Passphrase | “Passphrase” 13/16 label, a 32 px rounded masked control, 12 px inset, existing secure autocomplete behavior. Inline error directly underneath, then the 36 px Unlock aligned trailing. Other ways below. |
| Recovery kit | 448 px proof sheet. Title “Open with recovery kit” at 22/26 700, explanation 13/16, 16 px gap, existing file picker with the 36 px “Choose Recovery Kit…” and 12/15 selected file name below, then inline validation. Footer is Cancel then Unlock, unlocked only with a valid selected file. Use browser file selection and never echo the file body. |
| Native companion | Show one Unlock capsule and call the platform’s native verification. For lost storage, route into Setup → Restore with the explanatory sentence and no empty authentication panel. |

## Locking

**Unlock from a chat** (loop-1 P1-6) never opens a full tab. The locked ask's Unlock opens a 400 × 340 popup window (`chrome.windows.create({ type: 'popup' })`, Chrome and Firefox) centred on the chat window, at `owner.html#unlock/<site>`: only the lock panel, edge to edge, titled “Unlock to add to ChatGPT” (“Entsperren, um zu ChatGPT hinzuzufügen”) with no body line, its footer on one line. A passkey user's request starts at once, as AutoFill asks for Touch ID at the field. On success the window closes, the chat tab comes back to the front with its ask already asking again for the same draft, and an open bleib window on its lock screen opens too.

Lock is in four places, all one command (founder decision 14): the window toolbar's trailing Lock ([blueprint 01](01-owner-window.md)), the popup header's trailing Lock ([blueprint 09](09-toolbar-popup.md)), **Lock bleib** in the toolbar icon's own menu (`chrome.contextMenus`, `contexts: ['action']`, greyed out while locked), and the browser command Alt+Shift+L (⌥⇧L on a Mac), which works from any tab and which the person can change at the browser's shortcut page. Tooltips read “Lock bleib  {key}” with the key the browser reports. Any lock shows this screen at once in an open bleib window.

bleib also locks by itself after the idle time chosen in Settings → How Your bleib Opens → Lock Automatically (10 minutes by default; trusted input on a bleib surface counts as use), when the computer locks (unless switched off), and when the browser quits, except with Never, which reopens after a restart from a sealed key (`docs/fin-security.md`). Short timers stay painless because unlocking is one tap: with a passkey set up, the passkey capsule is the focused default.

## Actions and states

When unlock opens, focus the passphrase field if active, the passkey button otherwise. Recovery focuses Choose Recovery Kit. Return activates the focused button or submits the valid passphrase body. Tab follows method then alternatives. Escape cancels the current native prompt or recovery sheet and restores focus to its trigger. A second Escape leaves the lock surface intact. No alternative starts automatically just because a native prompt was dismissed.

Status reads “Opening your bleib…” during a pending attempt. One native prompt in flight at a time. “Check your passphrase and try again.” or “Choose the recovery kit that belongs to your bleib.” goes immediately below its field. Clear secret inputs and preserve focus on retry. Use the existing rate-limit text “Wait a moment and try again.” Success goes straight to the intended owner destination. After recovery, go to How your bleib opens to repair credentials. Foreground unlock and recovery state never echo notes or receipt history. Wrap long filenames within the picker and hide any full filesystem paths. Locked popup links hand off into this view.

## What bleib does

Choose the configured method that can actually run on this browser. Keep stored method hints, pre-open no picker, and make the obvious route one action. Resume an intended safe route after ordinary unlock, preserve existing proof rules after recovery, and clear all hidden private DOM/events on lock. Recovery itself has no Undo; Lock remains available after unlock.

## Delta to today

The passkey lock fixture has a separate top brand strip, offset card and direct recovery command. `owner.ts` builds the header outside the lock card; fold into the reduced shell and center the shared panel. `vault-lock-view.ts` currently stacks both method groups when two exist and promotes passphrase in that case. Use one selected method and Other ways; keep the recovery chooser, mistake handling and success routing. Apply the common footer, focus and width to the kit sheet. Use the browser’s native prompt. Use the Chrome passkeys settings capture for credential context and the vault fixture for recovery layout. [Chrome passkeys settings](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-dark-chrome-passkeys-1280.png>) · [Vault passkey lock](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/vault/en-US-light-passkey-lock-1440.png>) · [Vault wrong kit](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/vault/en-US-light-recovery-unlock-error-1440.png>)
