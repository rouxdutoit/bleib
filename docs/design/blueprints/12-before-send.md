# In chat · Before-you-send warning

## Apple original

Use macOS 27 Mail’s compose context as the model for surfacing a correction while a person still owns the draft. Use the HIG alert action hierarchy in a macOS anchored popover so the person can keep typing. Mail is the compose reference; the draft check and placeholders are bleib behavior. [Apple Support · Send email in Mail](https://support.apple.com/en-ie/guide/mail/mlhlp1098/mac) · [HIG · Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) · [HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers)

## Anatomy

Use [chat anchoring](10-chat-add.md) beside the active ChatGPT, Claude or Gemini composer. Width `--draft-warning-width` 432 px, clamp to viewport minus 24. 16 px radius, 12 px inset, 1 px edge, 18 px privacy glyph, 8 gap. Leading title at 13/16 600, such as “Possible API key” or the localized detected class. Under it 13/16 “Replace it before you send this message?” if context needs it. Never mirror the original value into the overlay, live announcement or receipt. At 12 px, footer with leading “Keep in draft” quiet 32 px and trailing 44 px “Replace with placeholder”. Put “Not a secret” in a 32 px More command for the existing exact-match exception. More's menu uses 24 px rows, 8 px corner radius. In compact width wrap labels and stack the decision controls. After replacement, same shell and anchor, 18 px check and “Replaced in your draft.”, optional 12/15 detail and Undo. Restore only on explicit Undo.

## Actions

The warning appears beside the editor, takes no focus and never opens a modal during typing. The host owns its Send action, including keyboard pathways and IME. The warning is advisory. “Keep in draft” dismisses for the existing chat scope and never dispatches Send. “Not a secret” stores the existing scoped exact-match exception without storing or exposing the value itself. Escape dismisses the visible warning from the card or active editor when the key is available. Return on a focused bleib button activates it and is never treated as a Send click. Tab into controls in visual order, then back to the host. Use the existing ten-second supported Undo window for restoration of secret text and clear the retained value immediately on draft/recipient change, lock or expiry.

## States and assistance

No finding stays quiet. Recheck locally after edits and suppress known-safe/placeholder cases using existing detector rules. Replacement recomputes range against the exact current draft, preserves typing and selection, and never sends. Busy checks do not surface a spinner during normal typing. “Your draft changed. Check it again.” replaces a stale action. “Replaced in your draft.” with Undo is success; “Restored in your draft.” follows a successful Undo. Locked or revoked state removes the overlay and transient value. Long drafts don’t affect card width. If a single safest placement would cover Send, use the fallback in the Add blueprint. If several findings exist, show one actionable finding, re-evaluate after replacement, and avoid leaking any value.

## Delta to today

In Chrome the warning already avoids the Send control and shows Possible API key, Replace with placeholder, Send anyway and Not a secret. The current `draft-check-view.ts` Send anyway click dismisses the warning without a provider side effect. Label it “Keep in draft”, move Not a secret into More, and render replacement as one status with Undo beside it. Keep the local draft provenance and bounded undo. In `content.ts` keep the guard ahead of a competing Add or Save suggestion and avoid focus changes while typing. Run the same case with click, keyboard, compact viewport and composer replacement for each provider. [Chrome ChatGPT warning](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/guard/en-US-light-chatgpt-1440-warning.png>) · [Chrome Claude warning](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/guard/en-US-light-claude-1440-warning.png>) · [Chrome Gemini replaced](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/guard/en-US-light-gemini-1440-replaced.png>)
