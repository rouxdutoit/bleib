# bleib for Chrome and Firefox

bleib saves ordinary preferences on this device and adds relevant context when you start a chat. You introduce each AI once. Sensitive information and anything bleib cannot confidently classify need approval for each disclosure. Every disclosure has an encrypted receipt.

## Desktop build

From the repository root, a maintainer builds the wallet and extension.

```sh
npm --prefix wallet ci
npm --prefix extension ci
npm --prefix extension run build
npm --prefix wallet run build:desktop
```

On Linux, this produces `extension/dist/desktop/bleib-wallet.deb`. The package includes Node, production wallet dependencies and a launcher. Its declared system dependencies include the C/C++ runtime, Zenity, Secret Service tools and xdg-utils. Install the package using your distribution's graphical installer and open bleib from the application menu.

The first launch asks to create a wallet, saves and verifies recovery information in your system keyring, creates the encrypted wallet and starts it. Subsequent launches use the keyring. Linux first launch also registers login autostart, disclosed in the creation prompt. You can disable it in your desktop’s startup applications. **Unlock with System** is also available in the local wallet page. The operating system can ask to unlock its keyring. **Recovery → Export Recovery Kit** downloads a separate recovery file after owner authentication.

The keyring copy is on this device. Keep a separate recovery copy and an encrypted wallet backup elsewhere. This build does not put a recovery item in an arbitrary password manager or automatically sync it through iCloud.

On macOS, the same build command creates a .app and compiles a Security/LocalAuthentication helper with user-presence access controls. Build, sign and notarize on macOS before distribution. The macOS helper has passed syntax parsing here and needs native acceptance. Windows packaging and Windows Hello are deferred.

## Browser installation

A release builder supplies the published Chrome ID through `BLEIB_CHROME_EXTENSION_ID` when building the desktop package. First desktop launch then registers that ID. Firefox uses the fixed add-on ID `bleib@bleib.dev`. Signed browser-store installation remains a separate browser-controlled action.

For this unpublished checkout, load `extension/dist/chrome` with Chrome's **Load unpacked**, or load `extension/dist/firefox/manifest.json` using Firefox's **Load Temporary Add-on**. Developer setup still registers the unpacked Chrome ID once.

```sh
node wallet/dist/cli.js browser-install chrome YOUR_EXTENSION_ID
node wallet/dist/cli.js browser-install firefox bleib@bleib.dev
```

For a custom Chromium `--user-data-dir`, pass the same directory as `--browser-profile <directory>`. Use a consistent `--home` for a nondefault wallet. Sandboxed browser packages may need their native-messaging portal integration. Chrome Web Store and AMO signing are release checks.

Open bleib's **Settings → Connect Wallet**, approve **Connect Browser** in the owner wallet and return to Settings. Pairing finishes automatically. Each browser profile pairs independently. **Access** revokes provider identities separately.

## First minute

1. Choose **Bring My Memory** once. bleib opens the three provider memory pages and imports recognized visible entries. A login, collapsed memory dialog, topic panel or changed layout still needs your action.
2. Open **Review in Wallet** and choose **Keep All**. Confidently ordinary notes become eligible for sharing. Sensitive and uncertain notes stay private. You can also edit or dismiss entries individually.
3. Type `I prefer aisle seats` in ChatGPT. bleib saves it quietly and shows **Saved · Undo**. It only automatically saves a small, explainable set of ordinary preferences. Other first-person statements enter the encrypted weekly review without an interruption.
4. In a new Claude chat, type `Plan a flight`. On this AI's first disclosure, choose **Review in Wallet**, approve once and return to **Check Again**.
5. In later new chats with that AI, bleib automatically adds the matching minimum after you pause typing and shows **Added from bleib · Undo**. You control Send. Undo restores the original draft only while it still matches. A receipt remains evidence of the earlier release.

The empty chat supplies no request to match. bleib waits for your first draft instead of releasing a generic profile. **Use from bleib** remains available as an explicit alternative. It asks what you need and offers a preview.

**Access → Always ask about these kinds** makes any kind private. Each sensitive disclosure asks again, including health, money, people and location. Old ongoing grants cannot bypass this. Optional rules continue to apply. The popup shows a weekly summary and at most one review reminder per seven days.

## Import fallbacks and page changes

ChatGPT's Saved memories or Memory summary, Claude's Your memory, and Gemini's Saved info or Your instructions have account-dependent layouts. Open supported panels to make their contents visible. The manual **Import into bleib** action remains available. Every imported entry retains provider attribution.

If bleib pauses, use **Wallet → Suggestions → Paste memory** with relevant text from the provider's answer or official export. Full export archives are not parsed. A changed page offers a user-sent report link. Leave personal chat text and account identifiers out of public reports.

## Connect installed AI tools

Open **Wallet → Connect Tools**. bleib checks known configuration paths, macOS application bundles and executable names in PATH for Claude Desktop, Claude Code, Cursor, OpenClaw and Hermes. Confirm the displayed destination and choose **Connect**. It preserves other configuration entries and refuses stale, symlinked or already configured targets. The tool may need a restart to load its updated configuration.

## Privacy and limitations

The extension grants access to ChatGPT, Claude and Gemini only, plus native messaging to the local wallet. Its browser-local configuration contains a revocable pairing credential. Notes, maintenance history, consent and receipts stay encrypted in the wallet. Processing uses deterministic local rules.

Provider pages can read context as soon as it reaches their composer. A receipt records that release and does not establish whether you pressed Send or which model eventually processed it. Undo removes a draft addition and cannot recall a provider's earlier observation.

A plain MCP client supplies its own question and destination declaration. Local filtering restricts the result but cannot establish that those words came from the person's original prompt. The browser path uses the actual draft. Real signed-in page variants and stock OS/keyring behavior remain release acceptance checks.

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
