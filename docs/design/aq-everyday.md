# AQ everyday browser flows

Preview the shipping components locally with `cd extension && npm run preview`, then open [localhost:4400](http://localhost:4400/). The switcher sets language, appearance and width, and each state has a shareable local URL. Real UI bundles run against fictional wallet data and the three offline provider fixtures. The preview rebuilds on source edits. Package tests check that the shim, local routes and gallery stay out of the store builds.

[Open the local AQ board](../../extension/test/artifacts/phase07/aq/index.html). Its generator was retired with the lean pass (git history has it). Source captures are in `after/`, `owner/`, `chrome/` and `preview/` under `extension/test/artifacts/phase07/aq/`. The board references Apple’s public images from the local `apple-ref` cache. [Interface sources and metrics](apple-spec.md#aq-desktop-window-and-browser-moments).

## Daily actions

Counts start with a relevant draft already typed and count the person’s choices. Typing the draft is common to both builds. A key chord counts as one action.

| Moment | Before | After |
| --- | ---: | ---: |
| Accept an ordinary suggestion | 1 click or shortcut | 1 click or Alt+Shift+U |
| Accept with the card focused | Tab to the card and use Return | Alt+Shift+Down and Return |
| Leave out a detail and add the rest | 2 clicks | 2 clicks or move in the card with arrows |
| Dismiss the card | 1 click | 1 click or Escape |
| Dismiss the same kind later in the chat | Another dismissal when it reappeared | 0 in the same document and recipient |
| Automatic add after approval | 0 | 0 |
| Remove added details before sending | 1 click | 1 click or use Undo on the card |
| Save a clear everyday detail | 0 | 0 |
| Undo a quiet save | 1 | 1 |
| Save or decline a private detail | 1 | 1 |
| Search and copy from the toolbar | Open the owner window, search, open the row action and copy | Open the popup, type the search, press Return |
| Import and reach a draft ready to send | 1 provider click, plus consent the first time | 1 provider click, plus consent the first time |

The draft card and toolbar preserve the user’s own Send action. Receipts precede insertion. The first share requires the person’s decision, sensitive details always ask, and a failed receipt prevents insertion. Provider replies enter review through the existing user-directed transfer. [Provider boundaries](../provider-import-boundaries.md).

**Current rule, 5 December 2026.** The counts above are AQ's. Automatic adding starts only after the person chooses Always Add, which a later eligible ask offers after two confirmed one-time insertions of the same eligible kind, for a stable, verified account ([founder decision 9](blueprints/00-founder-decisions.md)). Under [founder decision 17](blueprints/00-founder-decisions.md), the default Quiet page shows nothing after an add or save: an add's receipt is in Activity, and Remove added details in the toolbar popup takes it back out while the draft still holds it; a save's Undo is under Recently Saved in the toolbar popup and in Activity.

## Chrome install reproduction

A headless stable Chrome 158 profile loaded the original `7eff70a` build via `Extensions.loadUnpacked`. The setup tab was absent in three probes. The native dark popup measured 110 × 510 px and used a 26 px consent heading with words split over lines. AQ opens setup on a clean install, and can recover an unopened setup after an update. A failed attempt in the current window is logged and retried in a regular window. The popup always keeps the setup action available while setup is incomplete.

Chrome Stable and Playwright Chromium run the same product source. The new suite calls Chrome’s action API, attaches to the actual popup with CDP, verifies the rendered width and word wrapping, and simulates a verified passkey with Chrome’s virtual authenticator. Loading the popup HTML as a normal Playwright page remains useful for accessibility and state coverage but does not exercise Chrome’s native popup sizing.

## Measurements

| Check | AP | AQ |
| --- | ---: | ---: |
| Native popup width on Linux Chrome 158 | 110 px in the reproduced consent case | 344 px in all four locale and appearance combinations |
| Consent headline size | 26 px | 13 px |
| First run with 4× renderer throttling | 467 ms | 741 ms |
| Suggestion card with 4× renderer throttling | 210 ms | 174 ms |
| Added idle PSS with worker active | 131.0 MiB | 114.2 MiB |
| Added idle PSS with worker suspended | 18.5 MiB | 10.4 MiB |

AQ’s branded Chrome matrix enforces 300 ms to the visible suggestion, 100 ms to insertion, zero shift of the composer while the card is offered, and a 150 ms interactive popup. The final Chrome matrix measured 127.5–144.4 ms for the card, 11.0–22.9 ms for insertion, 14.8–31.7 ms to the interactive popup document, and 114–127 ms from the import action to the filled, focused composer on the local fixtures. The Chrome test records each measurement alongside its capture. The AP baseline is from the throttled vault fixture. [AP measurements](ap-onboarding.md).

## Coverage boundaries

Provider fixtures cover the normal import, a delayed composer, an occupied draft and sign-in continuation. Live provider accounts are reserved for the separate compatibility watcher. The Chrome board includes the actual native popup and `chrome://extensions` in both appearances. The headless environment does not expose operating-system toolbar screenshots, so the board shows the generated toolbar marks and the tests verify the Firefox theme mapping. Dismissals persist inside the current chat document. The current product has no separate before-Send API-key guard, so the board includes no confirmation that claims a key was removed.

## Verification

| Command | Coverage |
| --- | --- |
| `npm --prefix extension test` | 43 package and unit tests |
| `npm --prefix wallet run test -- --maxWorkers=2` | 180 wallet tests |
| `npm --prefix extension run test:chrome` | Four stable Chrome install, virtual passkey and native popup profiles, 19 onboarding workflows, 24 daily interaction variants, 456 axe scans and 432 desktop checks |
| `npm --prefix extension run test:browser -- en-US` and `-- de-DE` | 42 EN and 41 DE workflows, 506 axe scans and 480 desktop checks |
| `npm --prefix extension run test:browser -- owner` | 16 focused owner workflows, 368 axe scans and 272 desktop checks |
| `npm --prefix extension run test:firefox` and `test:tour -- firefox` | 6 vault workflows, 1 isolated session, 28 provider checks and 3 import workflows, with 40 axe scans |
| `npm --prefix extension run test:owner` | 51 owner cases, 218 axe scans, 144 desktop checks and all three low-end budgets |
| `npm --prefix extension run test:design` | 48 desktop design checks and 72 axe and reflow checks |
| `npm --prefix wallet run test:browser` | 6 desktop renderer workflows, 138 axe scans and 92 desktop checks |

Type checking passed for both packages, and wallet ESLint passed. Every axe scan reported zero violations.
