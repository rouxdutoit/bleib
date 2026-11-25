# Phase 7 verification

The [design system](../../../docs/design/bleib-hig.md) records the design sources and component rules. The screenshot board compares the `9d3d820` baseline with the presentation changes, using synthetic offline fixtures.

## Evidence

Open the [screenshot board](../../../extension/test/artifacts/phase07/index.html) in the worktree. The board groups before and after images by surface and gives the HIG checklist for each. It includes the composer, attachment, quiet and private saving, popup, Memory guide, import, owner app, receipts, setup, backup, restore, alerts and desktop renderer. Expand a variant to see the side-by-side images. Use the PNG links for their full resolution. Where the baseline combined setup into one page, the board pairs the relevant old screen with each new step.

Generate the board with `node extension/test/design-board.mjs extension/test/artifacts/phase07`. Use `BLEIB_ARTIFACTS` to direct the fixture screenshots into `before/extension`, `before/vault` and `before/desktop` from the baseline checkout and the corresponding `after` folders from this phase. The checked-in browser scripts capture their available states at 360 and 1280 pixels. The archived baseline owner images also include some 1100-pixel captures. New flows have no separate baseline state. The desktop fixtures exercise the actual shared renderer in Chromium with a local bridge fixture.

## Coverage

- The browser fixture verifies that the compact action labels fit at 320 px, focus is visible, reduced motion suppresses transitions, increased contrast removes blur, and in-place completion retains the same action.
- The unit suite checks that the stylesheet references shared tokens and that component colors, dimensions and font sizes come from shared definitions.
- The onboarding fixture exercises both languages and themes, the browser’s download path, two-file restore, stale confirmation recovery and the encrypted vault’s existing proof and receipt behavior.
- Browser scenarios continue to cover first-share consent, exact previews, provider and draft binding, Undo, consent withdrawal, and a failed receipt write.
- The desktop fixture exercises the native renderer’s shared markup and styles, including the proof and red action in the delete alert and German localization in Settings.

## Platform differences

CSS reproduces material separation with tint, blur, border and opacity. It approximates optical properties and responds to browser-exposed accessibility media settings. The desktop fixtures use Chromium. Native WebKit and GTK display, authenticators, signed installations and manual assistive technology checks remain release acceptance items.

Setup uses separate file saves because the recovery kit unlocks the encrypted backup. New vaults need a passphrase. Chrome’s optional platform passkey remains available from Settings. Firefox uses the passphrase. Editing forms retain browser-native choice widgets where the browser owns the interaction. The owner app’s language choice uses a checked pop-up menu. The composer and popup use the browser language. The compact owner navigation uses two rows to hold all six destinations. Erase and sensitive sharing keep the existing proof requirements and accessible exact text.

## Test results

Chromium 159.0.8154.6 and the Playwright Firefox fixture ran offline on Linux.

| Location and command | Result |
| --- | --- |
| `extension/ npm run typecheck` and `npm test` | Type check and 28 unit tests passed. |
| `extension/ npm run test:browser -- en-US` | 39 workflows and 105 axe scans passed. |
| `extension/ npm run test:browser -- de-DE` | 38 workflows and 105 axe scans passed. |
| `extension/ npm run test:browser -- owner` | 16 targeted workflows and 102 axe scans passed, including the final narrow Language row. |
| `extension/ npm run test:firefox` | 5 vault workflows, 28 provider-surface checks and 33 axe scans passed. |
| `extension/ npm run test:owner` | 14 scenarios and 56 axe scans passed. Under 4× renderer throttling, first run took 815 ms and the card took 286 ms. The median idle browser memory increase was 100 MiB. |
| `wallet/ npm run test:browser` | 4 desktop renderer workflows and 56 axe scans passed. |
| `extension/ npm run test:model` | 51 bounded scores. The optional worker took 3,763 ms to warm on the isolated run, above its 2,500 ms startup budget. |
| `wallet/ npm run typecheck` and `npm run lint` | Passed. |
| `wallet/ npm test -- --testTimeout=15000 --maxWorkers=4` | 171 tests across 18 files passed. |
| `extension/ node test/site-comparison.mjs <local-site-dist> <after/extension>` | Four comparison boards, seven pairs each. |

The browser runs cover the applicable [Phase 4 regression checks](../04-browser-extension-save-and-fill/04-VERIFICATION.md). The first vault timing run under concurrent test load measured 341 ms. The isolated rerun used the same 300 ms limit. The optional model worker bundle and the baseline differ only in the bundler’s source-path comments. The baseline warm-up was 2,787 ms on the same machine.
