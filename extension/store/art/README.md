# Store artwork

Chrome Web Store uses five opaque 1280 × 800 PNGs per locale, from [English](en/) and [German](de/). Upload in numerical order.

| File | What it shows |
| --- | --- |
| `01-wallet.png` | Saved memories and a selected preference |
| `02-import.png` | A local import with choices about which memories to keep |
| `03-add.png` | Details added to a draft, with the receipt control |
| `04-before-you-send.png` | A likely API key replaced with a placeholder |
| `05-backup.png` | Chrome backup and recovery controls |

The small tile is [`promo-small.png`](promo-small.png) at 440 × 280. The marquee is [`promo-marquee.png`](promo-marquee.png) at 1400 × 560. Both use the site’s mark, Inter typeface and colours. Firefox can reuse screenshots 01–04. Its backup view uses manual file saves.

Regenerate from the repository root using real Google Chrome and the offline `test:chrome` fixtures. All memories, drafts and keys in the captures are fictional. The two chat captures use a branded local composer fixture with the extension’s actual chat card and inserted text.

```sh
npm --prefix extension run test:chrome -- --store
```

Use Node.js 24 and the installed Chrome binary at `/opt/google/chrome/chrome`, or set `BLEIB_CHROME` to its path. The fixture server uses `127.0.0.1:48000` by default. Set `BLEIB_PORT_BASE` to a free release-run port if needed. `BLEIB_CHROME_PROFILE_ROOT` can override the fresh profile directory under `~/.cache/bleib-codex-tmp/release/`. `BLEIB_ARTIFACTS` can redirect the PNGs.
