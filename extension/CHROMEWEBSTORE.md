# bleib on the Chrome Web Store

Updated 29 November 2026 for pilot version `0.9.10`. The package supplies the name and both localized short descriptions, which must match the short descriptions in the listings. Copy the detailed descriptions and single-purpose statements from the [English listing](store/CHROME-EN.md) and [German listing](store/CHROME-DE.md). Choose **Productivity → Workflow & Planning**. Set English as the default locale and add German. [Chrome Web Store category guidance](https://developer.chrome.com/docs/webstore/best-practices).

## Permission justifications

| Manifest entry | Justification for the dashboard |
| --- | --- |
| `storage` | Keeps browser-local preferences, access choices, setup progress and temporary review state across extension pages. |
| `externally_connectable.matches` | Lets the top-level bleib.dev page check whether bleib is installed and read its version. It cannot open the wallet or read its state or contents. |
| `scripting` | Registers draft controls only on supported AI sites the person allows and removes the registration when access is withdrawn. |
| `unlimitedStorage` | Allows the encrypted wallet and its receipts to grow and restores larger wallets without the normal browser quota interrupting a write. |
| `downloads` | Saves requested backup, recovery kit and export files, verifies that the setup downloads completed, and recognises a matching provider archive after the person starts that export. |
| `idle` | Locks bleib as soon as the device’s screen locks, as the system keychain does. bleib reads only the locked state and never records activity. The person can switch this off in Settings. Separately, bleib locks itself after the idle time the person chooses (10 minutes unless they change it). |
| `contextMenus` | Adds one **Lock bleib** item to the menu of bleib’s own toolbar icon. bleib adds no items to web pages or other menus. |
| `alarms` | Locks bleib when the idle time the person chose runs out, even while no bleib page is open, and removes the unlock key at that moment. Also checks whether an enabled folder backup is due (only the unlocked wallet can write an encrypted backup to the chosen folder), retries the local connector after it stops, and expires connector approval requests that nobody answered. |
| `nativeMessaging` (optional) | Lets bleib exchange requests with the local connector after the person sets up an AI app. Each app starts with Ask. Approved details and their receipts follow the wallet’s privacy rules. |
| `clipboardRead` (optional) | Used only while an import sheet is open, after the person allows it for the import checklist: bleib reads the copied text when the person chooses **Paste answer**, or, when they come back from the AI with the sheet open, only to look for the answer the import prompt asks for (a JSON block marked `bleib-import`). It keeps the text only if it is that answer, new, with memories to review; anything else, such as a copied password, is left untouched and nothing is stored. Lines that look like a password, key or card number are never ticked to keep. Access is asked once per import checklist and handed back when the checklist ends or the last bleib window closes. Firefox asks for every read. |
| `https://chatgpt.com/*` (optional) | Checks drafts on recognised ChatGPT chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the ChatGPT draft and guides the person through ChatGPT’s export settings. After the person taps Switch Off in bleib, the extension switches off ChatGPT’s own memory setting on that settings page and reads the switch again to confirm; if the extension can’t confirm it, it points at ChatGPT’s switch instead. It never deletes anything there. During an import the person starts, it reads only the JSON code block marked `bleib-import` in ChatGPT’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://claude.ai/*` (optional) | Checks drafts on recognised Claude chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the Claude draft and guides the person through Claude’s export settings. After the person taps Switch Off in bleib, the extension switches off Claude’s own memory setting on that settings page and reads the switch again to confirm; if the extension can’t confirm it, it points at Claude’s switch instead. It never deletes anything there. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Claude’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://gemini.google.com/*` (optional) | Checks drafts on recognised Gemini chat pages on-device for suggestions, preferences and likely secrets. Inserts permitted details in the Gemini draft and guides the person through Gemini’s export settings. After the person taps Switch Off in bleib, the extension switches off Gemini’s own memory setting on that settings page and reads the switch again to confirm; if the extension can’t confirm it, it points at Gemini’s switch instead. It never deletes anything there. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Gemini’s reply to bleib’s import prompt: the reply written after the person sends the prompt, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://bleib.dev/*` | Passkeys use bleib.dev as their relying party, so the browser can save and use the passkey under bleib.dev and the person’s passkey provider can offer it. Access is granted at install so passkey setup never stops at a permission prompt. Passkey work runs in the extension and sends no wallet contents to the site. |

**Remote code** Select **No**. The package contains its executable code, WebAssembly for local vault proof and the default on-device picker. The vault proof's WebAssembly is Argon2id from the `argon2-browser` 1.18.0 npm package (`dist/argon2-simd.wasm`, SHA-256 `b1a948019a8f4a798401f3f6abc669d8ed5b2ffb3f6b59d08b7f74b6834f8620`), embedded unchanged as base64 in `vault-proof-worker.js`; it is not obfuscated code. The two `picker/*.bin` files are data (quantized classifier tables), not code, checked against their SHA-256 when loaded. Chrome opens provider pages for chat and user-requested import or provider settings.

## Privacy practices

**Privacy policy URL** [https://bleib.dev/privacy/app/](https://bleib.dev/privacy/app/). The German equivalent is [https://bleib.dev/de/datenschutz/app/](https://bleib.dev/de/datenschutz/app/).

Disclose the following even when processing takes place on the device. [Chrome Web Store User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq).

| Dashboard data type | Answer and scope |
| --- | --- |
| Personally identifiable information | Yes. Names, contact details or identifiers can appear in selected imports, memories and drafts. |
| Health information | Yes. A person may type or import health details and choose to keep them. Sensitive sharing asks every time. |
| Financial and payment information | Yes. Draft checks can recognise possible payment details. User-supplied files or memories can also contain them. |
| Authentication information | Yes. The wallet processes unlock credentials locally, and draft checks can recognise likely passwords, API keys or tokens. |
| Personal communications | Yes. Drafts and explicitly chosen imports can contain chat text and other communications. |
| Location | Yes. Places or addresses can appear in memories, imports or drafts. bleib uses neither device geolocation nor location tracking. |
| Web history | Yes. bleib checks the current supported AI destination and can record the source of an import or destination of a share. It does not request access to browser history. |
| Website content | Yes. bleib handles the draft on AI sites the person enables and reads files or copied text the person explicitly imports. |
| User activity | Yes. Draft edits and choices about suggestions are handled locally to support the wallet. bleib does not log keystrokes or track activity for analytics. |

- **Storage and processing.** Memories, review entries and receipts are encrypted in the browser. Draft checks and imports are processed on-device. The draft check does not store raw detected values. An explicit exception uses a salted hash for the browser session. Backup and export files go to the destination the person chooses.
- **Sale and transfer.** bleib does not sell data or transfer it to advertisers, analytics services or a bleib server. The chosen AI provider can read permitted details as soon as bleib inserts them into its composer, before Send. The first share with each observed account and workspace asks. Every sensitive or uncertain share asks. Always add is offered only after two confirmed one-time additions of the same category in the same account and workspace. A browser draft then gets everyday details automatically only for categories the person chose and while the account and workspace hints stay consistent. The encrypted receipt records that it was automatic and stores a hashed account hint. Connected local AI apps may receive eligible everyday details automatically after an explicit choice. The provider or a connected AI app may retain or forward what it receives.
- **Limited Use certification.** Confirm all three dashboard statements. Data use and any transfer are limited to the stated purpose. No sale or transfer outside approved use cases, no use or transfer for an unrelated purpose, and no use or transfer for creditworthiness or lending. [Privacy fields and certification](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

Working-rule imports use a file the person chooses, with on-device parsing and review. The existing native messaging permission covers approved delivery to paired apps. The receipt records the tool, optional project hint and number of rules. The separate CLI file-sync command shows its diff and writes a local copy only after browser and terminal confirmation. [Working rules](../docs/bleib-rules-format.md)

With existing draft access, the extension can offer to save a repeated everyday instruction. For connected coding tools, prompt learning is a separate opt-in that uses the installed local hook and the existing native messaging permission. The feature retains encrypted matching features and conversation fingerprints. It keeps a rule as text only after the person saves it, apart from a live suggestion in memory. With separate consent, the unlocked wallet keeps a managed block of everyday personal rules in the tool's local file. The file is readable by the tool while the wallet is locked. [Native connector and prompt hooks](../docs/architecture/mcp.md)

## Files to upload

- **Package** Use `dist/store/bleib-0.9.8-chrome-web-store.zip`. The separate `chrome-pilot` archive is for unpacked installs.
- **Store icon** Use the [128 × 128 PNG](assets/128.png). The centred ink mark sits on bleib yellow with rounded corners.
- **Screenshots and promo artwork** Use the [artwork directory](store/art/). Upload the five numbered PNGs for each matching locale. Upload `promo-small-440x280.png` and `promo-large-1400x560.png` where the dashboard offers those fields. [Image requirements](https://developer.chrome.com/docs/webstore/images).
- **Support** `support@bleib.dev`. **Homepage** [bleib.dev](https://bleib.dev/).

Follow the [release checklist](../docs/release-checklist.md) for signing, review and publication. See the [changelog](CHANGELOG.md) for version history.

## Optional package review

The optional artifact packages IBM Granite Embedding Multilingual R2 97M A, the tokenizer, both int8 heads and the WASM runtime locally. The owner page starts a dedicated worker subject to the extension’s self-only script, worker and network policy. The package includes IBM attribution, the upstream Apache-2.0 licence, and the ONNX Runtime and Hugging Face Tokenizers licences. Use `BLEIB_MODEL=granite npm run build` for this artifact. [Bundle provenance](https://github.com/rouxdutoit/bleib/blob/aaaada9618297bc73f4b995011379138e0370cf9/granite-97m-a-int8-96/THIRD-PARTY.md) · [Chrome extension content security policy](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy)

## Provider marks

The Bring your memories sheet and the extension's rows show the ChatGPT, Claude and Gemini marks in their own colours only to name the services bleib works with (nominative use); bleib does not suggest it is made or endorsed by OpenAI, Anthropic or Google, and the marks belong to them. The bundled SVGs are from LobeHub's MIT-licensed icon set (`src/owner-icons/LICENSE.txt`).
