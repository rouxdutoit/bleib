# Desktop flow counts

The baseline is extension commit `44bb6d3`. Counts describe a successful route with a fresh vault, an already downloaded import file when applicable, and default provider permissions. A screen is a distinct bleib page, sheet or in-chat decision. An action is an intentional press or file selection in bleib. Typing, device verification, the operating system's file dialog and opening the AI are outside the counts. The choices column counts routes at the named decision.

| Flow | Screens before → after | Actions before → after | Choices before → after | Change |
| --- | ---: | ---: | --- | --- |
| Passkey setup to the first share | 8 → 7 | 8 → 7 | 4 → 2 on first run | Continue with passkey and Other Options. Confirming the backup and kit opens your bleib. Enable chat access, then choose how to share in the first chat. |
| Passphrase setup to the first share | 9 → 7 | 9 → 7 | 3 → 2 on first run | Open directly at the passphrase field. Confirming the backup and kit opens your bleib. |
| Everyday save | 1 → 1 | 0 → 0 | 1 → 1 on the banner | Save stays quiet. Undo stays with the saved detail. |
| Sensitive or uncertain save | 1 → 1 | 1 → 1 | 2 → 2 on the card | Save or Not now stays with the detail. The user sees the completion tick on the pressed action. |
| First everyday share | 1 → 1 | 1 → 1 | 3 → 3 on the card | Choose automatic sharing, add manually once, or dismiss. Each path keeps the exact detail preview and the receipt rule. |
| Sensitive share with proof | 2 → 2 | 3 → 3 | 2 → 2 on the alert | Open the request, inspect and confirm with owner proof, then add the approved preview. Device proof and approval continue to depend on unlock method. |
| Passphrase or passkey unlock | 1 → 1 | 1 → 1 | Available credential and recovery methods | Removed repeated reassurance from the lock panel. |
| Recovery-kit unlock on this browser | 2 → 2 | 3 → 3 | 2 → 2 in the recovery sheet | Open recovery, choose the kit, unlock. |
| Restore from a fresh installation | 2 → 2 | 4 → 5 | 3 or 4 → 2 on first run | Restore moves to Other Options. Choose both files and set the new passphrase in one pane. If storage was lost, bleib offers restore directly. |
| Import a downloaded export | 2 → 2 | 4 → 4 | 3 → 3 provider choices | Open the import sheet, choose the provider and file, import. The filename appears in the same component used for backup and recovery. Sensitive review still requires a separate decision. |

The setup count includes the owner page, browser consent settings and the first composer card. Backup and kit are still saved separately. Sharing preserves first-use consent, per-provider automatic permissions, a fresh approval for sensitive kinds and a receipt before release.

**Current rule, 5 December 2026.** The counts above stay as measured at `44bb6d3`. The first everyday share now offers Add, removable pills and a … menu, with no Always Add; a later eligible ask offers Always Add in its … menu after two confirmed one-time insertions of the same eligible kind, for a stable, verified account ([founder decision 9](blueprints/00-founder-decisions.md)). Under [founder decision 17](blueprints/00-founder-decisions.md), the default Quiet page shows nothing after an add or save: an add's receipt is in Activity, and Remove added details in the toolbar popup takes it back out while the draft still holds it; a save's Undo is under Recently Saved in the toolbar popup and in Activity.
