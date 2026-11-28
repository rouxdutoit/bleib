# Review

## Apple original

Use macOS 27 Photos → Duplicates for one row per possible duplicate set, a comparison and a recoverable merge. Use Passwords → Security for a list of findings with the selected item’s evidence and the next action, and the Passwords sharing invitation for approval. [Apple Support · Merge duplicates](https://support.apple.com/en-ie/guide/photos/pht5a3157c1d/mac) · [Apple Support · Passwords security recommendations](https://support.apple.com/guide/passwords/welcome/mac) · [HIG · Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [HIG · Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)

## Anatomy and decisions

Use the owner band, title Review 17/22 700, trailing Import pull-down with “Bring from an AI…”, “Import a data export…” and “Paste memories…”. In the 352 px list, show one entry per decision, grouped top to bottom Sharing requests, Sensitive imports, Contradictions, Duplicates, then “Check if still current” and “Other suggestions” when present. Omit empty group headings. Group heading 12/15 600, 12 px list inset, 8 px gap. Rows use 48 px minimum, 18 px glyph, 13/16 600 summary, 12/15 detail and 8 px corners. A count at the trailing edge is secondary.

In the 672 px detail area align left at 32 and top at 24. Use 22/26 700 for the question, 13/16 explanation, 16 px section gap. New: add to library a comparison group built from existing 12 px group corners, 16 px insets, a 1 px separator, 12/15 source/date labels and 15/20 exact wrapped text. Two equal columns at content widths ≥512, stacked in the same order below 512. Keep a 16 px gap before a fixed action row with Cancel/quiet choices leading and one 44 px primary trailing.

| Decision | Content top to bottom | Action |
| --- | --- | --- |
| Exact or safely mergeable duplicate | Current and incoming exact text with source and date. Then “What you’ll keep” with the proposed merged text and provenance. | “Merge {n} Items” (Photos), its row carrying the memory's category glyph. Keep Both quiet. When multiple safe sets exist, toolbar “Merge {n} duplicates…” shows counts and preview before the batch. Scope strictly to the paths marked safe by the wallet. |
| Contradiction | Saved memory, new statement, individual dates, “Which should bleib use?” One native radio group, no initial choice unless the wallet has a deterministically safe newer version. | Keep selected. Keep both quiet. If unresolved, leave both stored and keep the decision available. |
| Sensitive import | Source, complete text, category pill, private treatment and why it asks. Keep the scope to this import and expose existing coarse rejection reasons from parsing. | Save privately, explicit per row. Not now leaves it pending. Discard in More. Never include in Keep all. |
| Sharing request | AI identity and destination, why, exact requested data and what stays private. With sensitive or uncertain data, open the [consent alert](13-first-share.md) with current verification policy. | Allow Once only after valid proof where required. Not now and Deny/revoke with the existing semantics. Expiry removes the action and explains the request ended. |
| Stale, proposal or learned default | Saved text and date plus reason, or proposed exact text/category, or AI/category and the proposed Always add/Ask rule. | Still current, Keep, or Use this default respectively. Review/Discard/Not now are quiet actions as applicable. Show Edit in More and prefill the proposal sheet. |

## Actions, states and assistance

Tab moves through toolbar, row group, evidence, choices and footer. Arrows change the active review item. Return opens a focused item or activates the focused control. A request or conflict with no explicit choice has no Return default. Escape closes the current menu or clean sheet, then goes back on compact. Use Cmd/Ctrl+Z for the last valid tidy or policy Undo outside text fields. Bulk confirmation uses the shared sheet footer and restores focus to its trigger.

“Nothing waiting for you.” follows the last resolved item. While fetching use “Checking what needs your review…” in the detail and keep queued rows. “This changed while you were reviewing it. Take another look.” reloads the affected evidence while preserving unsubmitted choices where valid. “Duplicates merged.” and “Saved to bleib.” are inline with transaction Undo where available, then focus the next decision or heading. “Request allowed.” is a record, with future access controllable from Settings. Lock clears requests and exact text. Long previews stay completely readable with a scrolling body and a fixed footer.

Group discovered work locally, deduplicate exact pending items, compute the merge preview and keep provenance without retyping. Choose filters, provider and exact source using known context. Let the wallet's consent, sensitivity and version checks govern the commit. Restore safe merges via the existing ten-minute tidy token.

## Delta to today

Chrome shows a top “Sharing requests” button, import actions and duplicate comparisons stacked vertically in the Review body. Use one queue plus detail. In `owner-memories.ts`, combine the proposal, import and requests entry points in the same queue while preserving existing endpoints and owner proof. Move Keep all under the safe bulk action and explicitly exclude sensitive or uncertain entries. In `memory-review.ts`, keep `safe` gating and tokenized undo, replace the list of raw bodies with the comparison group, and render current Undo in a persistent pane status. In `owner-sharing.ts`, open a request from its selected row and preserve request verification, exact data and destination. [Chrome duplicates](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-as-duplicate-review-1440.png>) · [Desktop-runner Review fixture](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/desktop/en-light-review-queue-1440.png>) · [Desktop-runner request fixture](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/desktop/en-light-sensitive-sharing-alert-1440.png>)

Use the existing sharing-card fixture to check that the exact text is expanded above the proof field. [Owner sharing alert](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/owner-only/owner/en-US-light-sharing-card-1440.png>)
