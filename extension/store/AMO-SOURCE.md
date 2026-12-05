# Firefox Add-ons source and review notes

Production target **desktop Firefox 140.0 or later**. Add-on ID `bleib@bleib.dev`. Licence `AGPL-3.0-or-later`. Use the [English listing](AMO-EN.md) and [German listing](AMO-DE.md). Firefox stores its own signing identity for this ID. Use the unsigned `.xpi` as the input to AMO and attach the matching source ZIP to the same version.

For support, email [support@bleib.dev](mailto:support@bleib.dev).

## Permissions

Every grant in the Firefox manifest, and why bleib needs it.

| Manifest entry | Justification |
| --- | --- |
| `storage` | Keeps browser-local preferences, access choices, setup progress and temporary review state across extension pages. |
| `scripting` | Registers draft controls only on supported AI sites the person allows and removes the registration when access is withdrawn. On Firefox it also registers the small bleib.dev marker script while the bleib.dev grant is on, and removes it when that grant is withdrawn. |
| `unlimitedStorage` | Allows the encrypted wallet and its receipts to grow and restores larger wallets without the normal browser quota interrupting a write. |
| `downloads` | Saves requested backup, recovery kit and export files, verifies that the setup downloads completed, and recognises a matching provider archive after the person starts that export. |
| `idle` | Locks bleib as soon as the device’s screen locks; the person can switch this off in Settings. bleib reads only the locked state and never records activity. Separately, bleib locks itself after the idle time the person chooses (10 minutes unless they change it). |
| `contextMenus` | Adds one **Lock bleib** item to the menu of bleib’s own toolbar icon. bleib adds no items to web pages or other menus. |
| `alarms` | Wakes the background page when the idle time the person chose runs out, so the unlock key is removed on time even when no bleib page is open. Also retries the local connector after it stops. |
| `nativeMessaging` (optional) | Lets bleib exchange requests with the local connector after the person sets up an AI app. Each app starts with Ask. Approved details and their receipts follow the wallet’s privacy rules. |
| `https://chatgpt.com/*` (optional) | Checks drafts on recognised ChatGPT chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the ChatGPT draft and guides the person through ChatGPT’s export settings. After the person taps Switch Off in bleib, the extension brings ChatGPT’s own settings page to the front and, in view, switches off ChatGPT’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at ChatGPT’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in ChatGPT’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://claude.ai/*` (optional) | Checks drafts on recognised Claude chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the Claude draft and guides the person through Claude’s export settings. After the person taps Switch Off in bleib, the extension brings Claude’s own settings page to the front and, in view, switches off Claude’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at Claude’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Claude’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://gemini.google.com/*` (optional) | Checks drafts on recognised Gemini chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the Gemini draft and guides the person through Gemini’s export settings. After the person taps Switch Off in bleib, the extension brings Gemini’s own settings page to the front and, in view, switches off Gemini’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at Gemini’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Gemini’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://bleib.dev/*` | Requested at install, because passkeys use bleib.dev as their relying party. It lets Firefox 150 or later save and use the passkey under bleib.dev. Credential checks run inside the extension and send no wallet contents to the site. If the person withdraws the grant in Add-ons, bleib asks again when they choose a passkey. Passphrase remains available. |

Firefox has no `externally_connectable`. While the bleib.dev grant is in place, the installation marker (`extension/src/site-installation-marker.ts`) sets one attribute on bleib.dev pages, so the site can tell that the extension is installed. It reads nothing on the page and exposes no version, wallet information or actions.

The keyboard commands are Add from bleib (Alt+Shift+U) and Lock bleib (Alt+Shift+L).

## Build from the source ZIP

Reproduced on Linux x86-64 using Node.js `24.22.2`, npm `11.19.1` and Python `3.14.4` (standard library only). From the extracted root run:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm --prefix wallet ci
npm --prefix extension ci
npm --prefix extension run package
npm --prefix extension run test:package
```

The unsigned AMO upload is `extension/dist/store/bleib-0.10.0-firefox-amo.xpi`. `npm run package` uses the pinned lockfiles, bundles the checked-in source and writes archive members in sorted order with fixed file metadata. `web-ext lint` runs against the exact Firefox build in `extension/dist/firefox`. The build after dependency installation is offline and uses no browser, credentials or model download. Regenerate the source ZIP from the exact candidate commit using `extension/tools/amo-source.sh` at the repository root. Every archive, including the source ZIP, carries `THIRD-PARTY-NOTICES.txt` with the licence of each bundled package, font, icon set and the Granite model credit. `npm run test:package` fails if a notice is missing or the checked-in copy is stale.

## WebAssembly and data files

- **Argon2id (vault proof).** `vault-proof-worker.js` embeds, as base64, the unmodified `dist/argon2-simd.wasm` from the npm package `argon2-browser` 1.18.0 (MIT, https://github.com/antelle/argon2-browser), SHA-256 `b1a948019a8f4a798401f3f6abc669d8ed5b2ffb3f6b59d08b7f74b6834f8620`. After `npm --prefix extension ci` the same file is at `extension/node_modules/argon2-browser/dist/argon2-simd.wasm`; `extension/src/vault-argon2.ts` imports it and esbuild inlines it. It derives the passphrase key on the device (m = 48 MiB, t = 2, p = 1). The CSP allows `'wasm-unsafe-eval'` for this module only; there is no `eval`.
- **Classifier tables.** `picker/request-static.bin` and `picker/save-static.bin` (418,200 bytes each) are data, not code: quantized linear tables that rank memory categories on the device. They come from the checked-in source (`extension/picker/README.md` names their origin), and `extension/src/browser-picker.ts` checks each file's SHA-256 before use.

## Data collection and transmission

The manifest’s `browser_specific_settings.gecko.data_collection_permissions.required` conservatively declares what may be handled in enabled AI chats and, for approved memory text, made visible to the AI site.

| Value | Scope |
| --- | --- |
| `websiteContent`, `personalCommunications` | User-authored drafts on enabled sites, explicitly selected files and copied text, and approved draft additions. |
| `browsingActivity` | Checks the supported AI origin and chat context and records the origin of imports and shares. |
| `personallyIdentifyingInfo`, `locationInfo`, `healthInfo`, `financialAndPaymentInfo` | Details in drafts, imports or memories. Sensitive details require explicit approval each time they are shared. |
| `authenticationInfo` | Unlock handling and local likely-secret detection. The AI website can read its editor as soon as a person types or pastes. The extension’s bounded check can replace detected text in the draft. |

bleib does not collect telemetry, crash reports, site-wide browsing history or a copy of a wallet. It performs its own processing locally. Each supported AI needs site access and draft access. The first share needs the person’s tap on Add. Private details ask every time. After two confirmed one-time additions of the same eligible kind, the next matching suggestion can offer Always Add for the same verified account. Later automatic draft additions need that explicit choice and continued verification of the account. If bleib cannot verify the account, Add stays manual. If authorised, the site can see the exact approved details as soon as they enter its composer. bleib does not send the message. [Mozilla data consent documentation](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).

## Reviewer walkthrough

1. Open the toolbar action and create your bleib in one step. Use a passkey in Firefox 150 or later with a compatible provider, or use the passphrase bleib suggests (Use This Passphrase), or Choose My Own. Add a fictional memory from **Your bleib** with **+**.
2. Open **Bring Your Memories** and choose **Paste Memories**. Paste a fictional preference such as “I prefer aisle seats” and review it before saving. There is no bleib account to create. The full repository includes offline provider fixtures for the chat and import flows.
3. Open **Settings → Backup and Recovery** and choose **Set Up Protection**. Save both files in that sheet and restore them in a fresh Firefox profile. If Firefox asks where to save, choose a folder and wait for the completed download before continuing.

Switch Off changes only the person's own memory preference in their own AI account, on that AI's own settings page, after the person taps Switch Off in bleib. bleib brings the page to the front, outlines the switch, flips it in view with a one-line card and reads it back before returning to the bleib window. It never acts in a background tab, never deletes anything (Claude's question is answered with Pause memory, never Reset memory) and never bypasses a limit, sign-in, verification or safety measure of the AI service; on a changed page it clicks nothing and asks the person to tap the outlined switch.

`web-ext lint` reports zero errors and one Android compatibility warning. The linter checks the required data-consent declaration against Android 140 and 141 using the desktop minimum. The manifest omits `gecko_android` and the listing is for desktop Firefox 140 or later. `htmlDetails` in `extension/src/provider-export.ts` reads a user-selected HTML export with `DOMParser` into a document without a browsing context, removes executable and embedded elements, and only consumes text. [Mozilla desktop/Android manifest behavior](https://extensionworkshop.com/documentation/publish/version-compatibility/).
