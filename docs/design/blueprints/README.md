# Apple blueprints for bleib

Build from the **macOS 27 Golden Gate** interaction models and bleib’s own web measurements. The founder’s site switch is the iOS-style component exception. The source baseline is `f68f757cf053704def2b9ec7073d2be64c7ec6fa`. Each blueprint starts with its Apple model, then gives target anatomy, actions, states, automation and build instructions against that baseline. Public Apple material establishes hierarchy and behavior. Numerical targets specify this web product. Apple’s public examples establish the design model. Some Apple Support images still show the prior visual treatment; use Golden Gate’s documented frame and menus. [Apple macOS 27 updates](https://support.apple.com/en-us/127257) · [WWDC26 macOS design segment](https://developer.apple.com/videos/play/wwdc2026/102/?time=1405)

## Rebuild order

Work from the daily chat and browsing paths to owner maintenance and one-time tasks. Address shared rules before each affected surface. Complete first share before shipping the revised Add flow, and preserve the current security/consent flows while dependent UI is rebuilt.

| Priority | Blueprint | Rebuild unit |
| --- | --- | --- |
| Foundation | [Cross-surface rules](00-rules.md) | Shared tokens, action placement, accessibility and verification |
| 1 | [In chat · Add and Added](10-chat-add.md), [First-share consent](13-first-share.md) | Three-provider anchor, exact preview, one-time approval and draft Undo. The site-derived + chat sheet is **in progress**. |
| 2 | [In chat · Save and Undo](11-chat-save.md), [Before-you-send warning](12-before-send.md), [In-chat receipts](14-chat-receipts.md) | Everyday prompts, privacy intervention and the receipt handoff |
| 3 | [Owner window](01-owner-window.md), [Your bleib](02-your-bleib.md) | Shared frame, search, categories, list/detail, edit and delete |
| 4 | [Toolbar popup](09-toolbar-popup.md), [Lock and unlock](06-lock-and-unlock.md) | Quick access, authentication and return to intent |
| 5 | [Review](03-review.md), [Activity](04-activity.md) | Decision queue, receipts by AI and by memory |
| 6 | [Settings](05-settings.md) | Overview and eight detail panes, including site-derived switches **in progress** |
| 7 | [Setup](07-setup.md), [First-run import](08-first-run-import.md) | One-time setup, recovery files, provider coach and preferences |
| 8 | [AI apps](17-mcp-connector.md) | Local app setup, approval and revocation |
| Throughout | [Sheets, alerts and menus](15-sheets-alerts-menus.md), [Feedback states](16-feedback-states.md) | Install the shared behavior when its first caller ships, then cover all states and transitions |
| Throughout | [Journey and tips](18-journey-and-tips.md) | TipKit tips at the moment of use, in the AIs and the wallet, one at a time |

## How to read the specifications

- Values are CSS pixels at a 16 px root. Listed heights are minimums unless described as fixed geometry. Type notation is size/line-height and weight. The maps below and the rules page resolve shorthand to `design.css`. Add new sizes and variant aliases there and regenerate `docs/design/tokens.md` when rebuilding.
- UI actions labeled **new: add to library** can compose existing UI primitives. App-specific content belongs to the named surface. Keep gallery, shared behaviors and accessibility aligned.
- Direct AU `chrome/` captures are real Chrome runs of the included fixture flows and native popup. The local provider pages in captures are controlled fixtures for ChatGPT, Claude and Gemini. The board also includes extension fixture and desktop-runner states. Individual links identify which evidence supports each delta. [Source tree](</home/roux/Documents/bleib-preview/extension/src/ui>) · [Approved site components](</home/roux/Documents/bleib/site/src/components>) · [AU capture index](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/index.html>)

| Build shorthand | Existing token |
| --- | --- |
| 4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 / 64 px space | `--space-1/2/3/4/5/6/8/12/16` |
| 24 / 32 / 36 / 44 px targets | `--target-accessory`, `--target`, `--target-capsule` (primary capsule, Mac large), `--target-large` (touch-size rows only) |
| 40 / 48 / 56 px row and band | `--row-height-single`, `--row-height`, `--toolbar-height` |
| 14 / 16 / 18 px symbols | `--compact-glyph`, `--checkbox-glyph` for checkbox, `--owner-glyph` |
| 8 / 12 / 16 / 20 px corners | `--radius-control`, `--radius-group`, `--radius-panel`, proposed `--radius-window` |
| 13/16 regular or 600 | `--type-body` or `--type-headline` |
| 12/15 regular or 600 | `--type-footnote` or proposed `--type-section-label` |
| 13/16 500 compact quiet labels | `--type-body` with `--weight-medium` |
| 15/20 body, 15/22.5 500 buttons | `--type-instructions`, `--type-button` |
| 17/22, 22/26, 26/32 titles (700) | `--type-title-2`, `--type-title`, `--type-large-title` |

## Web implementation notes

The installed Modern Web Guidance guides inform native dialogs and cancel guards, keyboard command and context menus, checked switches with checkbox fallback, viewport-aware placement and persistent anchored tours. For status feedback, start from a mounted live region and keep modal feedback inside the dialog. Reuse the existing legacy popover/positioning fallbacks where capabilities differ. The deliverables are design documents and use the desktop interaction patterns as references for a bleib-owned web UI. [Project baseline design spec](</home/roux/Documents/bleib-preview/docs/design/apple-spec.md>) · [Current token file](</home/roux/Documents/bleib-preview/extension/src/ui/design.css>)
