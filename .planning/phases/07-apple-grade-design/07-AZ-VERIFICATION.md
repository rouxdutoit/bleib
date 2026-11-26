# Run AZ · Granite suggestions

The optional Chrome package uses the 12-layer int8 Granite 97M A bundle pinned at `aaaada9618297bc73f4b995011379138e0370cf9`. All 19 checksum entries matched after direct download of the three LFS objects. The encoder uses 96 tokens and the `all` graph optimization profile. Granite’s sealed 0.82 and 0.94 floors qualify picks for reviewed suggestions. The default package uses the built-in hashed picker and task rules.

## Chrome measurements

Offline Chrome Stable 158.0.8127.88 on Linux completed a fresh Settings opt-in in **2.87 s**, including runtime load and first inference. The browser’s sampled proportional set size peaked at **895.3 MiB** across Chrome processes, **519.0 MiB** above its median immediately before opt-in. A separate sample added 569.8 MiB at peak. The Settings estimate rounds the observed variation to about three seconds and 600 MB of extra memory. The test samples Chrome's Linux PSS approximately every 30 ms plus collection time.

The smoke passed 8 Node test results, including its parent and seven subtests. It includes 12 scoped axe scans, English and German, light and dark, 360/1280/1440 px, keyboard, 200% zoom, reduced motion, and forced colors. It covered both heads, off, low device memory, a missing worker, the four-second startup cutoff, idle release and lock release.

## Score checks

Ten token sequences matched exactly. Minimum and mean embedding cosine similarity were **0.94284** and **0.96618** against IBM's full-precision reference, matching the sealed summary. The test reconstructs the reference using the pinned IBM checkpoint, the ten prompts from the training harness, its CLS pooling and L2 normalization. It also exercises the 96-token cap separately. [IBM checkpoint](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/tree/835ad14087e140460703cf0fae09f97d469d65c2) · [Reference procedure](https://github.com/rouxdutoit/bleib/blob/d6af4fa4be88075ea9febdab76259c034669d1c4/spikes/local-model/af/reference.py)

The sealed model by itself scored all six website demos. It selected Product designer in the English cover-letter case and abstained on the other five. That is one of twelve labelled relevant details and zero exact two-detail results. With Granite enabled, the existing wallet rules returned the expected pairs for the English Lisbon prompt and for both dinner prompts. Four additional raw picker cases covered an eligible request, blank input and English and German abstention.

## Package and other checks

The standard Chrome ZIP is about **0.92 MB**, the standard Firefox ZIP about **0.92 MB**, and the optional Chrome ZIP about **78.7 MB**. The optional Chrome ZIP includes the encoder, tokenizer, both heads, local WASM runtime, IBM attribution and the licences. The legacy `BLEIB_MINILM=1` selector built the same Granite package for transition.

Wallet tests passed 184/184. Wallet lint and both type checks passed. Extension unit tests passed 49/50. The generated design-token reference has two stale entries at base `58f62a6`, which cause the existing token check to fail.
