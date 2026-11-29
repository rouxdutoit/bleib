# bleib 0.9.10 store screenshots

Captured in Google Chrome 158 using the Chrome Web Store package from release commit `923a272d3fcf7fc40eff24b1b3ca17053914645f`. The provider scenes use an offline ChatGPT fixture with fictional data. The yellow backgrounds, headlines and window frames surround screenshots of the running extension.

## EN

| 1280 × 800 | 640 × 400 | Headline |
| --- | --- | --- |
| [en/01-your-bleib.png](en/01-your-bleib.png) | [en-640/01-your-bleib.png](en-640/01-your-bleib.png) | Your memories, in one private place. |
| [en/02-import.png](en/02-import.png) | [en-640/02-import.png](en-640/02-import.png) | Bring what ChatGPT already knows. |
| [en/03-add.png](en/03-add.png) | [en-640/03-add.png](en-640/03-add.png) | Each AI gets just what it needs. |
| [en/04-saved.png](en/04-saved.png) | [en-640/04-saved.png](en-640/04-saved.png) | Tell an AI once. bleib remembers. |
| [en/05-before-you-send.png](en/05-before-you-send.png) | [en-640/05-before-you-send.png](en-640/05-before-you-send.png) | Your API key stays with you. |

## DE

| 1280 × 800 | 640 × 400 | Headline |
| --- | --- | --- |
| [de/01-your-bleib.png](de/01-your-bleib.png) | [de-640/01-your-bleib.png](de-640/01-your-bleib.png) | Deine Erinnerungen bleiben bei dir. |
| [de/02-import.png](de/02-import.png) | [de-640/02-import.png](de-640/02-import.png) | Nimm mit, was ChatGPT schon weiß. |
| [de/03-add.png](de/03-add.png) | [de-640/03-add.png](de-640/03-add.png) | Deine KI erfährt nur, was sie braucht. |
| [de/04-saved.png](de/04-saved.png) | [de-640/04-saved.png](de-640/04-saved.png) | Sag’s einmal. bleib merkt es sich. |
| [de/05-before-you-send.png](de/05-before-you-send.png) | [de-640/05-before-you-send.png](de-640/05-before-you-send.png) | Dein API-Schlüssel bleibt bei dir. |

## Reproduce

Run `npm ci` in `wallet/` and `extension/` in the release worktree. Run `node extension/tools/store-screenshots.mjs` from that worktree, or run the [copied script](store-screenshots.mjs) with `BLEIB_SHOTS_WORKTREE` set to its path. The script accepts an optional output directory. Set `BLEIB_SHOTS_ARCHIVE` to use a Chrome Web Store ZIP at a different path.
