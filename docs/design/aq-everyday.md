# AQ everyday browser flows

Preview the shipping components locally with `cd extension && npm run preview`, then open [localhost:4400](http://localhost:4400/). The switcher sets language, appearance and width, and each state has a shareable local URL. Real UI bundles run against fictional wallet data and the three offline provider fixtures. The preview rebuilds on source edits. Package tests check that the shim, local routes and gallery stay out of the store builds.

[Open the local AQ board](../../extension/test/artifacts/phase07/aq/index.html). Run `node extension/test/aq-board.mjs` to regenerate it after capturing. Source captures are in `after/`, `owner/`, `chrome/` and `preview/` under `extension/test/artifacts/phase07/aq/`. The board references Apple’s public images from the local `apple-ref` cache. [Interface sources and metrics](apple-spec.md#aq-desktop-window-and-browser-moments).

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

## Chrome install reproduction

A headless stable Chrome 158 profile loaded the original `7eff70a` build via `Extensions.loadUnpacked`. The setup tab was absent in three probes. The native dark popup measured 110 × 510 px and used a 26 px consent heading with words split over lines. AQ opens setup on a clean install, and can recover an unopened setup after an update. A failed attempt in the current window is logged and retried in a regular window. The popup always keeps the setup action available while setup is incomplete.

Chrome Stable and Playwright Chromium run the same product source. The new suite calls Chrome’s action API, attaches to the actual popup with CDP, verifies the rendered width and word wrapping, and simulates a verified passkey with Chrome’s virtual authenticator. Loading the popup HTML as a normal Playwright page remains useful for accessibility and state coverage but does not exercise Chrome’s native popup sizing.
