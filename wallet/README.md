# bleib wallet

bleib keeps your notes in an encrypted local wallet. bleib selects short relevant excerpts locally. A paired local app asks before its first matching disclosure. You can allow the exact request once or choose **Always add these categories** for the shown everyday kinds. Always Add for an AI needs one earlier share. Sensitive, private and uncertain content needs approval for each disclosure. Open **Activity** to see what was shared.

## Connect an AI app to the browser wallet

Use `npm pack` to build the local pilot package and follow the guide below. When this build is published, run `npx @bleib/wallet connect claude-code` or select `claude-desktop`, `codex`, `cursor`, or `gemini`. The setup stages a local stdio connector and registers a Native Messaging host, then prints a code for **Settings → AIs and Tools → Connect an app** in bleib. The browser owns the encrypted wallet, approval and receipt. See the [pilot instructions](../docs/pilot/mcp-en.md) for the unpublished package, Chrome extension ID and reconnection steps.

## Try the core loop

Run these from the repository root on Linux or macOS with Node.js 22.12 or newer.

1. Install bleib from npm. Then run `bleib init --recovery-kit /path/to/private-storage/bleib-recovery.txt` and type the confirmation word. Keep the kit outside your wallet and its backups.

   ```sh
   npm install --global @bleib/wallet
   bleib init --recovery-kit /path/to/private-storage/bleib-recovery.txt
   ```

   To build from source instead: `cd wallet && npm ci && npm pack && npm install --global ./bleib-wallet-*.tgz`.

2. Run `bleib serve` in one terminal. In another terminal, unlock and import the synthetic workspace from this repository. `bleib ui` opens the page in your existing unlocked session.

   ```sh
   bleib unlock
   bleib import openclaw ./wallet/test/fixtures/openclaw
   bleib ui
   ```

3. Follow the [client setup guide](docs/setup.md) for Claude Desktop, Claude Code, OpenClaw, Hermes or Cursor. This example declares Claude Code's provider.

   ```sh
   bleib pair 'Claude Code' --destination provider:Anthropic
   bleib connect
   bleib setup claude-code --paired
   ```

4. Ask the client to call `bleib_status`, then `bleib_context_request` with `{"purpose":"Choose tea","kinds":["preferences"],"question":"Which tea?"}`. Open bleib and go to **Sharing Requests**. Review the excerpt and destination, then select **Allow Once**. For eligible everyday details you can instead select **Always add these categories** for this app. Have the client retry the same request if it is still waiting for approval.

5. Open **Activity** in bleib, or run `bleib receipts` and `bleib receipts <receipt-id>`. Open **Settings → AIs and Tools** or use `bleib revoke <agent-name-or-id>` to revoke the connection.

## Other commands

- `bleib --help` lists all commands. Use `--home <directory>` or `BLEIB_HOME` consistently across terminals to use another wallet.
- `bleib import hermes <workspace-or-profile>` reads native `memories/` files or shared workspace memory. For OpenClaw, pass the workspace itself. The importer reads `USER.md`, `MEMORY.md`, and dated notes where present. Imported notes without a recognized category go into **Unsorted private notes**. Classify them in the editor when appropriate. Repeating an import skips previously imported source paths.
- Open **Settings → AIs and Tools → More Sharing Settings** to review and save a plain-word rule such as “Never share health with hosted models.”
- Run `bleib summary` for this week's summary and `bleib verify-receipts` to check the on-disk receipt chain. Use **Export Receipts** or `bleib export-receipts` to export disclosure records with DPV categories and fingerprints.
- Open **Review** to review agent suggestions or paste memories copied from ChatGPT, Claude or Gemini.
- `bleib lock` clears the unlocked session. By default it also ends after 15 minutes without owner activity. Set `bleib serve --idle-minutes <minutes>` to choose another interval.
- To reset a forgotten passphrase, start the daemon and run `bleib recover <kit-file>`. Keep a separate backup of the encrypted wallet as well as the kit.
- `bleib disconnect <app>` removes bleib’s entry, its prompt hook, its key, bleib’s rule block and the bleib-rules skill from claude-desktop, claude-code, codex, cursor or gemini. Use the same `--browser`, `CLAUDE_CONFIG_DIR` or `CODEX_HOME` as when you connected. To stop the app’s access to your memories too, disconnect it under **Settings → AIs and Tools** in bleib.
- `bleib uninstall` removes bleib’s connector folders and its browser registrations once every app is disconnected. On Windows it leaves the browser entries in the registry for now.
- `bleib doctor` checks bleib, the browser connections and your AI apps without changing anything. Each line marked Check names the command that fixes it, and the command exits with 1 while any line says Check.
- `bleib connect` prints local stdio settings. Stdio keeps `BLEIB_AGENT_TOKEN` between the paired app and the wallet’s private Unix socket.

## Browser extension

Use the wallet from this checkout with the [Chrome and Firefox extension](../extension/README.md). Its browser-owned connection flow asks for one owner confirmation and completes without copying a pairing code. The native companion connects over the owner socket. Browser providers have separate sharing choices in **AIs and Tools**. A browser receipt records the draft text released to the named site.

The Linux desktop package is built with `npm run build:desktop`. It bundles Node and a native GTK window using packaged owner assets. Enter your passphrase in the system dialog to open your bleib. The macOS app uses an AppKit window and a Keychain helper with user-presence controls. Signing and native acceptance are release gates. [Desktop install and first-run guide](../extension/README.md)

The build reads the licence supplied with the Node.js distribution next to its `bin/` directory. If Node is installed in another layout, set `BLEIB_NODE_LICENSE` to the matching Node.js licence file. The desktop resources carry that licence and bleib's licence. Both the npm and desktop packages carry `dist/THIRD-PARTY-NOTICES.txt` for the bundled MCP runtime. The desktop owner UI has a separate notice alongside its assets.

**AIs and Tools → Installed tools** detects supported configurations and writes setup entries after confirmation. **More Sharing Settings** can mark any kind private. **Activity** includes the weekly summary and **Changes to your memories**.

## Data and access

The wallet stores encrypted Markdown and an encrypted journal under `~/.bleib/`. Each answer contains at most two locally matching excerpts, with no more than one per category. Always Add stays off until you turn it on for that AI and destination, and turning it on requires an actual earlier share; receipt history alone never turns it on. Owner-private kinds, notes and uncertain classifications require fresh approval. Every receipt records the stated purpose. Optional remembered grants lapse after 90 days without a disclosure; ordinary automatic eligibility still follows the recorded AI introduction. Sensitive categories use single-request approval even when older ongoing grants exist. Approvals are made under **Sharing Requests** in bleib. Supported clients also show a prompt that points there.

Ordinary pairings produce declared receipts. Proxy pairings record the observed provider, host, model and exact request fingerprint. The receipt records the exact text prepared for release and is saved before handoff. The authenticated checkpoint detects missing receipted history. Comparing a complete restored snapshot with a previous export requires keeping that export separately. The shipped CLI and desktop use private Unix sockets. Treat other software running in your OS account as having the same access you do, and isolate agents that can execute arbitrary local commands.

## Development

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

## Security boundary

The private socket serves the desktop app and CLI. The extension opens its owner tab through its allowlisted native host and keeps its authorized session in memory. The daemon requires fresh confirmation for sensitive approvals, exports, backups, installed-tool connections and deleting everything. Linux keeps unlock and recovery secrets out of the login keyring. The agent socket is separate from the owner socket and checks directory ownership and socket permissions before sending a credential. Programmatic loopback HTTP needs an independently authenticated transport before use outside local development. Replace old HTTP configurations with stdio and revoke any credentials that might have been sent to another local process.

The private Unix owner socket trusts all programs running under your OS account. While your wallet is unlocked, those programs can open an owner session, read receipts, approve sharing, pair or revoke agents, and import notes. The socket requires the passphrase for unlock and the recovery identity for passphrase reset. Run agents that can execute arbitrary local commands under a separate OS account or in a sandbox that blocks the wallet and its socket.

### Backups and authorization

New encrypted backups include a format version and preserve browser insertion and observed-send records and hosted receipt chains. Keep the original encrypted backup and its recovery kit until you have opened it in the reader you plan to use. Older releases require the compatible reader from this source.

The local wallet authenticates its most recent authorization state as well as its receipt head. A complete rollback of the wallet and its checkpoints requires an independent record of the latest state to detect.

Codex CLI receives its local managed rules block. Gemini CLI and Claude Code use app-specific skill folders. An older copy of `~/.agents/skills/bleib-rules` or a project’s `.agents/skills/bleib-rules` can still be read by both Codex and Gemini. Review and remove that old copy if you used an earlier build.
