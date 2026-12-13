# Firefox Add-ons source and review notes

Production target **desktop Firefox 140.0 or later**. Add-on ID `bleib@bleib.dev`. Licence `AGPL-3.0-or-later`. Use the [English listing](AMO-EN.md) and [German listing](AMO-DE.md). Firefox stores its own signing identity for this ID. Use the unsigned `.xpi` as the input to AMO and attach the matching source ZIP to the same version.

For support, email [support@bleib.dev](mailto:support@bleib.dev).

The `https://bleib.dev/*` host permission is requested at install, because passkeys use bleib.dev as their relying party. It lets Firefox 150 or later save and use the passkey under bleib.dev. The extension opens https://bleib.dev/key/ so password managers can handle WebAuthn. The page processes the passkey response and encryption output in memory and returns them to the extension for verification. The page receives no wallet contents and sends no results to the server. If it cannot load, the extension asks the browser directly. If you withdraw the grant in Add-ons, bleib asks again when you choose a passkey. Passphrase remains available.

The `idle` permission locks bleib as soon as the device’s screen locks; the person can switch this off in Settings. bleib reads only the locked state and never records activity. Separately, bleib locks itself after the idle time the person chooses (10 minutes unless they change it). The `alarms` permission wakes the background page at that deadline so the unlock key is removed on time even when no bleib page is open. The `contextMenus` permission adds one Lock bleib item to the menu of bleib’s own toolbar icon. The keyboard commands are Add suggested details (Alt+Shift+U) and Lock bleib (Alt+Shift+L).

## Build from the source ZIP

Reproduced on Linux x86-64 using Node.js `24.22.2`, npm `11.19.1` and Python `3.14.4` (standard library only). From the extracted root run:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm --prefix wallet ci
npm --prefix extension ci
npm --prefix extension run package
npm --prefix extension run test:package
```

The unsigned AMO upload is `extension/dist/store/bleib-0.10.1-firefox-amo.xpi`. Compare it byte-for-byte with the submitted unsigned XPI, for example:

```sh
cmp extension/dist/store/bleib-0.10.1-firefox-amo.xpi /path/to/submitted/bleib-0.10.1-firefox-amo.xpi
```

`npm run package` uses the pinned lockfiles, bundles the checked-in source and writes archive members in sorted order with fixed file metadata. `web-ext lint` runs against the Firefox build before the separate BIP-39 licence is added. The build after dependency installation is offline and uses no browser, credentials or model download. Regenerate the source ZIP from the exact candidate commit using `extension/tools/amo-source.sh` in a Git checkout. Every release archive carries `THIRD-PARTY-NOTICES.txt` and `LICENSE-BIP39.txt`; the source ZIP carries the notices and the licence source at `wallet/docs/LICENSE-BIP39.txt`. `npm run test:package` checks the notices, licences, release contents, the Chrome/Edge byte match and `extension/dist/store/SHA256SUMS`.

## Account-free provider fixtures

The source ZIP includes the synthetic ChatGPT, Claude and Gemini fixtures and the guided-tour runner and its helpers under `extension/test/`. It excludes screenshots, browser profiles and accounts. After the installation above, use a Chromium binary compatible with the pinned Playwright version and run from the extracted root:

```sh
BLEIB_AP_QUICK=1 npm --prefix extension run test:tour -- en-US
```

Playwright normally finds its browser in its own cache; set `PLAYWRIGHT_BROWSERS_PATH` if it is installed elsewhere. The runner serves its fictional provider pages on loopback, blocks other page HTTP requests, and builds a special fixture extension with loopback permission. It exercises guided import, simulated provider Memory switches and a practice add without any provider account. This fixture build is for testing: the submitted XPI does not grant loopback access. The included Firefox variant timed out waiting for the import stage in this candidate; use the Chromium fixture and the Firefox walkthrough below while that test is investigated.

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

bleib does not collect telemetry, crash reports, site-wide browsing history or a copy of a wallet. It performs its own processing locally. Each supported AI needs site access and draft access. Everyday details such as food tastes or preferred answer length can be inserted automatically from the first draft when relevant and the account and workspace can be verified. Health, names of people close to the person, sensitive family matters, religion, politics, sexuality, personal finances such as income and debts, and uncertain details need approval. A street address always needs approval. The global setting in Suggestions restores manual Add. Private details need fresh Share every time. The site can see the exact details as soon as they enter its composer. bleib does not send the message. [Mozilla data consent documentation](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).

## Reviewer walkthrough

1. Open the toolbar action and create your bleib in one step. Use a passkey in Firefox 150 or later with a compatible provider, or use the passphrase bleib suggests (Use This Passphrase), or Choose My Own. Add a fictional memory from **Your bleib** with **+**.
2. Open **Bring your memories** and choose **Paste Memories**. Paste a fictional preference such as “I prefer aisle seats” and review it before saving. There is no bleib account to create. The source ZIP also includes the offline provider fixtures described above.
3. Open **Settings → Backup and recovery** and choose **Set up protection**. Save both files in that sheet and restore them in a fresh Firefox profile. If Firefox asks where to save, choose a folder and wait for the completed download before continuing.

Switch Off changes only the person's own memory preference in their own AI account, on that AI's own settings page, after the person taps Switch Off in bleib. bleib brings the page to the front, outlines the switch, flips it in view with a one-line card and reads it back before returning to the bleib window. It never acts in a background tab, never deletes anything (Claude's question is answered with Pause memory, never Reset memory) and never bypasses a limit, sign-in, verification or safety measure of the AI service; on a changed page it clicks nothing and asks the person to tap the outlined switch.

`web-ext lint` reports zero errors and one Android compatibility warning. The linter checks the required data-consent declaration against Android 140 and 141 using the desktop minimum. The manifest omits `gecko_android` and the listing is for desktop Firefox 140 or later. `htmlDetails` in `extension/src/provider-export.ts` reads a user-selected HTML export with `DOMParser` into a document without a browsing context, removes executable and embedded elements, and only consumes text. [Mozilla desktop/Android manifest behavior](https://extensionworkshop.com/documentation/publish/version-compatibility/).
