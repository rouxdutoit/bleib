# Store artwork

Use the five 1280 × 800 PNGs in order for [English](en/) and [German](de/). The [small tile](promo-small-440x280.png) is 440 × 280 and the [large tile](promo-large-1400x560.png) is 1400 × 560. Both use the outlined ink lockup on bleib yellow. Edge’s separate [300 px logo](../edge/logo-300.png) uses the mark on its own.

| File | What it shows |
| --- | --- |
| `01-your-bleib.png` | Saved memories and a selected preference |
| `02-import.png` | The reveal after an import: what ChatGPT kept about you, the count and list, and Switch Off ChatGPT’s Memory |
| `03-add.png` | The compact Add suggestion above the draft |
| `04-saved.png` | A quiet confirmation with three saved details |
| `05-before-you-send.png` | A draft warning for a fictional API key |

Build the store archive before capturing. The screenshots use a fresh Chrome 158 profile and offline provider fixtures. Use a separate output directory to keep the 1280 × 800 and 640 × 400 variants together. The 640 × 400 images are for review or a Chrome fallback. Use the larger images for Edge.

```sh
npm --prefix extension run package
BLEIB_ARTIFACTS=/path/to/screens npm --prefix extension run test:chrome -- --store
```
