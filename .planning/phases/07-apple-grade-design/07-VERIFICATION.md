# Phase 7 verification

The [design system](../../../docs/design/bleib-hig.md) records the design sources and component rules. The screenshot board compares the `9d3d820` baseline with the presentation changes, using synthetic offline fixtures.

## Run AD pilot verification

`cbb0a2c` preserves the Phase 7 screens for welcome, passphrase, backup, recovery kit and confirmation. It adds the Run AB storage request before creation and waits for completed downloads before offering confirmation. The combined setup fixture checks both languages, real file contents, stale confirmation and download history cleanup. `cf25e23` adds a localized storage-protection row to the backup screen and waits for the completed Settings recovery-kit download before showing the yellow tick.

Run the commands below from the repository root with `TMPDIR=/home/roux/.cache/bleib-codex-tmp` and `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright`. The fixtures used Chromium 159.0.8154.6 and Firefox 159.0. The standard Node executable was 24.22.2.

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --testTimeout=15000 --maxWorkers=4` | Node 24.22.2 passed 171 tests in 18 files. |
| `PATH="/tmp/bleib-y-node20/node_modules/.bin:$PATH" npm --prefix wallet test -- --testTimeout=15000 --maxWorkers=4` | Node 20.19.5 passed 171 tests in 18 files. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `npm --prefix extension test` | Passed 31 unit tests. |
| `npm --prefix extension run test:browser -- en-US` | Passed 39 workflows and 105 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | Passed 38 workflows and 105 axe scans. |
| `npm --prefix extension run test:browser -- owner` | Passed 16 owner workflows and 102 axe scans. |
| `npm --prefix extension run test:firefox` | Passed 5 vault workflows, 28 provider-surface checks, 1 isolated-world session check and 33 axe scans. |
| `npm --prefix extension run test:owner` | Passed 20 workflows, 57 axe scans and both idle-memory gates in each of two isolated runs. |
| `npm --prefix wallet run test:browser` | Passed 4 desktop renderer workflows and 56 axe scans. |
| `npm --prefix extension run test:model` | Returned 51 bounded scores and passed 1 owner setup workflow in each run. Warm-up took 1,747.4 ms and 1,870.2 ms. |

`f9b8150` runs the packaged Argon2id derivation in a worker that closes after each proof. The two isolated runs measured an idle proportional memory increase of 127.88–134.05 MiB with the extension service worker running and 24.50–25.53 MiB after explicit suspension. The automated check enforces the 150,000,000-byte cap (143.05 MiB) in both states. The running-worker measurement after the merge alone was 174.69 MiB. At 4× CPU throttling, setup became usable in 385–427 ms and the card appeared 201–204 ms after the final keystroke. The median of three Argon2id derivations in a throttled extension page was 568–599 ms across the runs.

MiniLM met the 2,500 ms target in both runs without a model startup change. Earlier misses are acceptable for the opt-in build because its host uses the standard local picker when warm-up exceeds the deadline. All axe scans recorded zero violations.

The browser fixtures use packaged assets and local pages. Native Firefox Save As, signed installation, physical storage failures and manual assistive technology checks remain release acceptance items.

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

## Original Phase 7 test results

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
