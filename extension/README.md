# bleib for Chrome and Firefox

bleib saves ordinary preferences on this device and adds relevant context when you start a chat. Automatic sharing starts only when you explicitly introduce an AI; Allow Once remains one request. Sensitive information and anything bleib cannot confidently classify need approval for each disclosure. Every disclosure has an encrypted receipt.

## Desktop build

From the repository root, a maintainer builds the wallet and extension.

```sh
npm --prefix wallet ci
npm --prefix extension ci
npm --prefix extension run build
npm --prefix wallet run build:desktop
```

On Linux, this produces `extension/dist/desktop/bleib-wallet.deb`. The package includes Node, production wallet dependencies and a launcher. Its declared system dependencies include the C/C++ runtime, Zenity, Secret Service tools and xdg-utils. Install the package using your distribution's graphical installer and open bleib from the application menu.

A new wallet shows recovery material in a system dialog and asks you to save it outside this device, then asks you to choose a passphrase. No recovery kit is automatically stored in a file or keyring. Linux asks for that passphrase in a system dialog when you open bleib. The desktop asks separately before connecting browser hosts or installing login startup. Startup runs the daemon locked. When the desktop opens your wallet in the browser, enter the one-time code shown in the desktop dialog within a minute.

**Recovery → Export Recovery Kit** requires your passphrase for every export. Save the exported copy outside this device together with an encrypted wallet backup. The HTTP wallet has no system-unlock action, and owner sessions expire after 30 minutes. Existing sessions survive another successful unlock.

Old desktop prototypes stored a random unlock secret and recovery key in the login keyring. If bleib finds legacy entries, it asks before replacing your recovery key and explains that the old kit will stop working for the upgraded wallet. It verifies the old wallet, asks you to choose a passphrase and shows the new recovery key once for you to save outside this device. It re-encrypts your notes and history, verifies the new wallet, then removes the superseded files and old keyring items. Cancellation before the switch preserves access with the old key. If cleanup is interrupted after the switch, open bleib with the new passphrase to resume. CLI wallets without legacy entries keep their recovery kits. Copies of the old wallet still open with the old key.

On macOS, the app builder compiles a Security/LocalAuthentication/AppKit helper using `.userPresence` for its unlock item and device-owner authentication before storing or deleting an item. Missing items fall back to a passphrase dialog; cancelled user presence stops the operation. Only an absolute companion path is accepted. **The helper, bundled Node and containing app require Developer ID signing, then notarization before distribution.** The helper has passed syntax parsing here; native Keychain and dialog acceptance remains open. macOS login startup and Windows packaging/Hello remain deferred.

## Browser installation

A release builder supplies the published Chrome ID through `BLEIB_CHROME_EXTENSION_ID` when building the desktop package. First desktop launch then registers that ID. Firefox uses the fixed add-on ID `bleib@bleib.dev`. Signed browser-store installation remains a separate browser-controlled action.

For this unpublished checkout, load `extension/dist/chrome` with Chrome's **Load unpacked**, or load `extension/dist/firefox/manifest.json` using Firefox's **Load Temporary Add-on**. Developer setup still registers the unpacked Chrome ID once.

```sh
node wallet/dist/cli.js browser-install chrome YOUR_EXTENSION_ID
node wallet/dist/cli.js browser-install firefox bleib@bleib.dev
```

For a custom Chromium `--user-data-dir`, pass the same directory as `--browser-profile <directory>`. Use a consistent `--home` for a nondefault wallet. Sandboxed browser packages may need their native-messaging portal integration. Chrome Web Store and AMO signing are release checks.

On first use, read the disclosure in bleib's popup or Settings and choose **Allow bleib to read drafts and memories**. That enables provider scripts for the browser profile. Reload any provider tab that was already open. bleib uses draft text on ChatGPT, Claude and Gemini to match and save preferences. The visible memory entries go to the wallet only when you import them. bleib processes what it reads on this device and can add relevant facts to an AI draft under your wallet sharing choices. [Chrome Web Store disclosure guidance](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq#10-how-do-i-satisfy-the-prominent-disclosure-requirement)

In Settings, clear a site's checkbox under **Quiet saving and filling** to pause both automatic actions on that site. Choose **Stop reading my chats** to withdraw browser access across all three sites, including in tabs that are already open. You can allow access again and reload the provider tabs to resume.

Open bleib's **Settings → Connect Wallet**, approve **Connect Browser** in the owner wallet and return to Settings. Pairing finishes automatically. Each browser profile pairs independently. An upgrade from the prototype requires reconnecting once; old browser credentials are rejected. **Access** revokes provider identities separately.

## First minute

1. Choose **Bring My Memory** once. bleib opens the three provider memory pages and imports recognized visible entries. A login, collapsed memory dialog, topic panel or changed layout still needs your action.
2. Open **Review in Wallet** and choose **Keep All**. Confidently ordinary notes become eligible for sharing. Sensitive and uncertain notes stay private. You can also edit or dismiss entries individually.
3. Type `I prefer aisle seats` in ChatGPT. bleib saves it quietly and shows **Saved · Undo**. It only automatically saves a small, explainable set of ordinary preferences. Other first-person statements enter the encrypted weekly review without an interruption.
4. In a new Claude chat, type `Plan a flight`. On this AI's first disclosure, choose **Review in Wallet**, choose **Share everyday preferences with Claude automatically** and return to **Check Again**. **Allow Once** shares just this request and does not introduce the AI.
5. In later new chats with that AI, bleib automatically adds the matching minimum after you pause typing and shows **Shared when added from bleib · Remove from Draft**. The line starts with **About me:** (**Über mich:** in German), contains only short facts, and sits before your unchanged request. You control Send. Remove from Draft removes only bleib’s line while the draft still matches. It preserves your words and cannot recall the provider’s earlier observation; the receipt remains.

The empty chat supplies no request to match. bleib waits for your first draft instead of releasing a generic profile. **Use from bleib** remains available as an explicit alternative. It asks for your question and previews the exact About-me line followed by those words. Manual filling offers the same context removal.

**Access → Always ask about these kinds** makes any kind private. Each sensitive disclosure asks again, including health, money, people and location. Old ongoing grants cannot bypass this. Optional rules continue to apply. The popup shows the weekly summary and a pending weekly review. Reading it cannot dismiss the reminder; only an authenticated owner visit to Suggestions does.

## Import fallbacks and page changes

ChatGPT's Saved memories or Memory summary, Claude's Your memory, and Gemini's Saved info or Your instructions have account-dependent layouts. Open supported panels to make their contents visible. The manual **Import into bleib** action remains available. Every imported entry retains provider attribution.

If bleib pauses, use **Wallet → Suggestions → Paste memory** with relevant text from the provider's answer or official export. Full export archives are not parsed. A changed page offers a user-sent report link. Leave personal chat text and account identifiers out of public reports.

## Connect installed AI tools

Open **Wallet → Connect Tools**. bleib checks known configuration paths, macOS application bundles and executable names in PATH for Claude Desktop, Claude Code, Cursor, OpenClaw and Hermes. Confirm the displayed destination and choose **Connect**. It preserves other configuration entries and refuses stale, symlinked or already configured targets. The tool may need a restart to load its updated configuration.

## Privacy and limitations

The extension grants access to ChatGPT, Claude and Gemini only, plus native messaging to the local wallet. Only derived per-site credentials persist, in the extension origin’s IndexedDB. The master credential never persists, and content scripts cannot read that database. Ordinary extension storage contains settings only. Notes, maintenance history, consent and receipts stay encrypted in the wallet. Processing uses deterministic local rules. Quiet capture follows a fresh uninterrupted sequence of trusted typing and requires the delayed draft to match; paste, IME composition and unsupported editing sequences do not qualify for automatic capture. Imports and AI replies never become quiet captures.

Firefox declares visible memory entries as website content and chat drafts as personal communications. The provider name passed with the text is browsing activity. Drafts and saved memory can contain identifying, location, health, financial or credential details, so the manifest also declares those categories. The extension reads those details only within drafts or visible memory entries. Mozilla treats transfer to the desktop wallet through native messaging as data transmission. [Firefox consent categories](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/#taxonomy) · [Native messaging consent](https://extensionworkshop.com/documentation/develop/best-practices-for-collecting-user-data-consents/#know-your-privacy-settings)

Provider pages can read context as soon as it reaches their composer. A receipt records that release and does not establish whether you pressed Send or which model eventually processed it. Removing a draft addition cannot recall a provider's earlier observation. Each fact is limited to 12 words and 120 characters; the data line is limited to 280 characters. Closed ordinary fact values and a small set of factual templates are allowed. URLs, markup, code and instruction-like or unclassifiable facts are omitted, with the reason recorded in the receipt.

A plain MCP client supplies its own question and destination declaration. Local filtering restricts the result but cannot establish that those words came from the person's original prompt. The browser path uses the actual draft. Real signed-in page variants and stock OS/keyring behavior remain release acceptance checks. The loopback wallet requires the passphrase to unlock and for each recovery export. Notes and receipts stay encrypted at rest, and Linux keeps new unlock and recovery secrets out of the login keyring. The private owner socket trusts programs running under your OS account. When the wallet is unlocked, they can open an owner session, read receipts, approve sharing, pair or revoke agents, and import notes. Run agents with arbitrary local command access under a separate account or in a sandbox that blocks the wallet and its socket. Credentialed MCP and browser callers lack these owner permissions.

Provider-profile mirroring for phone apps is deferred. Account-wide custom instructions could reach those apps, but reliable writes, account binding and verified removal across all three providers are not established. A mirrored profile would reside with each provider.

## Daily watcher

The daily [workflow](../.github/workflows/extension-watch.yml) uses dedicated synthetic accounts. Every job skips before dependency installation if its secret is absent. Set raw Playwright storage-state JSON as the appropriate Actions repository secret.

| Provider | Secret |
| --- | --- |
| ChatGPT | `BLEIB_WATCH_CHATGPT_STATE` |
| Claude | `BLEIB_WATCH_CLAUDE_STATE` |
| Gemini | `BLEIB_WATCH_GEMINI_STATE` |

Create each state with normal headed login using `npx playwright codegen --save-storage /tmp/bleib-session.json https://chatgpt.com` from this folder, changing the provider URL as needed. Use English provider UI, a clean draft and at least one synthetic saved memory. Store the raw JSON in the secret and delete the temporary file. Refresh expired sessions manually.

The probe uses the checked-in adapters, inserts and clears an unsent synthetic draft, and checks the visible memory surface. Login challenges, CAPTCHA, access blocks and rate limits stop that provider check. Drift issues link to seven-day structural diffs and screenshots reconstructed from element geometry. Provider text, credentials and raw account screenshots are excluded.

To enable agent-drafted fixes, configure Copilot cloud agent and `BLEIB_WATCH_AGENT_TOKEN` with the repository-scoped permissions in GitHub's API docs. Only adapter drift is assigned. Human review and a normal signed store release follow. [GitHub agent API](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api)

## Checks

```sh
npm run typecheck
npm test
npx playwright install chromium firefox
npm run test:browser
```

Tests use local fixtures. Production bundles have three provider host grants. The fixture builds use a separate loopback origin and are excluded from store packages.

## Security release checklist

- Claim `bleib@bleib.dev` on Firefox AMO and check the declared categories in a signed install prompt.
- In the Firefox listing, explain that data in the declared categories is sent to bleib on this device and that, when you allow it, relevant facts can be added to your draft on the AI site.
- Match the Chrome listing and privacy policy to the in-product disclosure. Verify the first-run prompt in a clean store profile.
- Before distributing macOS, bind Keychain operations to the signed bleib app through a dedicated caller with a verified designated code requirement and Team ID. The bundled Node interpreter can run arbitrary scripts, so its signature alone cannot establish the caller. A same-account process can invoke the current lookup helper and receive the passphrase if you approve its genuine OS prompt. On a Developer ID-signed build, verify that direct calls from another same-account process fail before a prompt, and that legitimate lookup, store and delete enforce user presence and handle cancellation. Sign and notarize the helper, runtime and app.
- Test Linux passphrase setup, memory-only recovery, prototype migration, cancellation, locked startup and graphical upgrades.
- Pair each browser profile again after the credential migration and choose automatic sharing explicitly for each AI.
- Treat the page as untrusted presentation: the popover resists hostile CSS but page JavaScript can still hide/remove/restyle it. Pairing, permission decisions and manual Insert confirmations stay in owner/extension pages. In-page removal is not proof that sharing was recalled.
