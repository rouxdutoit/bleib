# Phase 5 · Run U verification

> **Note, 4 December 2026:** these tests describe the recorded run. For current browser first-share and Always Add acceptance, see [founder decision 9](../../PROJECT.md#key-decisions) and the [release checklist](../../../docs/release-checklist.md). The recorded inputs and results are unchanged.

The founder changed the launch Automatic and import decisions in [Run W](05-W-VERIFICATION.md).

The work is on `refs/heads/extension`. The linked worktree’s index and HEAD locks were read-only, so commits used a temporary index and updated the branch ref through the shared Git directory.

| Item | Implementation | Verification |
| --- | --- | --- |
| 1. Website pills and buttons | `ee338fe`, `a911653`, `4a45160`, `165d070` | Chromium checks the wrapping pill row, 26 px pill height, website type metrics, stable Add and Save button bounds, completion labels, focus and tick. Playwright checks compact targets against the 24 × 24 px minimum. The owner approval has the story alert’s 44 px action and 16 px tick. |
| 2. Import from exports | `b2ca535`, `cd8593c` | ZIP, JSON and inert HTML fixtures cover all three providers. Tests cover user-role filtering, incomplete JSON, archive paths and checksums, expansion bounds, duplicate import, Review-only storage, open-file routing and blocked network requests. Chromium checks attributed Review followed by Keep and the Memory guide in EN and DE. Firefox checks the three Memory guides. |
| 3. Private categories | `6b03a37` | The wallet’s suggestion response test asserts the exact generic lock pill and absence of private kind names and text. Chromium checks the generic line. The owner app still shows the exact kind and text for approval. Existing tests cover receipt failure and consent withdrawal during release. |
| 4. Automatic off | `61573df` | Tests cover launch against old per-AI opt-ins and 1,000 recorded Adds, a rejected automatic release, strict confidence bounds and separation by need and language. Chromium verifies manual Add with provider Memory off on all three fixtures. |
| 5. Extension-first plan | `e9dc999` | Documentation checks link to Phase 6 and trace the pilot, paid sync, phone and connector in sequence. Phase 6 includes fresh-profile recovery, storage and worker failure, and recipient changes. |
| 6. Bilingual pilot kit | `96372f3`, `aa133ff`, `d59b9a2` | The kit check covers five tasks and weeks 1, 2 and 4 in each language, 20 coded rows and both pilot thresholds. See [the pilot kit](../../../docs/pilot/). |

`e65f363`, `d614acf`, `7787008`, `385d122`, `1d465a8` and `7a00389` record the integrated browser assertions and the website comparison tool.

## Website comparison

The left column comes from the locally built website’s actual Astro markup and CSS. The right column shows the offline extension and owner fixtures. Each board has seven pairs covering Share, Add, quiet save, Save, and Allow Once. The earlier share screenshots had full-size removable controls and stacked pills at 360 px. The new removable pills fit on one row at that width. The owner alert uses a label-colour primary action and shows the actual disclosure and passphrase field. The live About me chip fits on one line while its exact draft text remains expandable.

| Language | Light | Dark |
| --- | --- | --- |
| English | [Light comparison](../../../extension/test/artifacts/compare/en-US-light.png) | [Dark comparison](../../../extension/test/artifacts/compare/en-US-dark.png) |
| German | [Heller Vergleich](../../../extension/test/artifacts/compare/de-DE-light.png) | [Dunkler Vergleich](../../../extension/test/artifacts/compare/de-DE-dark.png) |

Commit `779306a` contains the 76 captures and four comparison boards. The [individual screenshots](../../../extension/test/artifacts/) include the popup, all chat states, the Memory guide and the owner app at desktop and mobile widths. Every capture uses synthetic data.

## Commands and results

| Exact command | Result |
| --- | --- |
| `npm --prefix extension test` and `node --test extension/test/unit.mjs` | 25 unit tests passed in each invocation. |
| `cd wallet && npx --no-install vitest run --maxWorkers=2` | Node 24.22.2. 165 tests passed in 17 files. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=1 --testTimeout=20000` | Node 20.0.0. 165 tests passed in 17 files on the sequential rerun. An earlier two-worker run hit a local port collision. |
| `npm exec --offline --yes --package=node@20.0.0 -- node --test extension/test/unit.mjs` | 25 tests passed. The fixture uses Node’s inflater on early Node 20, before that runtime added raw deflate to DecompressionStream. |
| `npm --prefix wallet run lint && npm --prefix wallet run typecheck && npm --prefix extension run typecheck` | All three checks passed. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | 4 desktop renderer workflows, 48 axe scans and zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright BLEIB_ARTIFACTS=/tmp/bleib-run-u/verified-screens npm run test:browser --prefix extension` | 73 Chromium end-to-end flows, 172 Chromium axe scans and 34 Firefox axe scans. Zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node extension/test/site-comparison.mjs /home/roux/Documents/bleib/site/dist /tmp/bleib-run-u/verified-screens` | Four boards with seven comparison pairs each. The run regenerated 76 individual screenshots. |
| `git diff --check fe5b51f..HEAD` | Passed. |

Six documentation assertions checked phase order and the matching Phase 6 folder, the 20 coded rows, both thresholds, five tasks in each language and interviews in weeks 1, 2 and 4. Five Material Symbols paths and the bundled Inter font matched the website assets byte for byte.

## Import limits and handoff

bleib streams selected ZIP entries and conversation JSON records. Each HTML or saved-memory JSON document is decoded within a 24 MiB cap. ZIPs are capped at 512 MiB, with up to 64 MiB of selected expanded content. The maximum review batch is 100 details and about 120 KiB. Kept imports stay owner-only until the owner changes that setting on the entry. For unknown or oversized exports, choose a supported extracted file or use paste. Chat extraction uses attributable human text in recognized layouts, with a conservative preference filter. The file guide links to the providers’ documented export flows. [ChatGPT export](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data), [Claude export](https://support.claude.com/en/articles/9450526-export-your-claude-data), [Gemini Takeout](https://support.google.com/gemini/answer/16920332).

Dedicated-account qualification is open for signed-in export variants and localized archive layouts. The scheduled watcher in `.github/` is outside Run U’s file scope and still expects the retired Memory entry adapter. Update that check to use the recognized Memory switches before its next provider run. Signed distribution, stock Firefox’s native-host path and fresh-profile recovery on physical devices remain open. The extension-only wallet is Phase 6.
