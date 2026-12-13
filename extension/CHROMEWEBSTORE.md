# bleib on the Chrome Web Store

Updated 12 December 2026 for version `0.10.1`. The package supplies the name and both localized short descriptions. Copy the detailed descriptions and single-purpose statements from the [English listing](store/CHROME-EN.md) and [German listing](store/CHROME-DE.md). Choose **Productivity → Workflow & Planning**. Set English as the default locale and add German. [Chrome Web Store category guidance](https://developer.chrome.com/docs/webstore/best-practices).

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
| `https://chatgpt.com/*` (optional) | Checks drafts on recognised ChatGPT chat pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically in the ChatGPT draft; sensitive and Private details require approval. It also guides the person through ChatGPT’s export settings. After the person taps Switch Off in bleib, the extension brings ChatGPT’s own settings page to the front and, in view, switches off ChatGPT’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at ChatGPT’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in ChatGPT’s reply to bleib’s import prompt: the reply written after the import prompt is sent, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://claude.ai/*` (optional) | Checks drafts on recognised Claude chat pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically in the Claude draft; sensitive and Private details require approval. It also guides the person through Claude’s export settings. After the person taps Switch Off in bleib, the extension brings Claude’s own settings page to the front and, in view, switches off Claude’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at Claude’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Claude’s reply to bleib’s import prompt: the reply written after the import prompt is sent, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://gemini.google.com/*` (optional) | Checks drafts on recognised Gemini chat pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically in the Gemini draft; sensitive and Private details require approval. It also guides the person through Gemini’s export settings. After the person taps Switch Off in bleib, the extension brings Gemini’s own settings page to the front and, in view, switches off Gemini’s memory setting there, then reads the switch again to confirm; if the page has changed or the switch doesn’t move, it clicks nothing more and points at Gemini’s switch for the person to tap. It never deletes anything there and never changes a setting in a background tab. During an import the person starts, it reads only the JSON code block marked `bleib-import` in Gemini’s reply to bleib’s import prompt: the reply written after the import prompt is sent, once it has finished. It never reads other answers, the person’s own messages or the page’s sidebar, and it uses no text around that block. |
| `https://bleib.dev/*` | Passkeys use bleib.dev as their relying party, so the browser can save and use the passkey under bleib.dev and the person’s passkey provider can offer it. Access is granted at install so passkey setup never stops at a permission prompt. The extension opens https://bleib.dev/key/ so password managers can handle WebAuthn. The page processes the passkey response and encryption output in memory and returns them to the extension for verification. The page receives no wallet contents and sends no results to the server. If it cannot load, the extension asks the browser directly. |

**Remote code** Select **No**. The package contains its executable code, WebAssembly for local vault proof and the default on-device picker. The vault proof's WebAssembly is Argon2id from the `argon2-browser` 1.18.0 npm package (`dist/argon2-simd.wasm`, SHA-256 `b1a948019a8f4a798401f3f6abc669d8ed5b2ffb3f6b59d08b7f74b6834f8620`), embedded unchanged as base64 in `vault-proof-worker.js`; it is not obfuscated code. The two `picker/*.bin` files are data (quantized classifier tables), not code, checked against their SHA-256 when loaded. Chrome opens provider pages for chat and user-requested import or provider settings.

## Switch Off: single purpose and reviewer notes

**Single purpose** bleib keeps the person's AI memories on their device. Switch Off is part of that purpose: once the person's memories are in their bleib, it lets them turn off the AI's own copy with one tap.

**What Switch Off does** It changes only the person's own memory preference in their own ChatGPT, Claude or Gemini account, on that AI's own settings page, and only after the person taps Switch Off in bleib. bleib first brings that settings page to the front of the person's window and shows "Switching off ChatGPT's memory…" in a small card; it outlines the AI's switch, waits a moment so the person sees it, and flips that one switch, as the person would. It then reads the switch back and says "ChatGPT's memory is off" with a tick for about two seconds before returning the person to the bleib window, which says the same.

**What it never does** It never acts in a hidden or background tab, never changes any other setting, never deletes anything (Claude's "Turn off memory" question is answered with Pause memory, never Reset memory), and never bypasses a limit, a sign-in, a verification step, a usage restriction or any safety measure of the AI service. Where the page has changed, the switch can't be found, the page asks something else, or the switch doesn't read off, bleib clicks nothing more: it outlines the switch with "Tap this switch to turn ChatGPT's memory off." and carries on once the person's own tap shows the switch off. The person can always choose Leave ChatGPT's Memory On instead. [Chrome Web Store program policy updates 2026](https://developer.chrome.com/blog/cws-policy-updates-2026)

**To review without an account** Create a bleib with a passphrase. In **Bring your memories**, choose **Paste Memories** and review a fictional preference. Test backup and recovery in a fresh browser profile. The source checkout includes offline provider fixtures for the guided chat flow and the Memory switch.

## Privacy practices

**Privacy policy URL** [https://bleib.dev/privacy/app/](https://bleib.dev/privacy/app/). The German equivalent is [https://bleib.dev/de/datenschutz/app/](https://bleib.dev/de/datenschutz/app/).

Disclose the following even when processing takes place on the device. [Chrome Web Store User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq).

| Dashboard data type | Answer and scope |
| --- | --- |
| Personally identifiable information | Yes. Names, contact details or identifiers can appear in selected imports, memories and drafts. |
| Health information | Yes. A person may type or import health details and choose to keep them. Health details are never added from memory without the person’s OK. |
| Financial and payment information | Yes. Draft checks can recognise possible payment details. User-supplied files or memories can also contain them. Income and debt require approval; an ordinary hotel price preference can be added automatically. |
| Authentication information | Yes. The wallet processes unlock credentials locally, and draft checks can recognise likely passwords, API keys or tokens. |
| Personal communications | Yes. Drafts and explicitly chosen imports can contain chat text and other communications. |
| Location | Yes. Cities, places or addresses can appear in memories, imports or drafts. Eligible home and work cities can be added automatically; a street address always needs approval. bleib uses neither device geolocation nor location tracking. |
| Web history | Yes. bleib checks the current supported AI destination and can record the source of an import or destination of a share. It does not request access to browser history. |
| Website content | Yes. bleib handles the draft on AI sites the person enables and reads files or copied text the person explicitly imports. |
| User activity | Yes. Draft edits and choices about suggestions are handled locally to support the wallet. bleib does not log keystrokes or track activity for analytics. |

- **Storage and processing.** Memories, review entries and receipts are encrypted in the browser. Draft checks and imports are processed on-device. The draft check does not store raw detected values. An explicit exception uses a salted hash for the browser session. Backup and export files go to the destination the person chooses.
- **Sale and transfer.** bleib does not sell data or transfer it to advertisers, analytics services or a bleib server. The chosen AI provider can read permitted details as soon as bleib inserts them into its composer, before Send. With automatic suggestions enabled and the account and workspace verified, bleib can add relevant everyday details that match a fixed template. These include the person’s home or work city, plain diet preferences and simple family facts without names. Health details, names of people close to the person, sensitive family matters, religion, politics, sexuality, personal finances such as income and debt, and Private or uncertain details ask. A street address requires approval. If the recipient is unclear or Manual Add is selected in Settings, bleib asks. The encrypted receipt records that it was automatic and stores a hashed account hint. Connected local AI apps may receive eligible everyday details automatically after an explicit choice. The provider or a connected AI app may retain or forward what it receives.
- **Limited Use certification.** Confirm all three dashboard statements. Data use and any transfer are limited to the stated purpose. No sale or transfer outside approved use cases, no use or transfer for an unrelated purpose, and no use or transfer for creditworthiness or lending. [Privacy fields and certification](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

Working-rule imports use a file the person chooses, with on-device parsing and review. The existing native messaging permission covers approved delivery to paired apps. The receipt records the tool, optional project hint and number of rules. The separate CLI file-sync command shows its diff and writes a local copy only after browser and terminal confirmation. [Working rules](../spec/rule-packs.md)

With existing draft access, the extension can offer to save a repeated everyday instruction. For connected coding tools, prompt learning is a separate opt-in that uses the installed local hook and the existing native messaging permission. The feature retains encrypted matching features and conversation fingerprints. It keeps a rule as text only after the person saves it, apart from a live suggestion in memory. With separate consent, the unlocked wallet keeps a managed block of everyday personal rules in the tool's local file. The file is readable by the tool while the wallet is locked. [Native connector and prompt hooks](../docs/architecture/mcp.md)

## Files to upload

- **Package** Use `dist/store/bleib-0.10.1-chrome-web-store.zip` from the release output. The `chrome-pilot` archive is for unpacked installs.
- **Store icon** Use the [128 × 128 PNG](assets/128.png). The white mark sits on a rounded charcoal tile.
- **Screenshots and promo artwork** Use the [real Chrome captures](store/art/). Upload the four numbered PNGs for each matching locale. Upload `promo-small-440x280.png` and `promo-large-1400x560.png` where the dashboard offers those fields. [Image requirements](https://developer.chrome.com/docs/webstore/images).
- **Support** `support@bleib.dev`. **Homepage** [bleib.dev](https://bleib.dev/).

Follow the [release checklist](../docs/release-checklist.md) for signing, review and publication. See the [changelog](CHANGELOG.md) for version history.

## Release history

- **0.10.1 · 12 December 2026** Adds eligible everyday details from the first relevant draft in a verified account and workspace. Private details need Share. Settings → Suggestions restores manual Add.

- **0.10.0 · 4 December 2026** Includes the unreleased 0.9.14 changes. The guided import adds reviewable hints and resumes after an interruption. This release requires a new bleib if you used an older version.

## Optional package review

The optional artifact packages IBM Granite Embedding Multilingual R2 97M A, the tokenizer, both int8 heads and the WASM runtime locally. The owner page starts a dedicated worker subject to the extension’s self-only script, worker and network policy. The package includes IBM attribution, the upstream Apache-2.0 licence, and the ONNX Runtime and Hugging Face Tokenizers licences. Use `BLEIB_MODEL=granite npm run build` for this artifact. [Bundle provenance](https://github.com/rouxdutoit/bleib/blob/aaaada9618297bc73f4b995011379138e0370cf9/granite-97m-a-int8-96/THIRD-PARTY.md) · [Chrome extension content security policy](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy)

## Provider marks

The Bring your memories sheet and the extension's rows show the ChatGPT, Claude and Gemini marks in their own colours only to name the services bleib works with (nominative use); bleib does not suggest it is made or endorsed by OpenAI, Anthropic or Google, and the marks belong to them. The bundled SVGs are from LobeHub's MIT-licensed icon set (`src/owner-icons/LICENSE.txt`).
