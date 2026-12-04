# Phase 5 · Run W verification

> **Note, 4 December 2026:** these tests describe the recorded run. For current browser first-share and Always Add acceptance, see [founder decision 9](../../PROJECT.md#key-decisions) and the [release checklist](../../../docs/release-checklist.md). The recorded inputs and results are unchanged.

The founder reversed “Automatic off at launch” on 26 November 2026. The ordinary first-share card offers **Always add for {AI}**, **Just this once** and **Not now**. Each AI needs its own choice. The primary action turns yellow with a drawn tick and reads **Always on**. The owner can switch Automatic off and choose up to four everyday memories to always add.

| Change | Implementation and checks |
| --- | --- |
| Automatic and the About me chip | `bf006cb`, `2460618`. Automatic picks require an active per-AI decision and a committed receipt before the browser receives the wording. An explicit browser preview can still use a one-time approval when that AI has Automatic enabled (`3ef55c3`). The wallet revalidates versions, private kinds, rules and the Automatic decision when it releases the selection. The extension rechecks the live draft and browser permission before adding it. Removing a suggestion or the chip records feedback locally. A later manual addition joins the same About me line and receives its own receipt. |
| Chat cards, shortcut and owner alert | `bf006cb`, `2460618`. Share and save questions use the website’s secondary label colour beside the bleib mark. This keeps the question readable at compact widths and leaves the action as the first visual emphasis. Completion stays in the pressed button. The temporary card gives way to the composer’s removable chip. The shortcut defaults to **Alt+Shift+U** and follows the browser’s assignment in the tooltip and accessible key hint. Both locales use a centred owner alert with the destination, kind and exact wording in its disclosure. The compact first-share regression checks that the German question and longer button do not overlap (`daedfae`). |
| Local import and review | `a9ee499`, `30ca968`. The owner gets a summary, with automatic everyday keeps and one Undo. Sensitive and uncertain details wait in one list with Keep all, Remove all and individual removal. Import keeps the newest reliably dated fact in recognized single-value groups. Exact duplicates count toward the merged total. Superseded text stays in encrypted history and backups. Undo is available for ten minutes while the bleib is unlocked. Tied dates or a group with no reliable timestamp sends competing facts to review. Imported sensitive details become owner-only when kept. |
| Offline import fixture | The fixture contains 303 ChatGPT-style messages in English and German, including attributed user statements, AI replies, transient remarks, dates, duplicates and stale facts. Tests also cover Claude and Gemini JSON, ZIP and HTML shapes. |

## Picker at scale

Both runs use the same 152 held-out bilingual drafts and the shipped picker at the same floors, 0.44 for the first suggestion and 0.98 for the second. This measurement includes the browser’s factual, privacy and rendering checks. It counts the annotated memories by entry ID. The 0.98 automatic row applies that floor at both ranks to eligible everyday picks, before a grant or owner-selected details. The spike’s 0.64/0.98 automatic candidate had 85.7% precision on its test set. These small synthetic counts establish regression coverage. Widening still requires independently labelled evidence per need and language.

| Active memories | Correct / wrong suggestions | Precision | Recall | Eligible 0.98 picks correct / wrong |
| --- | --- | --- | --- | --- |
| 40 | 21 / 0 | 100% | 17.5% | 3 / 0 |
| 317 after import | 19 / 0 | 100% | 15.8% | 2 / 0 |

The large wallet retained 7 everyday memories and 270 memories kept through explicit review. bleib merged 13 duplicates or older facts. New memories that occupy the same slot as a current one can leave the slot ambiguous, causing the picker to abstain and lowering recall.

## Commands and results

| Exact command | Result |
| --- | --- |
| `npm --prefix extension test` | 26 extension tests passed. |
| `npm exec --offline --yes --package=node@20.0.0 -- node --test extension/test/unit.mjs` | 26 extension tests passed on Node 20.0.0. |
| `cd wallet && npx --no-install vitest run --maxWorkers=2 --testTimeout=30000 --disableConsoleIntercept` | 170 wallet tests passed in 18 files. |
| `cd wallet && npx --no-install vitest run test/provider-import.test.ts test/browser-suggestions.test.ts test/backup-records.test.ts --maxWorkers=1 --testTimeout=20000 --disableConsoleIntercept` | The focused run passed 14 tests and printed the 40- and 317-memory measurements. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node wallet/test/browser/phase3.mjs` | 4 desktop renderer workflows and 48 axe audits, zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright BLEIB_ARTIFACTS=/tmp/bleib-run-w/verified npm --prefix extension run test:browser` | Chromium reported 81 flows and 170 axe scans. Firefox reported 34 axe scans. Zero axe violations. The wrapper received SIGTERM during teardown after both results. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright BLEIB_ARTIFACTS=/tmp/bleib-run-w/final-automatic node extension/test/browser.mjs automatic` | 18 Chromium flows and 16 axe scans passed on the final compact layout. The command exited cleanly. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node extension/test/browser.mjs firefox` | 34 Firefox axe scans passed. The command exited cleanly. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node extension/test/site-comparison.mjs /home/roux/Documents/bleib/site/dist /tmp/bleib-run-w/verified` | Four boards with seven pairs each, using the locally built website. |
| `npm --prefix wallet run lint && npm --prefix wallet run typecheck && npm --prefix extension run typecheck && git diff --check` | Passed. |

## Screenshots and comparison boards

Commits `2c2b2b5` and `bc10169` contain 84 fixture screenshots and four comparison boards. It includes the first-share question, Always on, the removable composer chip and import summary in both languages. The owner and chat states cover light and dark themes.

| Language | Light | Dark |
| --- | --- | --- |
| English | [Light comparison](../../../extension/test/artifacts/compare/en-US-light.png) | [Dark comparison](../../../extension/test/artifacts/compare/en-US-dark.png) |
| Deutsch | [Heller Vergleich](../../../extension/test/artifacts/compare/de-DE-light.png) | [Dunkler Vergleich](../../../extension/test/artifacts/compare/de-DE-dark.png) |

The [individual screenshots](../../../extension/test/artifacts/) use synthetic data. The comparison boards show the website’s current demo states beside the product’s cards.

## Deferred

Phase 5 step 3 will replace fresh passphrase confirmation with a one-touch approval. Dedicated-account provider exports and native browser shortcut delivery on supported desktops still need platform acceptance. Offline fixture tests use the extension’s browser-command message on the trusted channel because Playwright dispatches keystrokes to the page. Signed distribution, stock Firefox’s native host path and recovery on physical devices remain open. Phase 6 owns the browser-only wallet.
