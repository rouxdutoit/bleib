# Empty, loading, error and success

## Apple original

Use macOS 27 Finder’s stable browsing chrome around an empty collection, Photos’ import and recovery feedback for progress and reversible changes, and Notification Center’s compact actionable banner for a finished background task. Each result belongs to the task that produced it. [Apple Support · Finder views](https://support.apple.com/en-hk/guide/mac-help/mchldaafb302/27/mac/27) · [Apple Support · Delete and recover Photos items](https://support.apple.com/guide/photos/delete-photos-videos-recover-deleted-pht3bfab2f96/mac) · [Apple Support · Notifications](https://support.apple.com/en-gb/guide/mac-help/mchle7f8a9b0/27/mac/27) · [HIG · Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) · [HIG · Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) · [HIG · Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback)

## Anatomy

- **Empty collection:** reuse `emptyState` in the region whose data is absent. Place it 24 px after the toolbar or section heading on the leading content line. Selected-detail placeholder may be centered in its available region with 48 px minimum edge separation. Use optional 24 px semantic glyph, 8 px gap to 17/22 700 title, 8 px to a useful 13/16 body, then 16 px to an approved 44 px action if it resolves the empty state. Width at most 67ch; container inherits the pane surface and radius.
- **Loading:** keep the existing rows and body positions while refreshing. Add a 16 px progress glyph plus 13/16 text, 8 px gap in a 32 px status row aligned with the affected control. Start visual progress after a proposed `--busy-delay: 200ms` and use `--progress-period` 800 ms, with a stationary indicator under Reduce Motion. Use determinate native progress only where actual progress can be counted. A load that completes before the threshold skips the visible indicator. Mark the changing region busy and announce the resolved state once.
- **Error:** reuse the live alert from `ui/forms.ts`. Put a 13/16 sentence 8 px below the control or affected group with the shared danger/ink palette and native label/error association. Optional Retry is a named 32 px control, trailing if it fits and directly below if it wraps. Keep the original input, safe selections and scroll. Sensitive proofs are cleared. A fatal owner problem uses the same panel’s title/detail with one next action, such as Restore.
- **Success:** use a 16 or 18 px check and 13/16 600 status with 8 px gap. A body explanation, when needed, sits 4 px below at 12/15. Place Undo beside the status on 32 px target, wrap below at 360. Use 12 px inner inset and 12 px group corners only for an independently actionable strip. Modal result stays in its header/body/footer. Chat status follows its anchor and 368 px width. No forced focus transfer for a background success.
- **Locked:** replace the entire protected region with the lock panel or compact instruction. Drop late private results, clear search/preview/draft text owned by bleib, remove decrypted live strings and invalidate commands. Keep the host’s own draft. For long content keep exact information wrapped and scroll inside the containing region with stable controls.

## Copy and actions

| Where | Empty or waiting | Error and completion |
| --- | --- | --- |
| Owner frame and Your bleib | “Opening your bleib…” · “Your memories will appear here.” · “No results for ‘{query}’.” | “This memory didn’t open. Try again.” · “Saved to bleib.” · “Memory deleted.” / Undo |
| Review | “Nothing waiting for you.” · “Checking what needs your review…” | “This changed while you were reviewing it. Take another look.” · “Duplicates merged.” / Undo |
| Activity | “No activity yet. Your bleib hasn’t shared anything.” · “Opening your receipts…” | “Receipts couldn’t be checked. Try again.” · “Receipts verified.” |
| Settings | “No sharing defaults yet.” · “Opening settings…” | “Backup paused. Choose the folder again.” · “Backed up.” |
| Lock or Setup | “Unlock your bleib to see your memories.” · “Checking your backup…” | “Check your passphrase and try again.” · “Your bleib is ready.” |
| Import and questions | “Waiting for {AI}…” · “These memories are already in your bleib.” | “Paste the copied answer into the field below.” · “Imported {n} from {AI}.” / Undo import |
| Popup | “No matching memories.” · “Looking for memories…” | “Open your bleib to copy.” · “Memory copied.” |
| Chat | Quiet when there is no moment. “Looking for memories…” after an explicit request. | “Your draft changed. Try adding again.” · “Added to your draft.” / Undo · “Saved to bleib.” / Undo |

Use one action when someone can fix or advance the issue. Return activates the focused action, Tab traverses actual controls, Escape closes the current overlay without affecting the host draft. For errors reachable through a form submission, associate the sentence with the input and focus the invalid input or its summary. Use “du” in German. Distinguish cancellation from error, zero results from pending, and a true result from an optimistic value. Never claim privacy or delivery without evidence. The readiness voice is brief and personal, as in “Your bleib does, so do you.”

## What bleib does

Fetch local data and retain valid previous content. Restore the person’s search, input or selections after recoverable errors. Keep one meaningful action and verify that it changed the actual state. Provide the transaction Undo in place while it is available. For an auto-expiring informational banner without controls, retain the existing 6 s interval and pause removal during keyboard interaction. For a time-limited Undo label show when it expires where it matters, and give a durable correction route whenever one exists.

## Delta to today

The Chrome owner no-memory screen combines permission nudge, example and empty list. Give emptiness its own corpus state and keep permission a single separate row. The real-Chrome backup proof and Added moments use a completed yellow action. In `ui/button-state.ts`, preserve space and use shared status where an action is finished. Move owner banners in `owner.ts` to the affected pane, keep Undo for the actual valid window, and avoid focusing transient success outside an explicit keyboard operation. In `owner-library.ts` and `panel.ts`, distinguish fetch-in-progress from empty matches. In `content.ts`, keep ephemeral and actionable banner lifetimes distinct. Mount polite status regions before updating text, reserve live alerts for immediate actionable errors and never announce secret values. [Chrome empty owner](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-owner-1440.png>) · [Chrome success](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-backup-folder-saved-1440.png>) · [Chrome Added](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/moments/en-US-light-gemini-1440-added.png>) · [Vault error fixture](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/vault/en-US-light-recovery-unlock-error-1440.png>)
