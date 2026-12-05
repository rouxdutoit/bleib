# bleib 0.9.13 store artwork

Use the four 1280 × 800 PNGs in each language, in order. The headlines use the site's Inter font and sit above the captured interface.

| Scene | English | German |
| --- | --- | --- |
| Library | [Own your AI memory.](en/01-your-bleib.png) | [Dein KI-Gedächtnis gehört dir.](de/01-your-bleib.png) |
| Import | [Import your AI memories.](en/02-import.png) | [Importiere deine KI-Erinnerungen.](de/02-import.png) |
| Add | [Share only what’s needed.](en/03-add.png) | [Teile nur, was nötig ist.](de/03-add.png) |
| Added | [Review before you send.](en/04-added.png) | [Prüfe, was du sendest.](de/04-added.png) |

The Library and import show the actual packaged extension with a fictional local vault. Add and Added were captured in a signed-in ChatGPT Temporary Chat in Google Chrome 158.0.8127.88. The account rail was cropped; all visible product UI is from the capture. Image 04 still shows the 0.9.13 Added card above the draft. Recapture it from the default Quiet build before upload: there, nothing appears on the AI page after an add or a save. The receipt is in Activity, **Remove added details** in the toolbar popup takes an add back out of the draft, and a save’s Undo is in Recently Saved, in the toolbar popup and in Activity.

The capture used the unpacked `bleib-0.9.13-chrome-web-store.zip`, SHA-256 `14a314e7d9f9b5fa37fc8ff21319a6876f7250a1a52af68b534661b46e295972`.

The small and large promotional tiles use the neutral wordmark. For offline layout verification, `node extension/tools/store-screenshots.mjs` generates separate fixture images under `extension/dist/store/art-fixtures`.
