# Set up bleib

The npm package and builds from source require Node.js 22.12 or newer. The desktop app bundles Node.js.

## Open your bleib

Open the installed bleib desktop app. Linux opens a system passphrase dialog. On macOS, the companion can use Touch ID when the system unlock item is available. Opening the app takes you straight to your memories. Use **Lock** in either owner view to lock your bleib on this device.

In Chrome or Firefox, choose **Open your bleib** from the extension. The full tab has its own unlock. To let this browser save details and fill drafts, choose **Settings → Connect to bleib** in the extension, then approve the request in the desktop app under **AIs and Tools → Browser connections**. Return to the browser to finish. Each browser profile needs its own approval.

- **Your bleib** groups your memories by kind. Open an entry to edit or delete it. Undo is available during the next ten minutes while the wallet stays unlocked.
- **Review** lets you keep, edit or discard imported and suggested memories.
- **Sharing Requests** shows the exact details and task before you choose **Allow Once** or decline. Sensitive requests ask for your passphrase again. **AIs and Tools** lets you change everyday sharing or disconnect an AI. Always Add ends after 90 days without use.
- **Activity** shows the receipt for each share and the weekly summary. Use **Export Receipts** to save a file with the exact shared text and fingerprints.
- **Settings** has language, browser access, Memory guides, backup, export and deletion. **Export Everything** saves one Markdown file containing your memories and the receipt report. **Delete Everything** asks you to type the confirmation and enter your passphrase. Copies outside this device remain wherever you saved or shared them.

The desktop app uses the private owner socket. The browser tab uses the allowlisted native messaging host. Disconnect all browsers from desktop Settings to revoke their wallet access immediately. Each browser stops its provider scripts the next time it contacts the wallet. Browser-tab sessions expire after 30 minutes or when the wallet locks. Stdio uses a separate private socket for paired tools. Replace old loopback configurations and rotate credentials that may have been exposed. For an interrupted daemon shutdown, stop all bleib processes before removing the empty `writer.lock` directory from the affected wallet.

## Encrypted backup and restore

Choose **Settings → Create Encrypted Backup** and select a new destination file. Confirm with your passphrase or the macOS system prompt. bleib verifies it can open the age archive before showing **Backup verified**. The file can be up to 32 MiB. Save the archive and your recovery kit separately outside the device. bleib keeps no copy of your kit. You can save a new copy of the kit from the desktop app after fresh confirmation.

On a new device, open the desktop app and choose **Restore**. Select the encrypted backup and the kit, then set a passphrase for this device. An already configured browser host can also open the system restore dialogs from the locked owner tab. Alternatively, run `bleib --home <new-directory> restore <backup.age> <kit.txt>`. Restore checks the archive and receipt chain before opening your bleib. It brings back memories, receipts, pending review items and privacy rules. Connect browsers and tools again on the new device. A rule limited to an old tool stays restrictive until you update it.

## Connect an installed tool

In the desktop app or the browser tab, open **AIs and Tools → Installed tools**. Choose the tool, confirm where it will send information and enter your passphrase. bleib adds its own config entry alongside the tool's existing settings. Restart the tool to use the connection.

### Claude Code browser connector

Run `bleib connect claude-code` in the same environment as Claude Code. Running it again for a connected app doesn’t print the code; add `--show-code` to see it. For Claude Code 2.1.334, unset an empty `CLAUDE_CONFIG_DIR` before starting Claude Code so it reads the same home config as bleib. To remove bleib from an app, run `bleib disconnect <app>` with `claude-desktop`, `claude-code`, `codex`, `cursor` or `gemini`. It takes out bleib’s entry, the prompt hook `--learn-rules` added, the app’s key, bleib’s rule block and the bleib-rules skill, and leaves the rest as it was. The rule block and skill stay while the app still has a bleib connection for the other browser. Once no app uses bleib, `bleib uninstall` removes its connector folders and browser registrations. On Windows it leaves the browser entries in the registry for now. Use the same `CLAUDE_CONFIG_DIR` or `CODEX_HOME` and browser option you used to connect. Disconnect the app under **Settings → AIs and Tools** in the extension to revoke its wallet access.

Apps on the same computer account can act for one another: an app that runs commands could use another app’s connection. Keep apps that run commands, like Claude Code, Codex, Cursor and Gemini CLI, on Ask.

If an app can’t reach bleib, run `bleib doctor`. It reads your settings without changing anything. Each line marked Check names the one command that fixes it, such as running `bleib connect <app>` again after a Node.js update.

`bleib connect codex` also lets Codex use bleib's three tools without asking. bleib asks you before Codex sees anything, unless you chose Always Add for Codex. It always asks before sharing private details like health or money. To remove both, run `bleib disconnect codex` with the same browser option you used to connect.

### Manual CLI setup

Start `bleib serve` in one terminal. In a second, run `bleib unlock`.

For a manual integration, register each tool separately. Set the destination to where it sends your information. Use `local` for a model on the same device, `provider:<name>` for the tool’s provider, or `third-party:<name>` for another hosted provider. For hosted providers, include `--model <name>` if you know it.

```sh
bleib pair 'Claude Code' --destination provider:Anthropic
bleib connect
bleib setup claude-code --paired
```

Redeem the one-time code in `connect`, then paste the resulting credential into the hidden prompt in `setup`. You can run `setup <client>` without `--paired` to print the same snippet with a placeholder. Setup prints to standard output. Merge the single `bleib` entry into your existing settings. Keep the credential in a personal config with restricted read access. Use the same `--home` or `BLEIB_HOME` for every bleib command.

| Run | Where to paste | Check the connection |
|---|---|---|
| `bleib setup claude-desktop --paired` | In Claude Desktop open **Settings → Developer → Edit Config** and merge under `mcpServers`. macOS uses `~/Library/Application Support/Claude/claude_desktop_config.json`, Linux uses `~/.config/Claude/claude_desktop_config.json`, and Windows uses `%APPDATA%\Claude\claude_desktop_config.json`. | Restart Claude Desktop and check for the wallet tools. The wallet daemon is supported on Linux and macOS. [Local MCP setup](https://modelcontextprotocol.io/docs/develop/connect-local-servers) |
| `bleib setup claude-code --paired` | Merge into the user-level `mcpServers` object in the file printed by setup. Claude Code also supports project-level `.mcp.json`, which can be checked into version control. | Run `claude mcp get bleib`, then open `/mcp` in a new Claude Code session. [Claude Code MCP](https://code.claude.com/docs/en/mcp) |
| `bleib setup openclaw --paired` | Merge into `mcp.servers` in `~/.openclaw/openclaw.json`. Run `openclaw config file` to locate an overridden path. Use the Gateway on the same machine as bleib. | Run `openclaw mcp probe bleib` and enable the tools for your session if needed. [OpenClaw MCP](https://docs.openclaw.ai/tools/mcp) |
| `bleib setup hermes --paired` | Merge under `mcp_servers` in `~/.hermes/config.yaml` or your active profile's `config.yaml`. | Run `hermes mcp test bleib` and restart the session. [Hermes MCP guide](https://hermes-agent.nousresearch.com/docs/guides/use-mcp-with-hermes) |
| `bleib setup cursor --paired` | Merge under `mcpServers` in `~/.cursor/mcp.json`. Cursor also reads `.cursor/mcp.json` for project settings. | Open **Customize → Tools & MCP** in Cursor and confirm bleib's tools are enabled. Use a local agent session. [Cursor MCP](https://cursor.com/docs/mcp) |

Ask your tool to call `bleib_status` and then `bleib_context_request` with a specific purpose, kind and question. For example, use `{"purpose":"Choose tea","kinds":["preferences"],"question":"Which tea?"}` after importing the demo workspace. Open **Sharing Requests** in either bleib owner app, choose **Allow Once**, then retry the same tool call. The tool receives matching details after the wallet writes its receipt. To allow routine sharing on later requests, choose **Always add these categories**, or switch on **Always Add** for that AI after its first share. bleib asks for a fresh confirmation whenever the matching details are sensitive, owner-private or uncertain.

## Model proxy

The shipped daemon and desktop app use private local sockets. The previous loopback model-proxy setup is disabled. An HTTP integration needs server authentication before it can safely send credentials or prompt text. Ordinary MCP connections over stdio continue to work.
