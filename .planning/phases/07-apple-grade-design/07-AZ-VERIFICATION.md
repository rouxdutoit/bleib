# Run AZ · Granite suggestions

The optional Chrome package uses the 12-layer int8 Granite 97M A bundle pinned at `aaaada9618297bc73f4b995011379138e0370cf9`. All 19 checksum entries matched after direct download of the three LFS objects. The encoder uses 96 tokens and the `all` graph optimization profile. Granite’s sealed 0.82 and 0.94 floors qualify picks for reviewed suggestions. The default package uses the built-in hashed picker and task rules.

## Chrome measurements

Offline Chrome Stable 158.0.8127.88 on Linux completed the final fresh Settings opt-in in **3.61 s**, including runtime load and first inference. The browser’s sampled proportional set size peaked at **892.7 MiB** across Chrome processes, **570.8 MiB** above its median immediately before opt-in. An earlier passing run took 2.87 s and added 519.0 MiB at peak. The Settings estimate rounds the observed variation to about three seconds and 600 MB of extra memory. The test samples Chrome's Linux PSS approximately every 30 ms plus collection time.

The smoke passed 8 Node test results, including its parent and seven subtests. It includes 12 scoped axe scans, English and German, light and dark, 360/1280/1440 px, keyboard, 200% zoom, reduced motion, and forced colors. It covered both heads, off, low device memory, a missing worker, the four-second startup cutoff, idle release and lock release.

The optional package with Granite off passed 22 low-end cases in three fresh Chrome for Testing 159.0.8154.6 profiles. At 4× CPU throttling the median first run took **388 ms** and the chat card took **187 ms**. Median added idle PSS was **101.0 MiB** with the service worker active and **18.7 MiB** after suspension. The fixture verified the switch preference and the absence of a running Granite worker in each profile. The focused command exercises the startup, chat and memory budgets independently of the full owner suite, which stopped at its baseline Settings navigation fixture.

## Score checks

Ten token sequences matched exactly. Minimum and mean embedding cosine similarity were **0.94284** and **0.96618** against IBM's full-precision reference, matching the sealed summary. The test reconstructs the reference using the pinned IBM checkpoint, the ten prompts from the training harness, its CLS pooling and L2 normalization. It also exercises the 96-token cap separately. [IBM checkpoint](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/tree/835ad14087e140460703cf0fae09f97d469d65c2) · [Reference procedure](https://github.com/rouxdutoit/bleib/blob/d6af4fa4be88075ea9febdab76259c034669d1c4/spikes/local-model/af/reference.py)

The sealed model by itself scored all six website demos. It selected Product designer in the English cover-letter case and abstained on the other five. That is one of twelve labelled relevant details and zero exact two-detail results. With Granite enabled, the existing wallet rules returned the expected pairs for the English Lisbon prompt and for both dinner prompts. Four additional raw picker cases covered an eligible request, blank input and English and German abstention.

## Package and other checks

| Package | ZIP bytes | Unpacked bytes |
| --- | ---: | ---: |
| Standard Chrome | 919,110 | 2,190,329 |
| Standard Firefox | 917,641 | 2,186,865 |
| Optional Chrome | 78,712,353 | 140,705,508 |

The optional Chrome ZIP includes the encoder, tokenizer, both heads, local WASM runtime, IBM attribution and the licences. SHA-256 confirms the same content script in both Chrome variants. The legacy `BLEIB_MINILM=1` selector built the Granite variant for transition.

Wallet tests passed 184/184. Wallet lint and both type checks passed. Extension unit tests passed 49/50. The existing generated design-token check fails on the stale `--symbol-size` reference at base `58f62a6`.
