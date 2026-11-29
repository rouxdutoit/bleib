# Microsoft Edge Add-ons submission

Upload [bleib-0.9.10-chrome-web-store.zip](../../dist/store/bleib-0.9.10-chrome-web-store.zip). This is the shared MV3 store archive. Its manifest omits `update_url` and the unpacked pilot key. The manifest name and both short descriptions are browser-neutral. Microsoft Edge Add-ons assigns its own extension ID. [Microsoft publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) · [Microsoft porting guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension)

## 1. Availability

- **Visibility** Hidden for the pilot. Share the listing link directly with invited testers after certification.
- **Markets** Select the pilot markets you intend to serve. The listing copy is ready in English and German.

## 2. Properties

- **Category** Productivity.
- **Website** [bleib.dev](https://bleib.dev/).
- **Support contact** `support@bleib.dev`. Confirm it receives a test message before submitting.
- **Mature content** Leave unchecked.

## 3. Privacy

### Single purpose

Keep a local memory wallet and let people add relevant details they approve to drafts in ChatGPT, Claude and Gemini.

### Permission justification

| Manifest entry | Text for Partner Center |
| --- | --- |
| `storage` | Stores local settings, permission choices, setup progress and temporary UI state so the extension can resume on this device. |
| `scripting` | Registers draft controls only on a supported site after the user grants access. Removes registration when they revoke access. |
| `unlimitedStorage` | Lets the encrypted wallet, receipts and local restore data exceed the browser’s ordinary storage quota. |
| `downloads` | Saves and checks requested backups, recovery kits and exports. After the user starts a provider export, it recognises the matching completed archive. |
| `idle` | Locks bleib as soon as the device’s screen locks, as the system keychain does. bleib reads only the locked state and never records activity. The person can switch this off in Settings. Separately, bleib locks itself after the idle time the person chooses (10 minutes unless they change it). |
| `contextMenus` | Adds one **Lock bleib** item to the menu of bleib’s own toolbar icon. bleib adds no items to web pages or other menus. |
| `alarms` | Locks bleib when the idle time the person chose runs out, even while no bleib page is open, and removes the unlock key at that moment. Also checks whether an enabled encrypted folder backup is due and schedules local connector retries and request expiry. |
| `nativeMessaging` (optional) | Connects a local AI app only when requested. The app starts with Ask. The native host relays encrypted messages and the browser wallet applies the sharing rules. |
| `clipboardRead` (optional) | Used only while an import sheet is open, after the person allows it for the import checklist: bleib reads the copied text when the person selects **Paste answer**, or, when they come back from the AI with the sheet open, only to look for the answer the import prompt asks for (a JSON block marked `bleib-import`). It keeps the text only if it is that answer, new, with memories to review; anything else, such as a copied password, is left untouched and nothing is stored. Lines that look like a password, key or card number are never ticked to keep. Access is asked once per import checklist and handed back when the checklist ends or the last bleib window closes. |
| `https://chatgpt.com/*` (optional) | Checks user drafts on recognised ChatGPT pages on-device for suggestions, preferences and likely secrets. Inserts approved text and guides user-initiated import; after the user taps Switch Off in bleib, switches off that AI’s own memory setting on the AI’s settings page and re-reads the switch to confirm (points at the AI’s switch if the extension can’t). Never deletes anything there. During a user-started import, reads only the `bleib-import` JSON block in the AI’s finished reply to bleib’s import prompt, written after the user sends it; never other answers, the user’s own messages or the sidebar. |
| `https://claude.ai/*` (optional) | Checks user drafts on recognised Claude pages on-device for suggestions, preferences and likely secrets. Inserts approved text and guides user-initiated import; after the user taps Switch Off in bleib, switches off that AI’s own memory setting on the AI’s settings page and re-reads the switch to confirm (points at the AI’s switch if the extension can’t). Never deletes anything there. During a user-started import, reads only the `bleib-import` JSON block in the AI’s finished reply to bleib’s import prompt, written after the user sends it; never other answers, the user’s own messages or the sidebar. |
| `https://gemini.google.com/*` (optional) | Checks user drafts on recognised Gemini pages on-device for suggestions, preferences and likely secrets. Inserts approved text and guides user-initiated import; after the user taps Switch Off in bleib, switches off that AI’s own memory setting on the AI’s settings page and re-reads the switch to confirm (points at the AI’s switch if the extension can’t). Never deletes anything there. During a user-started import, reads only the `bleib-import` JSON block in the AI’s finished reply to bleib’s import prompt, written after the user sends it; never other answers, the user’s own messages or the sidebar. |
| `https://bleib.dev/*` | Passkeys use bleib.dev as their relying party, so the browser can save and use the passkey under bleib.dev. Access is granted at install so passkey setup never stops at a permission prompt. Passkey setup runs in the extension and sends no wallet contents to the site. |

The `externally_connectable` entry limits the installation and version check to the top-level page on `https://bleib.dev`. It exposes no wallet information or actions.

### Remote code

Select **No**. The shared store package contains its executable code, local proof WebAssembly and built-in picker. The optional desktop connector is installed separately by the user.

### Data usage

Disclose these types the extension can handle, including on-device processing.

| Data type | Answer and scope |
| --- | --- |
| Personally identifiable information | Yes. Names and contact details can appear in memories, drafts and imports. |
| Health information | Yes. A person may type or import health details. Sharing private details requires approval each time. |
| Financial and payment information | Yes. Draft checks can recognise likely payment details, and these details may appear in memories or imports. |
| Authentication information | Yes. Unlock credentials are processed locally. Draft checks can recognise possible passwords and API keys. Raw detected secrets are not saved by the check. |
| Personal communications | Yes. Drafts and user-selected imports may include personal messages. |
| Location | Yes. Memories or drafts can contain places or addresses. No geolocation permission or tracking. |
| Web history | Yes. bleib checks the current supported destination and may record the provider as a source or recipient. It does not access browser history. |
| User activity | Yes. Draft edits and suggestion choices are processed locally to make the extension work. No analytics or keystroke logs. |
| Website content | Yes. bleib reads the draft on a site the person has enabled. Imports are files or copied text the person provides. |

Confirm the limited-use certifications. bleib uses information for the stated purpose, does not sell it or transfer it to advertisers, and does not use it for lending or creditworthiness. The wallet is encrypted in the browser. Permitted details become visible to the AI provider when inserted into its composer, even before Send. Always add is offered only after two confirmed one-time additions of the same category in the same account and workspace. Everyday categories the person chose may then be added automatically while the account and workspace hints agree. An automatic receipt stores a hashed account hint. A connected AI app can receive details under the person's sharing choices and may forward them. No bleib server receives the wallet or drafts.

### Privacy policy

Use [English app privacy](https://bleib.dev/privacy/app/). The German equivalent is [App-Datenschutz](https://bleib.dev/de/datenschutz/app/).

Before submitting, bring both live pages into line with the disclosures above. Include the optional local AI app connection.

- **English** “If you connect a supported AI app, bleib shares only details your choices allow. bleib asks each time before sharing private details. The app may keep or forward what it receives.”
- **Deutsch** „Wenn du eine unterstützte KI-App verbindest, gibt bleib nur Angaben weiter, die du freigegeben hast. Bei privaten Angaben fragt bleib jedes Mal. Die App kann die Angaben behalten oder weitergeben.“

## 4. Store listings

Add English and German. Use the descriptions and search terms in [EDGE-EN.md](EDGE-EN.md) and [EDGE-DE.md](EDGE-DE.md). Partner Center gets the name and localized short descriptions from the manifest.

| Upload | File |
| --- | --- |
| Logo · 300 × 300 PNG | [logo-300.png](logo-300.png). The site's bleib mark in ink on bleib yellow. Duplicate for both languages. |
| Small tile · 440 × 280 PNG | [promo-small-440x280.png](../art/promo-small-440x280.png). Duplicate for both languages. |
| Large tile · 1400 × 560 PNG | [promo-large-1400x560.png](../art/promo-large-1400x560.png). Duplicate for both languages. |
| Screenshots · 1280 × 800 PNG | Upload numbers 01–05 in order from [English artwork](../art/en/) and [German artwork](../art/de/). All show the product or a fictional local chat fixture. |

## 5. Notes for certification

Open bleib from the toolbar. Create your bleib with a passphrase (Use This Passphrase takes the one bleib suggests), save the encrypted backup and recovery kit, and confirm both files. Use **+** in **Your bleib** to add a fictional everyday preference.

For the draft flow, use a dedicated test account for a supported site. Grant access in **Settings → AIs and tools**, enter a draft that matches the preference, and choose which detail to add. Review the receipt in **Activity**. You can inspect the draft without sending it. Import a sample file or review text deliberately copied into bleib. Check restore in a fresh profile. Share any account details with certification reviewers through Partner Center's private notes.

The local AI app connection is optional. Once the Edge Add-ons install is available, copy its ID from `edge://extensions` in Developer mode. **Settings → AIs and tools → Connect an app** includes that ID in its Pilot command. Until the npm package is published, use the pilot tarball.

```sh
npx --package /path/to/bleib-wallet-0.2.0.tgz bleib connect cursor --browser edge --extension-id YOUR_EDGE_EXTENSION_ID
```

The installer pins `chrome-extension://YOUR_EDGE_EXTENSION_ID/` in the Edge host's `allowed_origins`. The scheme is the one Microsoft Edge uses for both store and unpacked extension pages. The Edge app entry and keys are separate from other browsers. See the [pilot guide](../../../docs/pilot/mcp-en.md) and [Microsoft Native Messaging docs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging).
