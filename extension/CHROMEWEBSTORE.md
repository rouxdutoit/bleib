# bleib on the Chrome Web Store

Updated 26 November 2026. Package version 0.1.0.

## Listing

**Name** bleib
**Category** Productivity
**Language** English and German
**Single purpose** Save memories you choose on this device and add relevant details to drafts in ChatGPT, Claude and Gemini.
**Short description (EN)** Your memory for ChatGPT, Claude and Gemini. Private, on your device, shared with your OK.

**Short description (DE)** Dein Gedächtnis für ChatGPT, Claude und Gemini. Privat auf deinem Gerät. Du entscheidest, was du teilst.

Save everyday preferences with Undo and review private details before keeping them. Choose what each AI can use and see a receipt for each share. Bring memories from a provider export or copy a provider's reply into bleib for local review. Save an encrypted backup and recovery kit to keep your memories when you move devices.

## Permissions

| Manifest entry | Type | Justification |
| --- | --- | --- |
| `storage` | Permission | Keeps local preferences, consent, the backup marker and temporary review state across extension pages and service-worker restarts. |
| `scripting` | Permission | Registers draft controls only for supported sites the person has allowed. Removes a site from registration when access is withdrawn. |
| `unlimitedStorage` | Permission | Lets the encrypted wallet and its receipts grow without a small extension-storage quota interrupting a save, backup, or restore. |
| `downloads` | Permission | Saves explicitly requested backup, recovery and export files, verifies both setup downloads completed, and recognizes completed matching provider archives after the person requests an export. |
| `clipboardRead` | Optional Chrome permission | Reads the text the person copied for an import when they click Paste answer. bleib releases access immediately after the read. |
| `alarms` | Permission | Checks whether a configured encrypted folder backup is due while the wallet is unlocked. |
| `https://chatgpt.com/*` | Optional host permission | Reads permitted drafts and inserts approved details into ChatGPT. A person can also use the import and Memory controls there. |
| `https://claude.ai/*` | Optional host permission | Reads permitted drafts and inserts approved details into Claude. A person can also use the import and Memory controls there. |
| `https://gemini.google.com/*` | Optional host permission | Reads permitted drafts and inserts approved details into Gemini. A person can also use the import and Memory controls there. |

## Privacy and assets

The encrypted wallet, private items, search and receipts stay on the device. The person can send a draft through their AI site and choose where to save their exports. Provider pages can read a detail once it is inserted in their composer. Draft access is opt-in for each site. The draft check runs in the browser. It keeps no detected values in the wallet, receipts, or logs. An explicit exception is remembered as a salted hash for the browser session. Optional folder backups write encrypted copies only to the folder the person chooses. The first disclosure to each AI and sensitive disclosures require a decision. bleib has no analytics or hosted wallet.

The standard download includes local suggestions. A separate optional Chrome build includes a more capable local picker. Turn on Smarter suggestions in Settings to use it while your bleib is open and unlocked. Suggestions continue with the built-in picker on slower devices. Model files are packaged with the extension, and model processing stays on the device. The optional build uses the same site access and sharing controls.

Store artwork is the transparent bleib mark in `assets/128.png`. The 96 px art area is centred within the 128 px PNG. Toolbar artwork also includes a light-ink variant. Use the AU popup, memory list and import review captures, alongside Settings and the draft warning. Submission, listing and privacy-policy publication are separate release work. [Chrome Web Store image requirements](https://developer.chrome.com/docs/webstore/images).

## Optional package review

The optional artifact packages IBM Granite Embedding Multilingual R2 97M A, the tokenizer, both int8 heads and the WASM runtime locally. The owner page starts a dedicated worker subject to the extension’s self-only script, worker and network policy. The package includes IBM attribution, the upstream Apache-2.0 licence, and the ONNX Runtime and Hugging Face Tokenizers licences. Use `BLEIB_MODEL=granite npm run build` for this artifact. [Bundle provenance](https://github.com/rouxdutoit/bleib/blob/aaaada9618297bc73f4b995011379138e0370cf9/granite-97m-a-int8-96/THIRD-PARTY.md) · [Chrome extension content security policy](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy)

## Version history

- 0.1.0 work in progress, Run AZ. Offer Granite-based suggestions as an opt-in in the optional Chrome build. Use the built-in picker when the local model is unavailable.
- 0.1.0 work in progress, Run AX. Use the site’s BleibCard for chat feedback, undo individual details from their pills, and open the committed receipt directly from a draft. Receipt details are available after a person asks to see them in the same permitted chat.
- 0.1.0 work in progress, Run AV. Use the site’s switches and give Add a focused writing sheet for saving memories on the device.
- 0.1.0 work in progress, Run AU. Polish provider access in the popup, scrolling through categories, and the import review title. Reduce working memory used by the extension.

- 0.1.0 work in progress, Run AT. Open backup, privacy and other settings in their own panes. Keep draft warnings compact beside the draft.

- 0.1.0 work in progress, Run AS. Localized the description and refined search, categories, and guided import. Use the provider’s own Copy command to bring an answer into bleib.

- 0.1.0 work in progress, Run AR. Ask for AI sites separately, offer local draft checks and verified folder backups, and prefer a local authenticator for passkeys.

- 0.1.0 work in progress, Run AQ. Fix the native popup layout and setup entry, refine everyday controls, and use the bleib mark throughout the extension.
