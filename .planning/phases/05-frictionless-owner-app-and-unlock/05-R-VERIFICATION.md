# Phase 05 · Run R · Suggest first

> **Note, 4 December 2026:** these tests describe the recorded run. For current browser first-share and Always Add acceptance, see [founder decision 9](../../PROJECT.md#key-decisions) and the [release checklist](../../../docs/release-checklist.md). The recorded inputs and results are unchanged.

Implementation commit `c57b530` on `extension`.

## What changed

- The wallet loads local MiniLM int8 weights on demand. The keyword picker covers a cold or failed model. In a new chat, bleib offers up to two removable details, shows the exact ordinary text and names the kinds that stay private.
- Templates assign slots before the model. Older active memories are migrated in batches without changing their original content versions. Unclassified memories stay available to the owner. Slot labels appear in the owner app. The explicit capture replacement rules run independently.
- A protected pill shows its kind and asks first. The approval in the owner app binds to the selected memories, versions, provider and draft. First use needs approval. Protected details need approval each time. Release rechecks eligibility and writes the encrypted receipt before returning text to the extension.
- The encrypted journal stores counts of the person's Add, remove and Not now choices by slot and score range. Rule and fallback choices have their own counts. An estimate with a Beta(1, 2) prior needs at least 17 accepted choices without a decline to reach 90%. The wallet recalculates the score threshold from those choices. Every pill has to qualify before an offer can be added quietly. Settings can reset the counts, which also compacts the journal. Undo removes an automatic addition from the draft.
- A closed rule covers the Lisbon weekend and dinner examples. Every stored statement still passes through the existing factual renderer, rules and approval checks before release.

## Held-out accuracy

The offline regression runs both MiniLM heads on the spike's original, transfer and hero fixtures. On the 152 original held-out drafts the picker equalled the spike with 72 correct and 17 wrong picks out of 120 expected. That is 80.9% precision, 60.0% recall and 68.9% F1. It matched the spike's English and German counts individually. On the 32 transfer drafts it matched 16 correct and two wrong picks out of 24 expected, with 88.9% precision and 66.7% recall. The save classifier met the spike's 53 of 60 correctly classified memories and kept the two unknown examples unclassified. These measurements are for relevance before release policy.

The tests fail when the picker tries a JavaScript network API. A separate Linux trace of the packaged Node binary loaded both heads and ran draft and save inference with zero network syscalls. bleib still abstains on weak matches, including the spike's generic cover-letter example.

## Linux package

`npm_config_offline=true npm_config_audit=false npm_config_fund=false npm run build:desktop --prefix wallet` built the amd64 package at `extension/dist/desktop/bleib-wallet.deb`. The archive measured **125,485,474 bytes (119.67 MiB)** and contained **289,590,975 bytes (276.18 MiB)** of regular files. The build verifies the input asset hashes before copying them. See [the redistribution notices](../../../wallet/picker/NOTICE).

The trace used the Node binary and compiled module from the Debian staging directory.

```sh
resources="$PWD/extension/dist/desktop/package/opt/bleib/resources"
strace -f -qq -e trace=network -o /tmp/bleib-r-picker-network.log "$resources/node" --input-type=module -e 'const {openMiniLM}=await import(process.argv[1]); const picker=await openMiniLM(); try { const needs=await picker.needs("Plan a flight", "en"); if(needs[0]?.slot!=="travel.seat" || !await picker.memory?.("I prefer aisle seats")) process.exitCode=1; console.log(needs[0]); } finally {await picker.close();}' "$resources/dist/minilm.js"
test ! -s /tmp/bleib-r-picker-network.log
```

## Checks

| Command | Result |
| --- | --- |
| `node wallet/node_modules/vitest/vitest.mjs run --root wallet --maxWorkers=2 --testTimeout=20000` | Node 24.22.2, 164 tests passed in 17 files. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2 --testTimeout=20000` | Node 20.0.0, 164 tests passed in 17 files. Node emitted its experimental X25519 warning. |
| `npm run typecheck --prefix wallet && npm run lint --prefix wallet && npm run typecheck --prefix extension && node --test extension/test/unit.mjs` | Type checks and lint passed. All 20 extension unit tests passed. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright BLEIB_ARTIFACTS=/tmp/bleib-r-artifacts node extension/test/browser.mjs` | 70 Chromium flows and 189 Chromium axe scans passed. Firefox passed its pre-consent and post-consent fixtures with 46 axe scans. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node wallet/test/browser/phase3.mjs` | Four desktop renderer workflows and 48 axe audits passed. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright BLEIB_ARTIFACTS=/tmp/bleib-r-owner-artifacts node extension/test/browser.mjs owner` | 17 Chromium owner flows and 73 axe scans passed. |

The standalone owner check ran from a clean archive of the implementation commit. The Vitest commands used a longer timeout for the native-framing test during parallel runs.

## Pop-up screenshots

| Language | Light | Dark |
| --- | --- | --- |
| English | [Offer](../../../extension/test/artifacts/en-US-light-share-offer.png) · [Added](../../../extension/test/artifacts/en-US-light-added.png) | [Offer](../../../extension/test/artifacts/en-US-dark-share-offer.png) · [Added](../../../extension/test/artifacts/en-US-dark-added.png) |
| Deutsch | [Vorschlag](../../../extension/test/artifacts/de-DE-light-share-offer.png) · [Hinzugefügt](../../../extension/test/artifacts/de-DE-light-added.png) | [Vorschlag](../../../extension/test/artifacts/de-DE-dark-share-offer.png) · [Hinzugefügt](../../../extension/test/artifacts/de-DE-dark-added.png) |
