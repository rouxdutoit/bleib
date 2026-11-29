# Bundled suggestions classifier

The two 418,200-byte quantized linear heads come from Run V’s hashed-subword benchmark on `spike-model-v` at `4e7a8cc`. The training procedure and synthetic inputs are in `spikes/local-model/q2`. The browser sampler and exported training scripts are in `spikes/local-model/v`. The row order is fixed by `q2/slots.tsv` and `wallet/src/slots.ts`. The packaged loader verifies each table’s SHA-256 and uses the original 8,192 hash buckets and ties-to-even input quantization.

The save head assigns candidate categories. The request head ranks categories for suggestions. The wallet rechecks the current entry, privacy, audience and consent before any disclosure. The heads carry no weights for automatic-release authorization.
