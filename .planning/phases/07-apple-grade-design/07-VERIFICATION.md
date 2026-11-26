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

## Run AK desktop verification

The [macOS 27 research](../../../docs/design/macos-research.md), [desktop spec](../../../docs/design/apple-spec.md), [generated tokens](../../../docs/design/tokens.md) and [flow counts](../../../docs/design/ak-flows.md) document the current interface. Run AK uses public Apple documentation and web measurements. Metrics without a published measurement are derived. Apple Design Resources kit assets, component data and fonts are excluded.

The owner and shared desktop renderer use a leading sidebar, uniform toolbar, compact forms and trailing primary actions. Setup shows one primary action and Other Options. Firefox opens directly to its passphrase form. Confirming both verified files opens the owner window. The example lives in the empty memories view. Recovery and import reuse the same native file chooser. Memory search, edit, filters, receipts and Settings use the shared controls. The toolbar popup and the three provider overlays reuse the same type, palette, labels, material and completion tick. Sensitive decisions, exact previews and receipt-before-release remain covered by the offline fixtures.

### Commands and results

Set `TMPDIR=/home/roux/.cache/bleib-codex-tmp` and `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright` for this worktree. The recorded runs used Node 24.22.2, Chromium 159.0.8154.6 and Firefox 159.0.

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 33 unit tests. The unit gate checks stylesheet ownership and generated token documentation. |
| `npm --prefix extension run typecheck` | Passed. |
| `npm --prefix extension run test:design` | 40 computed desktop design checks and 60 axe and reflow checks. |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 172 desktop design checks and 168 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 172 desktop design checks and 168 axe scans. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 136 desktop design checks and 198 axe scans. |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world session check, 28 provider-surface checks, 16 desktop design checks and 34 axe scans. |
| `npm --prefix extension run test:owner` | 51 cases, 136 desktop design checks and 206 axe scans. |
| `npm --prefix wallet run test:browser` | 6 renderer workflows, 92 desktop design checks and 138 axe scans. Main owner, recovery, share, receipt and edit surfaces include German captures. |
| `npm --prefix wallet run typecheck` and `npm --prefix wallet run lint` | Passed. |
| `cd wallet && ./node_modules/.bin/vitest run --testTimeout=15000 --maxWorkers=4` | 171 tests in 18 files after the wallet build. |

All axe scans reported zero violations. The design gate checks computed type and tracking, spacing, colours, radii, minimum control sizes and hit targets, action-stack hierarchy, alignment and shared component ownership at 1280 × 800 and 1440 × 900. At 360 px it checks accessibility and reflow. The gallery includes a deliberate off-token mutation and verifies that the gate rejects it.

At 4× renderer throttling, first run became usable in **601 ms**, the card appeared in **213 ms**, and the median Argon2id derivation took **794 ms**. The extension's added idle memory was **96.6 MiB** with the worker running and **7.0 MiB** after suspension. The full browser process tree measured **158.9 MiB** after suspension against a **151.9 MiB** clean-browser baseline. The existing gate measures the increase and enforces 150,000,000 bytes. Gzip sizes for Chrome's composer, owner and popup scripts were 128.9, 167.3 and 15.2 KiB. At `44bb6d3` they were 123.7, 165.6 and 17.1 KiB. There is no new production dependency.

### Board and release acceptance

Open the [Run AK board](../../../extension/test/artifacts/phase07/ak/index.html). It links to the measured Apple web references and the public Mac guidance beside each set of fixture captures. The board includes the [gallery captures](../../../extension/test/artifacts/phase07/ak/after/gallery). Run `node extension/test/design-board.mjs extension/test/artifacts/phase07/ak` to rebuild the local index. Set `BLEIB_ARTIFACTS` to the relevant `after/extension`, `after/vault` or `after/desktop` directory when running the suites. Baseline 1440 px captures came from a temporary source snapshot of `44bb6d3`, with the older Phase 7 captures available for comparable 360 and 1280 px states. The board labels absent variants. Screenshots stay under the worktree's ignored artifact directory.

CSS approximates diffusion and edge definition. The browser and OS render native window chrome, password and passkey prompts, file pickers and Firefox's select fallback. Signed browser installs, native platform rendering and manual assistive technology acceptance remain release checks.

## Run AL owner review

[AK → AL comparison board](../../../extension/test/artifacts/phase07/al/index.html) · [AL gallery captures](../../../extension/test/artifacts/phase07/al/after/gallery) · [Symbol and layout spec](../../../docs/design/apple-spec.md#owner-window-and-symbols)

- Rows, provider marks and alerts put their symbols directly on the surface. The shared semantic map gives distinct glyphs to the sidebar, toolbar and Settings commands. The health heart and delete symbol retain their semantic colours.
- The sidebar uses a rounded tint fill and shows an outline only on keyboard focus. The language menu uses a checkmark for the saved choice. Only the hovered or keyboard-active choice gets the menu tint. The board captures pointer-open and keyboard-active menu states separately.
- Section headings sit above the rounded groups. The shared row anatomy aligns the leading symbols and text, and inset dividers start at the text. The redundant counts are gone.
- Suggestions and Chat access open native sheets with one primary action. The fixtures verify completion after reset and withdrawal, including the removal of provider scripts. The existing proof requirements still apply.
- Memory rows show the stored title once. Category and privacy appear on a secondary line. Private-only entries show the privacy label once. Search still matches the previous short labels, and the detail keeps the full entry.
- The toolbar title aligns with the pane and Lock stays at the trailing edge. Lists use 1,008 px at 1,280 px and 1,168 px at 1,440 px. Settings caps at a derived 768 px. The design gate checks these relationships against shared tokens.

The expanded design gate checks for symbol backings and mismatched or repeated command glyphs, sidebar and menu selection, group headings and row anatomy, divider alignment, memory metadata, sheet action count, and toolbar and pane geometry. The gallery injects a token-coloured symbol backing and confirms the gate rejects it.

### Commands and results

Run from the repository root with `TMPDIR=/home/roux/.cache/bleib-codex-tmp` and `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright`. Offline production fixtures used Node 24.22.2, Chromium 159.0.8154.6 and Firefox 159.0.

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 33 unit tests. |
| `npm --prefix extension run typecheck` | Passed. |
| `npm --prefix extension run test:design` | 40 desktop design checks and 60 axe and reflow checks. |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 192 desktop design checks and 197 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 192 desktop design checks and 197 axe scans. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 176 desktop design checks and 256 axe scans. |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world session check, 28 provider-surface checks, 16 desktop design checks and 34 axe scans. |
| `npm --prefix extension run test:owner` | 51 cases, 136 desktop design checks and 206 axe scans. |
| `npm --prefix wallet run test:browser` | 6 renderer workflows, 92 desktop design checks and 138 axe scans. |
| `npm --prefix wallet run typecheck` and `npm --prefix wallet run lint` | Passed. |
| `cd wallet && ./node_modules/.bin/vitest run --testTimeout=15000 --maxWorkers=4` | 171 tests in 18 files. |

Across the verified suites AL passed 844 desktop design checks and 1,088 axe scans with zero violations.

The 4× CPU-throttled vault run measured 380 ms for first run and 207 ms for the composer card. Added idle memory was 102.3 MiB with the worker running and 7.4 MiB after suspension. Both memory gates passed. The median throttled Argon2id measurement was 599 ms.

The board reads the frozen AK captures as Before and the AL captures as After. English and German are available in light and dark at 1280 × 800 and 1440 × 900, with 360 px reflow captures. The new sheet states and keyboard menu highlight have no separate AK equivalent. Use `node extension/test/design-board.mjs extension/test/artifacts/phase07/al extension/test/artifacts/phase07/ak/after` to regenerate the local index.

## Run AM memory rows

The shared list removes matching group metadata from the secondary line. Grouped memories show only additional details, and ungrouped search results show the kind. The gallery injects a repeated heading beside existing metadata and verifies that the design check rejects it. Chromium owner fixtures verify the grouped, search and clear-search states in English and German.

[AL baseline](../../../extension/test/artifacts/phase07/al/after/extension/owner/en-US-light-memories-1280.png) · [AM grouped list](../../../extension/test/artifacts/phase07/am/after/extension/owner/en-US-light-memories-1280.png) · [AM search results](../../../extension/test/artifacts/phase07/am/after/extension/owner/en-US-light-memory-search-1280.png)

The [owner captures](../../../extension/test/artifacts/phase07/am/after/extension/owner) include English and German in light and dark at 1280 × 800 and 1440 × 900, with 360 px reflow captures. The [desktop renderer captures](../../../extension/test/artifacts/phase07/am/after/desktop) use the same row component.

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 33 unit tests. |
| `npm --prefix extension run typecheck` | Passed. |
| `npm --prefix extension run test:design` | 40 desktop design checks and 60 axe and reflow checks. |
| `npm --prefix extension run test:owner` | 51 cases, 136 desktop design checks and 206 axe scans. |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 196 desktop design checks and 203 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 196 desktop design checks and 203 axe scans. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 184 desktop design checks and 268 axe scans on the isolated rerun after a provider-fixture timeout. |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world session check, 28 provider-surface checks, 16 desktop design checks and 34 axe scans. |
| `npm --prefix wallet run test:browser` | 6 desktop renderer workflows, 92 desktop design checks and 138 axe scans. |

Across these suites, 860 desktop design checks passed and 1,112 axe scans reported zero violations. The vault run measured 466 ms for first run and 207 ms for the composer card. Added idle memory was 113.7 MiB while the worker was running and 15.1 MiB after suspension.

## Run AN button parity

The shared push button uses the approved site capsule, 44 px minimum, 10 × 20 px padding, 8 px gap and 15 px medium label. The secondary uses the site’s 12 px blur and the accessibility fallback. Hover changes colour, and pressing dims to 0.8 without moving the geometry. Navigation, inset lists and menu rows follow their documented patterns. Recovery buttons can wrap in order at narrow widths.

The design check verifies the button tokens and measures 14 px icons against the midpoint of the label’s cap-height and x-height centres, within 0.5 CSS px. It also measures the glyph gap and centres icon-only remove buttons in their target. The gallery rejects a shifted chevron and checks hover and pressed geometry. The site comparison used the checked-out `site/src/styles/global.css` from `8182907` and matched 24 pairs across 12 computed properties. It renders the same Add, Always add and Undo labels in both sets of styles. The production fixtures show the actual provider cards and toasts.

The [AN board](../../../extension/test/artifacts/phase07/an/index.html#button-comparison) pairs the site and product button crops and compares the AM and AN screens. It includes setup, the open Other Options menu, sheets, alerts, Settings, popup and all three provider cards and toasts at 1280 × 800 and 1440 × 900, in both appearances and languages. The 360 px captures document reflow. Rebuild the crops and index after `test:design` with the following commands.

```sh
node extension/test/button-reference.mjs /home/roux/Documents/bleib/site extension/test/artifacts/phase07/an/after/buttons
node extension/test/design-board.mjs extension/test/artifacts/phase07/an extension/test/artifacts/phase07/am/after
```

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 33 unit tests. |
| `npm --prefix extension run typecheck`, `npm --prefix wallet run typecheck` and `npm --prefix wallet run lint` | Passed. |
| `cd wallet && ./node_modules/.bin/vitest run --testTimeout=15000 --maxWorkers=4` | 171 tests in 18 files. |
| `npm --prefix extension run test:design` | 40 desktop design checks and 60 axe and reflow checks. |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 196 desktop design checks and 203 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 196 desktop design checks and 203 axe scans. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 184 desktop design checks and 268 axe scans. |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world session check, 28 provider-surface checks, 16 desktop design checks and 34 axe scans. |
| `npm --prefix wallet run test:browser` | 6 desktop renderer workflows, 92 desktop design checks and 138 axe scans. |
| `npm --prefix extension run test:owner` | 51 cases, 144 desktop design checks and 218 axe scans. |
| `npm --prefix extension run test:model` | 1 owner setup workflow and 51 score categories. The repeat warmed in 1.87 s, within the 2.5 s optional model budget. |

Across these suites, 868 desktop design checks passed and 1,124 axe scans reported zero violations. The low-end run measured 402 ms for first run and 201 ms for the composer card. Added idle memory was 139.5 MiB with the worker running and 21.3 MiB after suspension. All three production budgets passed.

## Run AO · Your bleib

The [design spec](../../../docs/design/apple-spec.md#run-ao--your-bleib) records the Apple Passwords and Bitwarden research. The [AO board](../../../extension/test/artifacts/phase07/ao/index.html) compares the frozen AN captures, AO and Apple's public support image. The Bitwarden desktop and web references are also included. The reference images and 124 verified AO frames are local artifacts. The board uses the AN full list as its labeled comparison where the AO state is new.

The shared list uses a 352 px desktop column beside the detail pane. The design check rejects wider columns, desktop disclosure chevrons, repeated category metadata and controls that bypass the shared pill or menu. The gallery deliberately breaks the column width to exercise that rule. The narrow capture shows the list-to-detail transition. The shared menu gives the context sharing submenu an in-place second level with Right and Left keyboard navigation.

New memories use the bundled capture classifier to pre-fill category and privacy, and the search uses the local picker plus immediate lexical and topic matches. The review engine preserves the existing chat-save and dated-import history and Undo behaviour. It offers decisions for coexisting active entries and limits safe batch merge to matching, everyday details without manual sharing choices. The sharing tests verify that a pending automatic offer stops after Ask, without a release or receipt. A separate test verifies stale review plans and restores both entries with Undo.

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 33 unit tests. |
| Extension and wallet `typecheck`, wallet `lint` | Passed. |
| `cd wallet && ./node_modules/.bin/vitest run --testTimeout=15000 --maxWorkers=4` | 176 tests in 19 files. |
| `npm --prefix extension run test:design` | 40 desktop checks and 60 axe and reflow checks. |
| `npm --prefix extension run test:browser -- en-US` | 42 flows, 240 desktop design checks and 253 axe scans. |
| `npm --prefix extension run test:browser -- de-DE` | 41 flows, 240 desktop design checks and 253 axe scans. |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world session check, 28 provider checks, 16 desktop design checks and 34 axe scans. |
| `npm --prefix extension run test:owner` | 51 cases, 144 desktop design checks and 218 axe scans. |
| `npm --prefix wallet run test:browser` | 6 renderer workflows, 92 desktop design checks and 138 axe scans. |
| `npm --prefix extension run test:model` | 1 setup workflow, 51 score categories, 1.86 s warm-up within the optional 2.5 s budget. |

772 desktop design checks passed. The 956 axe scans found zero violations. The low-end run measured 453 ms for first run, 203 ms for the composer card, and 118.9 MiB added idle memory while the worker was active, falling to 16.0 MiB after suspension.

Generate the local index with `node extension/test/design-board.mjs extension/test/artifacts/phase07/ao extension/test/artifacts/phase07/an/after`.

## Run AP · Import tour

The local board is at [phase07/ap/index.html](../../../extension/test/artifacts/phase07/ap/index.html). The [AP run notes](../../../docs/design/ap-onboarding.md) list the action counts, fixture coverage, design and accessibility results, and low-end measurements.

## Run AS review verification

The [AS board](../../../extension/test/artifacts/phase07/as/index.html) pairs the fixed Chrome screens with the AP and AQ captures. The [Chrome captures](../../../extension/test/artifacts/phase07/as/chrome/) cover English and German, light and dark, and 1280 and 1440 px desktop viewports. The toolbar popup is also captured at its native 344 px width. The [visual review sheets](../../../extension/test/artifacts/phase07/as/chrome-review/index.html) index the captures reviewed by eye.

The shared bounds check exercises token-sized SVGs, native popup bounds and unblurred action rows. Its negative fixture blows up the search glyph. Chrome checks the exact category set, pointer and keyboard scrolling, both duplicate suggestions, the compact per-AI menu and the actual localized `chrome://extensions` description. The import fixtures check the grouped sheet, the single primary plus More, Food classification, sensitive defaults and the explicit clipboard action. Headed Chrome also exercised the real clipboard permission prompt and immediate release. The [provider import boundary](../../../docs/provider-import-boundaries.md) documents the person's Copy action and the reason for the handoff.

| Command | Result |
| --- | --- |
| `npm --prefix extension run test:chrome` | Chrome Stable 158.0.8127.88 exited successfully. Four native setup and popup combinations, 19 onboarding workflows, 512 axe scans, 464 desktop checks and 711 captures reviewed by eye. |
| `npm --prefix extension test` | 48 tests. |
| `npm --prefix wallet test -- --maxWorkers=2 --testTimeout=25000 --hookTimeout=25000` | 181 tests in 19 files. |
| `npm --prefix extension run test:browser -- en-US`, `-- de-DE` | 42 and 41 workflows. Each ran 253 axe scans and 240 desktop checks. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 368 axe scans and 272 desktop checks. |
| `npm --prefix extension run test:tour -- en-US`, `-- de-DE` | Eight workflows, 220 axe scans and 220 desktop checks per language. |
| `npm --prefix extension run test:firefox`, `npm --prefix extension run test:tour -- firefox` | Six vault and three onboarding workflows, 28 provider checks, one isolated-world check, 40 axe scans and 16 desktop checks. |
| `npm --prefix extension run test:owner` | 51 cases, 218 axe scans and 144 desktop checks. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe scans and 92 desktop checks. |
| `npm --prefix extension run test:design` | 48 desktop checks and 72 axe and reflow checks. |
| `npm --prefix extension run test:model` | One owner setup workflow and 51 bounded form scores. Warm-up took 1881 ms. |

The isolated 4× low-end run measured 498 ms for first run and 158 ms for the card. Idle memory was 136.36 MiB with the service worker running and 15.63 MiB after suspension. A concurrent run measured 145.60 MiB with the worker running and exceeded the existing 150,000,000-byte gate. The threshold stayed in place for the isolated rerun.

Type checking, wallet lint and the generated token documentation check passed. Axe reported zero violations.

In Chrome Stable the slowest composer card appeared in 140.5 ms and the longest insertion took 17 ms across 24 fixture combinations. Composer layout shift was zero. The popup was 344 px wide in every native combination.

## Run AT · Settings, draft warning and passkey display

The Settings overview leads to six grouped detail panes. Branded Chrome checks the Settings browser title and sidebar selection, the visible back control and browser Back, focus on entry and return, and the absence of inline disclosures. Automatic backup shows its verified status, folder name and last run while the wallet is open. The offline fixture checks a verified encrypted write, pause, a cancelled folder picker and switching automatic backup off. The locked-wallet test rejects folder status. Back Up Now and Save Recovery Kit use the existing export proof. Restore from Backup explains the existing protected restore flow in a fresh bleib profile.

The draft warning keeps Replace with placeholder and Send anyway on one row at desktop sizes in English and German, with Not a secret as a text action below. The 24 Chrome provider combinations check that the card avoids the draft and Send button, preserves focus and lets the person undo a replacement. The renderer measures layout shift, card display time and insertion time.

Each of four Chrome Stable 158.0.8127.88 profiles had one resident passkey in its virtual authenticator. All four showed zero passkeys in `chrome://password-manager/passwords`. The virtual device confirmed the extension RP ID and enrolment supplied the localized account label. The Chrome Password Manager screenshots cannot show how a passkey stored by a real platform manager would be labelled. The [passkey study](../../../docs/research/passkey-first-setup.md) records the evidence and the domain, permission and re-enrolment trade-offs. The production RP remains the extension origin.

The [AT board](../../../extension/test/artifacts/phase07/at/index.html) pairs AT and AR captures. The [Chrome captures](../../../extension/test/artifacts/phase07/at/chrome/) include both languages and appearances at 1280 and 1440 px, the native 344 px popup, and the browser's passkey list. All 787 Chrome gate captures and 62 additional German smoke captures were visually reviewed. The [review sheets](../../../extension/test/artifacts/phase07/at/chrome-review/index.html) index the images.

| Command | Result |
| --- | --- |
| `npm --prefix extension run test:chrome` | Chrome Stable 158.0.8127.88 passed four native install, passkey and popup combinations, 24 Settings checks and 19 onboarding workflows. 540 axe scans and 512 desktop design checks across the gate. |
| `npm --prefix extension test` | 48 tests. |
| `npm --prefix wallet test -- --maxWorkers=2 --testTimeout=25000 --hookTimeout=25000` | 181 tests in 19 files. |
| `npm --prefix extension run test:browser -- en-US`, `-- de-DE` | 42 and 41 workflows, 259 axe scans and 244 desktop design checks per language. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 380 axe scans and 280 desktop design checks. |
| `npm --prefix extension run test:tour -- en-US`, `-- de-DE` | Eight workflows, 220 axe scans and 220 desktop design checks per language. |
| `npm --prefix extension run test:firefox`, `npm --prefix extension run test:tour -- firefox` | Six vault and three onboarding workflows, 28 provider checks, one isolated-world check, 40 axe scans and 16 desktop design checks. |
| `npm --prefix extension run test:owner` | 51 cases, 218 axe scans and 144 desktop design checks. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe scans and 92 desktop design checks. |
| `npm --prefix extension run test:design` | 48 desktop design checks and 72 axe and reflow checks. |
| `npm --prefix extension run test:model` | One owner setup workflow and 51 score groups. Warm-up took 2.20 s. |

Extension and wallet type checking, wallet lint and generated token verification passed. The suite runs completed 2,020 desktop design checks and 2,346 axe scans with zero violations. Across the Chrome provider fixtures the slowest card appeared in 152.6 ms, the slowest insertion took 85.1 ms, the slowest popup took 31.6 ms and composer layout shift was zero.

The completed 4× low-end run measured 487 ms for first run, 159 ms for the card, 140.50 MiB of added idle memory with the worker running and 11.53 MiB after suspension. An earlier run measured 144.79 MiB with the worker running and exceeded the existing 150,000,000-byte gate. The threshold held for the isolated rerun.

## Run AU · Toolbar, category rail, import sheet and memory

Chrome checks that the provider access action is a regular popup row, opens and closes with Enter and Space, fits within the 344 px surface when expanded, and preserves the site-specific permission explanation. The memory fixture checks that the rail has every category, scrolls by horizontal wheel, hints at overflow at each edge, and brings the last pill fully into focus. Import fixtures check a single-line title for all three providers in both languages and a separate description associated with the native sheet.

On the same Linux fixture and Chromium build, archived AO (`7eff70a`) added 114.87 MiB of proportional set size (PSS) with the worker running. Archived AT (`c9ef44e`) added 144.34 MiB. The shared extension renderer was 109.21 MiB in AO and 133.61 MiB in AT. AT still added 144.69 MiB in a run that skipped the in-page Argon2 calibration. That isolates most growth to the shared renderer. The traced workload did not read the clipboard or configure a backup folder, and the provider tab was closed before measurement.

The owner UI no longer brings in the wallet command validators and unused locales. The extension packages minified code, fetches the capture classifier on first use, and can release the classifier tables when your bleib locks. Folder backup verification compares file chunks against the encrypted bytes and closes the reader after verification. Validation rules, proof parameters and permissions are the same. Unit checks guard the bundle size, delayed classifier load, a lock during a pending classifier load, and corrupt folder writes across multiple chunks.

The low-end gate runs the same setup, chat, proof, backup and export workload in three fresh browser profiles. It takes the median of three paired baseline comparisons and checks that the extension worker is active. The samples wait 7.5 seconds after the owner document closes to allow Chromium to reclaim its allocations. Screenshots and axe run the same user flow in a separate profile, and the synthetic Argon2 calibration uses its own disposable browser. The gate still uses 150,000,000 bytes.

| Original capture-heavy workload | AO | AT | AU |
| --- | ---: | ---: | ---: |
| Added idle PSS while the worker runs | 114.87 MiB | 144.34 MiB | 131.00 MiB |
| Added idle PSS after suspension | 12.03 MiB | 17.07 MiB | 14.10 MiB |

AO and AT are single archived measurements. AU is the median of 131.00, 133.34 and 127.94 MiB with the active worker. All three stayed under the byte limit. The same fixture's owner bundle went from 1,139,418 to 213,414 bytes, and its background bundle went from 1,396,119 to 485,192 bytes. [Instrumented AU samples](../../../extension/test/artifacts/phase07/au/vault/memory-stress.json).

In a matched diagnostic without screenshots or injected axe scripts, AT dropped from 128.71 MiB just after closing the document to 88.67 MiB five seconds later. AU went from 84.83 MiB to 81.55 MiB. The extension worker was present in both profiles and remained active over the rest of the sampling window.

The final low-end gate measured 88.63, 88.21 and 91.64 MiB with the worker running, for a median of **88.63 MiB**. The median after suspension was 13.43 MiB. Median first run was 250 ms, and median card display was 158 ms. [Raw gate samples](../../../extension/test/artifacts/phase07/au/vault/memory-budget.json).

| Command | Result |
| --- | --- |
| `npm --prefix extension run test:chrome` | Chrome Stable 158.0.8127.88 passed four native setup and popup combinations, 24 Settings checks and 19 onboarding workflows. 540 axe scans and 512 desktop design checks. The full confirmation run exited successfully. |
| `npm --prefix extension test` | 49 tests. |
| `npm --prefix wallet test -- --maxWorkers=2 --testTimeout=25000 --hookTimeout=25000` | 182 tests in 19 files. |
| `npm --prefix extension run test:browser -- en-US`, `-- de-DE` | 42 and 41 workflows. Each ran 259 axe scans and 244 desktop design checks. |
| `npm --prefix extension run test:browser -- owner` | 16 workflows, 380 axe scans and 280 desktop design checks. |
| `npm --prefix extension run test:tour -- en-US`, `-- de-DE` | Eight workflows, 220 axe scans and 220 desktop design checks per language. |
| `npm --prefix extension run test:firefox`, `npm --prefix extension run test:tour -- firefox` | Six vault and three onboarding workflows, 28 provider checks, one isolated-world check, 40 axe scans and 16 desktop design checks. |
| `npm --prefix extension run test:owner` | 96 case executions across the layout pass, three warmed profiles and follow-up scenarios, 218 axe scans and 144 desktop checks. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe scans and 92 desktop design checks. |
| `npm --prefix extension run test:design` | 48 desktop checks and 72 axe and reflow checks. |
| `npm --prefix extension run test:model` | One setup workflow and 51 score groups. Warm-up took 2.04 s. |

Extension and wallet type checking, wallet lint and generated token verification passed. Across the suites, 2,020 desktop design checks passed and 2,346 axe scans found zero violations. In the Chrome board run, the slowest composer card appeared in 149.5 ms and the slowest insertion took 37.1 ms across 24 combinations. Composer layout shift was zero.

The [AU board](../../../extension/test/artifacts/phase07/au/index.html) places the new screens beside AT. All 787 Chrome gate captures were reviewed by eye and indexed in the [visual review sheets](../../../extension/test/artifacts/phase07/au/chrome-review/index.html). A second run reproduced 658 captures byte for byte. The other 129 were reviewed by eye. The [founder summary](../../../docs/overnight-2026-11-26.md) links ten representative captures.

## Run AV · Site switches and Tell bleib

The shared switch matches the site’s track, knob, colours, shadow and motion. The gallery checks the off, on and disabled states, Space, visible focus and reduced motion. The side-by-side test reads the site styles and compares actual Chrome computed styles for switches, the composer and pills at 1280 and 1440, in both languages and themes. It matches all eight combinations. The existing button comparison matches 24 pairs.

Chrome Stable exercises opening Tell bleib from Add and from the in-page keyboard shortcut, focus within the sheet and back to Add, the discard confirmation from Escape and the backdrop, saving several turns, sensitive consent and Undo, and what happens when a preference replaces an earlier one. The wallet test checks that the previous text is returned to the owner flow and stays out of provider capture replies. The 360 px sheet fills the viewport and passes axe. Chrome reserves some window shortcuts at the browser level. The Add button is also available from the keyboard. [Chrome keyboard shortcut precedence](https://developer.chrome.com/docs/extensions/reference/api/commands#key-combination-requirements).

Median low-end memory added by the extension was **87.21 MiB** with the worker running and **6.63 MiB** after it suspended. The three active samples were 87.21, 86.12 and 92.09 MiB. Median first run took 465 ms and the card appeared in 198 ms. [Raw memory samples](../../../extension/test/artifacts/phase07/av/vault/memory-budget.json).

| Command | Coverage |
| --- | --- |
| `npm --prefix extension run test:chrome` | Chrome Stable 158.0.8127.88, four native locale and theme combinations, 19 onboarding workflows, 524 scoped design checks and 544 axe scans. |
| `npm --prefix extension test` and `npm --prefix wallet test -- --maxWorkers=2 --testTimeout=25000 --hookTimeout=25000` | 50 extension tests and 182 wallet tests. |
| `npm --prefix extension run test:design` | 56 desktop design checks and 84 axe and reflow checks. |
| `npm --prefix extension run test:browser -- en-US`, `-- de-DE`, `-- owner` | 42, 41 and 16 workflows. The locale runs each covered 259 axe and 244 design checks. Owner covered 380 axe and 280 design checks. |
| `npm --prefix extension run test:tour -- en-US`, `-- de-DE`, `-- firefox` | Eight onboarding workflows per Chromium language and three in Firefox. |
| `npm --prefix extension run test:firefox` | Six vault workflows, 28 provider checks, one isolated-world check and 34 axe scans. |
| `npm --prefix extension run test:owner` | 96 cases, 218 axe scans and 144 design checks, including the three-profile memory budget. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe scans and 92 design checks. |
| `npm --prefix extension run test:model` | One setup workflow and 51 score groups. The confirmation run warmed up in 1.94 s. |
| `node extension/test/site-reference.mjs /home/roux/Documents/bleib/site extension/test/artifacts/phase07/av/site-parity` | Eight computed-style comparisons by locale, theme and desktop width. |

Extension and wallet type checks and wallet lint passed. The axe scans reported zero violations.

The final Chrome gate exited successfully. Across 24 provider and desktop combinations, the slowest card appeared in 156.1 ms, the slowest insertion took 37.3 ms, and composer layout shift was zero. [Chrome timings](../../../extension/test/artifacts/phase07/av/chrome/moment-timings.json).

The [AV board](../../../extension/test/artifacts/phase07/av/index.html) includes the [site comparison](../../../extension/test/artifacts/phase07/av/site-parity/index.html) and [48 visually reviewed Chrome captures](../../../extension/test/artifacts/phase07/av/av-review/index.html) of the empty, typing, saved and sensitive sheet states and the on and off switches. The per-component sources and live-card differences are recorded in the [design spec](../../../docs/design/apple-spec.md#run-av--site-controls-and-tell-bleib).
