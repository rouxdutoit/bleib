# Microsoft Edge Add-ons submission

Upload [bleib-0.10.4-edge-addons.zip](../../dist/store/bleib-0.10.4-edge-addons.zip). This is a byte-identical copy of the Chrome Web Store MV3 archive; both are listed in `dist/store/SHA256SUMS`. Its manifest omits `update_url` and the unpacked pilot key. The manifest name and both short descriptions are browser-neutral. Microsoft Edge Add-ons assigns its own extension ID. [Microsoft publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) · [Microsoft porting guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension)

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

Keep AI memories encrypted on this device and add relevant details to supported AI chat drafts under the person’s choices, with receipts.

Switch Off belongs to the same purpose: once people's memories are in their wallet, one tap turns off the AI's own memory preference in their own account. bleib brings that AI's settings page to the front, outlines the switch, flips it in view with a one-line card ("Switching off ChatGPT's memory…"), reads it back ("ChatGPT's memory is off" with a tick) and returns to the wallet window. It never acts in a background tab, never deletes anything (Claude's question is answered with Pause memory, never Reset memory) and never bypasses a limit, sign-in, verification or safety measure of the AI service. On a changed page it clicks nothing and asks the person to tap the outlined switch.

### Permission justification

| Manifest entry | Text for Partner Center |
| --- | --- |
| `storage` | Stores local settings, permission choices, setup progress and temporary UI state so the extension can resume on this device. |
| `scripting` | Registers bleib’s chat script on the three supported AI sites and adds it to AI tabs that were already open at install or update. On a site the user switched off in Settings → Chat Access, the script stays quiet. |
| `unlimitedStorage` | Lets the encrypted wallet, receipts and local restore data exceed the browser’s ordinary storage quota. |
| `downloads` | Saves and checks requested backups, recovery kits and exports. After the user starts a provider export, it recognises the matching completed archive. |
| `idle` | Locks bleib as soon as the device’s screen locks, as the system keychain does. bleib reads only the locked state and never records activity. The person can switch this off in Settings. Separately, bleib locks itself when the browser quits, or after the idle time the person chooses instead. |
| `contextMenus` | Adds one **Lock bleib** item to the menu of bleib’s own toolbar icon. bleib adds no items to web pages or other menus. |
| `offscreen` | Runs the packaged Granite model in a local worker while you use a chat, even with bleib’s window closed. It stops on lock, on idle or when you turn off Smarter suggestions. |
| `alarms` | Locks bleib when the idle time the person chose runs out, even while no bleib page is open, and removes the unlock key at that moment. Also checks whether an enabled encrypted folder backup is due and schedules local connector retries and request expiry. |
| `nativeMessaging` (optional) | Connects a local AI app only when requested. The app starts with Ask. The native host relays encrypted messages and the browser wallet applies the sharing rules. |
| `https://chatgpt.com/*` | Granted at install; the user can switch bleib off for ChatGPT in Settings → Chat Access, and bleib then stays quiet there. Checks user drafts on recognised ChatGPT pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically, asks before private details, and guides user-initiated import; after the user taps Switch Off in bleib, brings the AI’s own settings page to the front and, in view, switches off that AI’s memory setting there and re-reads the switch to confirm (on a changed page or a switch that doesn’t move, clicks nothing more and points at the AI’s switch for the user to tap). Never deletes anything there and never changes a setting in a background tab. When the user presses Ask ChatGPT… in bleib, writes bleib’s fixed import question into a ChatGPT chat and presses Send once for them (if ChatGPT doesn’t accept the press, the user presses Send; Stop ends it). Then reads only the `bleib-import` JSON block in the finished reply to that question; never other answers, the user’s own messages or the sidebar. |
| `https://claude.ai/*` | Granted at install; the user can switch bleib off for Claude in Settings → Chat Access, and bleib then stays quiet there. Checks user drafts on recognised Claude pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically, asks before private details, and guides user-initiated import; after the user taps Switch Off in bleib, brings the AI’s own settings page to the front and, in view, switches off that AI’s memory setting there and re-reads the switch to confirm (on a changed page or a switch that doesn’t move, clicks nothing more and points at the AI’s switch for the user to tap). Never deletes anything there and never changes a setting in a background tab. When the user presses Ask Claude… in bleib, writes bleib’s fixed import question into a Claude chat and presses Send once for them (if Claude doesn’t accept the press, the user presses Send; Stop ends it). Then reads only the `bleib-import` JSON block in the finished reply to that question; never other answers, the user’s own messages or the sidebar. |
| `https://gemini.google.com/*` | Granted at install; the user can switch bleib off for Gemini in Settings → Chat Access, and bleib then stays quiet there. Checks user drafts on recognised Gemini pages on-device for suggestions, preferences and likely secrets. Can insert eligible everyday details automatically, asks before private details, and guides user-initiated import; after the user taps Switch Off in bleib, brings the AI’s own settings page to the front and, in view, switches off that AI’s memory setting there and re-reads the switch to confirm (on a changed page or a switch that doesn’t move, clicks nothing more and points at the AI’s switch for the user to tap). Never deletes anything there and never changes a setting in a background tab. When the user presses Ask Gemini… in bleib, writes bleib’s fixed import question into a Gemini chat and presses Send once for them (if Gemini doesn’t accept the press, the user presses Send; Stop ends it). Then reads only the `bleib-import` JSON block in the finished reply to that question; never other answers, the user’s own messages or the sidebar. |
| `https://bleib.dev/*` | Passkeys use bleib.dev as their relying party, so the browser can save and use the passkey under bleib.dev. Access is granted at install so passkey setup never stops at a permission prompt. The extension opens https://bleib.dev/key/ so password managers can handle WebAuthn. The page handles the passkey response and its encryption output in memory and hands them straight to the extension for verification. It receives no wallet contents, stores nothing and sends nothing to a server. Like any page load, bleib.dev’s host sees the IP address and time. If the page cannot load, the extension asks the browser directly. |

The `externally_connectable` entry limits the installation and version check to the top-level page on `https://bleib.dev`. It exposes no wallet information or actions.

### Remote code

Select **No**. The package includes IBM Granite, its tokenizer and scoring files, and the WebAssembly used by ONNX Runtime and Argon2id. The extension loads these files locally. The optional desktop connector is installed separately by the user.

### Data usage

Disclose these types the extension can handle, including on-device processing.

| Data type | Answer and scope |
| --- | --- |
| Personally identifiable information | Yes. Names and contact details can appear in memories, drafts and imports. |
| Health information | Yes. A person may type or import health details. Health details are never added from memory without the person’s OK. |
| Financial and payment information | Yes. Draft checks can recognise likely payment details, and these details may appear in memories or imports. Income and debt require approval; an ordinary hotel price preference can be added automatically. |
| Authentication information | Yes. Unlock credentials are processed locally. Draft checks can recognise possible passwords and API keys. Raw detected secrets are not saved by the check. |
| Personal communications | Yes. Drafts and user-selected imports may include personal messages. |
| Location | Yes. Memories or drafts can contain places or addresses. Eligible home and work cities can be added automatically; a street address needs approval. No geolocation permission or tracking. |
| Web history | Yes. bleib checks the current supported destination and may record the provider as a source or recipient. It does not access browser history. |
| User activity | Yes. Draft edits and suggestion choices are processed locally to make the extension work. No analytics or keystroke logs. |
| Website content | Yes. bleib reads the draft on a site the person has enabled. Imports are files or copied text the person provides. |

Confirm the limited-use certifications. bleib uses information for the stated purpose, does not sell it or transfer it to advertisers, and does not use it for lending or creditworthiness. The wallet is encrypted in the browser. Permitted details become visible to the AI provider when inserted into its composer, even before Send. Everyday details such as food tastes or preferred answer length can be added automatically when relevant and bleib can verify the account and workspace. Health details, names of people close to the person, sensitive family matters, religion, politics, sexuality, personal finances such as income and debts, and private or unclear details need approval. A street address always needs approval, and Add is manual when the recipient is unclear. An automatic receipt stores a hashed account hint. A connected AI app can receive details under the person's sharing choices and may forward them. No bleib server receives the wallet or drafts. Every passkey setup, unlock and confirmation opens a page on bleib.dev, so bleib’s host sees the IP address and time of that page load; no memories and no passkey secret are stored on or sent to a server.

### Privacy policy

Use [English app privacy](https://bleib.dev/privacy/app/). The German equivalent is [App-Datenschutz](https://bleib.dev/de/datenschutz/app/).

Before submitting, bring both live pages into line with the disclosures above. Include the optional local AI app connection.

- **English** “If you connect a supported AI app, bleib shares only details your choices allow. bleib asks each time before sharing private details. The app may keep or forward what it receives.”
- **Deutsch** „Wenn du eine unterstützte KI-App verbindest, gibt bleib nur Angaben weiter, die du freigegeben hast. Bei privaten Angaben fragt bleib jedes Mal. Die App kann die Angaben behalten oder weitergeben.“

## 4. Store listings

Add English and German. Use the descriptions and search terms in [EDGE-EN.md](EDGE-EN.md) and [EDGE-DE.md](EDGE-DE.md). Partner Center gets the name and localized short descriptions from the manifest. Both short descriptions match the 0.10.4 package.

| Upload | File |
| --- | --- |
| Logo · 300 × 300 PNG | [logo-300.png](logo-300.png). The site's white bleib mark on a charcoal tile. Use for both languages. |
| Small tile · 440 × 280 PNG | [promo-small-440x280.png](../art/promo-small-440x280.png). Duplicate for both languages. |
| Large tile · 1400 × 560 PNG | [promo-large-1400x560.png](../art/promo-large-1400x560.png). Duplicate for both languages. |
| Screenshots · 1280 × 800 PNG | Upload numbers 01–04 in order from [English artwork](../art/en/) and [German artwork](../art/de/). The chat views were captured in a signed-in ChatGPT Temporary Chat. |

## 5. Notes for certification

Smarter suggestions starts on. With bleib unlocked and a supported chat active, an offscreen document runs the packaged Granite model locally, even when the bleib window is closed. Below 8 GB of reported device memory or with **Settings → Suggestions → Smarter suggestions** off, bleib uses its built-in rules. Private details always require Share.

Open bleib from the toolbar. Create your bleib with a passphrase (Use This Passphrase takes the one bleib suggests), save the encrypted backup and recovery kit, and confirm both files. Use **+** in **Your bleib** to add a fictional everyday preference.

For the draft flow, use a dedicated test account for a supported site. Access to the three AI sites is granted at install (each has a switch in **Settings → Chat Access**). Enter a draft that matches the preference. With a recognized recipient, check the automatically added detail using the bleib icon; for a private detail, approve it with Share. Review the receipt in **Activity**. You can inspect the draft without sending it. Import a sample file or review text deliberately copied into bleib. Check restore in a fresh profile. Share any account details with certification reviewers through Partner Center's private notes.

The local AI app connection is optional. Once the Edge Add-ons install is available, copy its ID from `edge://extensions` in Developer mode. **Settings → AIs and tools → Connect an app** includes that ID in its Pilot command. Until the npm package is published, use the pilot tarball.

```sh
npx --package /path/to/bleib-wallet-0.10.0.tgz bleib connect cursor --browser edge --extension-id YOUR_EDGE_EXTENSION_ID
```

The installer pins `chrome-extension://YOUR_EDGE_EXTENSION_ID/` in the Edge host's `allowed_origins`. The scheme is the one Microsoft Edge uses for both store and unpacked extension pages. The Edge app entry and keys are separate from other browsers. See the [pilot guide](../../../docs/pilot/mcp-en.md) and [Microsoft Native Messaging docs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging).
