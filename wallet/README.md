# bleib wallet

bleib keeps your memories encrypted in the browser extension. The `@bleib/wallet` package installs the `bleib` command, which connects local AI apps to that browser wallet. The extension asks before a first matching disclosure and records what was shared in **Activity**.

## Quick start

You need Node.js 22.12 or newer, an installed AI app, and the [bleib browser extension](https://github.com/rouxdutoit/bleib/blob/main/extension/README.md) in Chrome, Edge or Firefox. Open bleib from the browser toolbar, create or unlock your bleib, and keep the browser open in that profile. Save your encrypted backup and recovery kit somewhere safe outside the browser.

1. Install the CLI. After the package is published on npm, run:

   ```sh
   npm install --global @bleib/wallet
   ```

   To try a supplied 0.10.1 package before publication, run this from the directory containing the tarball instead:

   ```sh
   npm install --global ./bleib-wallet-0.10.1.tgz
   ```

2. In bleib, open **Settings → AIs and Tools → Connect an app** and choose **Claude Code**. In a terminal, run:

   ```sh
   bleib connect claude-code
   ```

   This command defaults to the unpacked Chrome pilot extension. For another Chrome installation, add `--extension-id` and the ID shown in the extension's command. For Edge, add `--browser edge --extension-id` followed by its ID; for Firefox, add `--browser firefox`. The extension shows the command and ID for its own browser; use the same options with the installed `bleib` command. Paste the connection code printed in the terminal into the extension, select **Connect Claude Code**, and allow the browser permission. Keep the code private.

   To connect Codex CLI instead, choose **Codex CLI** in the extension and run `bleib connect codex`, with the same browser options where needed. Repeat the connection step for each app. If an app is already connected, add `--show-code` to display its existing code again. Restart the app after connecting. If it cannot connect, restart the browser, unlock bleib and try again.

3. Check the local setup:

   ```sh
   bleib doctor
   ```

   `doctor` reads the local configuration without changing it; it does not prove that the browser wallet is unlocked or that pairing succeeded. Each `Check` line explains what to do. Most name a command to fix the problem; some need a manual step first. The command exits with status 1 while any line says `Check`.

4. Ask the connected app to use bleib for a specific task. Review the request and its exact details in the extension and choose **Allow Once** if you want to share. Retry the request if needed. Open **Activity** in bleib to see what was shared. Private and sensitive details need a fresh approval each time.

## Disconnect or uninstall

To stop an app's access, open **Settings → AIs and Tools** in the extension and disconnect that app. To also remove bleib from its configuration on this computer, run the matching command:

```sh
bleib disconnect claude-code
bleib disconnect codex
```

Run only the commands for apps you connected. Use the same `--browser` option, `CLAUDE_CONFIG_DIR` or `CODEX_HOME` you used to connect. When all apps are disconnected, remove the local connector and browser registrations:

```sh
bleib uninstall
```

On Windows it leaves the browser entries in the registry for now. This does not delete the browser wallet; manage its backup, export and deletion in the extension.

## Other commands

- `bleib --help` lists the commands. `bleib connect` supports `claude-desktop`, `claude-code`, `codex`, `cursor` and `gemini`.
- To replace an app's connection code, run its connect command with `--rotate-key`. The app uses the new code at once; until you reconnect it in the extension, bleib still accepts the old code. In **Settings → AIs and Tools**, disconnect the app, connect it again and paste the new code.
- After a Node.js update, run the same connect command again. If bleib reports an existing entry it did not write, remove that entry before retrying.
- The [setup guide](docs/setup.md) has browser options, connection details and troubleshooting. Apps running under the same computer account can act for one another; keep command-running apps on Ask.

## Desktop app, coming later

The desktop app and its separate local-wallet commands are not part of this npm quick start. Commands such as `bleib ui`, `bleib init`, `bleib serve`, `bleib unlock`, `bleib import`, `bleib pair` and the receipt commands address the separate desktop wallet, not the browser wallet. Open and manage the wave 1 wallet in the extension instead.

## Development

From `wallet/`, run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Browser fixtures use a locally installed Playwright browser; see the [extension build and verification guide](https://github.com/rouxdutoit/bleib/blob/main/extension/README.md#build-and-verify).
