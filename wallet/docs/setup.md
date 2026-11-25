# Set up bleib

## Open your bleib

Open the installed bleib desktop app. Linux opens a system passphrase dialog. On macOS, the companion can use Touch ID when the system unlock item is available. Opening the app takes you straight to your memories. Use **Lock** in either owner view to lock your bleib on this device.

In Chrome or Firefox, choose **Open your bleib** from the extension. The full tab has its own unlock. To let this browser save details and fill drafts, choose **Settings → Connect to bleib** in the extension, then approve the request in the desktop app under **AIs and tools → Browser connections**. Return to the browser to finish. Each browser profile needs its own approval.

- **Your bleib** groups your memories by kind. Open an entry to edit or delete it. Undo is available during the next ten minutes while the wallet stays unlocked.
- **Review** lets you keep, edit or discard imported and suggested memories.
- **Sharing requests** shows the exact details and task before you choose **Allow Once** or decline. Sensitive requests ask for your passphrase again. **AIs and tools** lets you change everyday sharing or disconnect an AI. Automatic sharing expires after 90 days without use.
- **Receipts** shows each share and the weekly summary. Use **Export receipts** to save a file with the exact shared text and fingerprints.
- **Settings** has language, browser access, Memory guides, backup, export and deletion. **Export everything** saves one Markdown file containing your memories and the receipt report. **Delete everything** asks you to type the confirmation and enter your passphrase. Copies outside this device remain wherever you saved or shared them.

The desktop app uses the private owner socket. The browser tab uses the allowlisted native messaging host. Disconnect all browsers from desktop Settings to revoke their wallet access immediately. Each browser stops its provider scripts the next time it contacts the wallet. Browser-tab sessions expire after 30 minutes or when the wallet locks. The HTTP listener keeps the existing MCP, stdio, tool credential and proxy routes. Existing client URLs and credentials continue to work. For an interrupted daemon shutdown, stop all bleib processes before removing the empty `writer.lock` directory from the affected wallet.

## Encrypted backup and restore

Choose **Settings → Create encrypted backup** and select a new destination file. Confirm with your passphrase or the macOS system prompt. bleib verifies it can open the age archive before showing **Backup verified**. The file can be up to 32 MiB. Save the archive and your recovery kit separately outside the device. bleib keeps no copy of your kit. You can open the kit in the desktop app with fresh confirmation.

On a new device, open the desktop app and choose **Restore**. Select the encrypted backup and the kit, then set a passphrase for this device. An already configured browser host can also open the system restore dialogs from the locked owner tab. Alternatively, run `bleib --home <new-directory> restore <backup.age> <kit.txt>`. Restore checks the archive and receipt chain before opening your bleib. It brings back memories, receipts, pending review items and privacy rules. Connect browsers and tools again on the new device. A rule limited to an old tool stays restrictive until you update it.

## Connect an installed tool

In the desktop app or the browser tab, open **AIs and tools → Installed tools**. Choose the tool, confirm where it will send information and enter your passphrase. bleib adds its own config entry alongside the tool's existing settings. Restart the tool to use the connection.

### Manual CLI setup

Start `bleib serve` in one terminal. In a second, run `bleib unlock`.

For a manual integration, register each tool separately. Set the destination to where it sends your information. Use `local` for a model on the same device, `provider:<name>` for the tool’s provider, or `third-party:<name>` for another hosted provider. For hosted providers, include `--model <name>` if you know it.

```sh
bleib pair 'Claude Code' --destination provider:Anthropic
bleib connect
bleib setup claude-code --paired
```

Redeem the one-time code in `connect`, then paste the resulting tool credential into the hidden prompt in `setup`. You can run `setup <client>` without `--paired` to print the same snippet with a placeholder. Setup prints to standard output. Merge the single `bleib` entry into your existing settings. Keep the credential in a personal config with restricted read access. Use the same `--home` or `BLEIB_HOME` for every bleib command.

| Run | Where to paste | Check the connection |
|---|---|---|
| `bleib setup claude-desktop --paired` | In Claude Desktop open **Settings → Developer → Edit Config** and merge under `mcpServers`. macOS uses `~/Library/Application Support/Claude/claude_desktop_config.json`, Linux uses `~/.config/Claude/claude_desktop_config.json`, and Windows uses `%APPDATA%\Claude\claude_desktop_config.json`. | Restart Claude Desktop and check for the wallet tools. The wallet daemon is supported on Linux and macOS. [Local MCP setup](https://modelcontextprotocol.io/docs/develop/connect-local-servers) |
| `bleib setup claude-code --paired` | Merge into the user-level `mcpServers` object in `~/.claude.json`. Claude Code also supports project-level `.mcp.json`, which can be checked into version control. | Run `claude mcp get bleib`, then open `/mcp` in a new Claude Code session. [Claude Code MCP](https://code.claude.com/docs/en/mcp) |
| `bleib setup openclaw --paired` | Merge into `mcp.servers` in `~/.openclaw/openclaw.json`. Run `openclaw config file` to locate an overridden path. Use the Gateway on the same machine as bleib. | Run `openclaw mcp probe bleib` and enable the tools for your session if needed. [OpenClaw MCP](https://docs.openclaw.ai/tools/mcp) |
| `bleib setup hermes --paired` | Merge under `mcp_servers` in `~/.hermes/config.yaml` or your active profile's `config.yaml`. | Run `hermes mcp test bleib` and restart the session. [Hermes MCP guide](https://hermes-agent.nousresearch.com/docs/guides/use-mcp-with-hermes) |
| `bleib setup cursor --paired` | Merge under `mcpServers` in `~/.cursor/mcp.json`. Cursor also reads `.cursor/mcp.json` for project settings. | Open **Customize → Tools & MCP** in Cursor and confirm bleib's tools are enabled. Use a local agent session. [Cursor MCP](https://cursor.com/docs/mcp) |

Ask your tool to call `bleib_status` and then `bleib_context_request` with a specific purpose, kind and question. For example, use `{"purpose":"Choose tea","kinds":["preferences"],"question":"Which tea?"}` after importing the demo workspace. Open **Sharing requests** in either bleib owner app, choose **Allow Once**, then retry the same tool call. The tool receives matching details after the wallet writes its receipt. To allow routine sharing on later requests, choose **Allow and turn on Automatic** or switch on **Automatic** for that AI after its first share. bleib asks for a fresh confirmation whenever the matching details are sensitive, owner-private or uncertain.

## Observe the model destination

Use a client whose model base URL can point at loopback and which preserves MCP tool-result text in its model request. Set either or both full upstream endpoints in the environment of `bleib serve`.

| Protocol | Upstream endpoint | Provider name and upstream secret |
|---|---|---|
| OpenAI chat completions | `BLEIB_OPENAI_UPSTREAM=https://api.openai.com/v1/chat/completions` | `BLEIB_OPENAI_PROVIDER` defaults to OpenAI. Set `BLEIB_OPENAI_API_KEY` for the upstream. |
| Anthropic messages | `BLEIB_ANTHROPIC_UPSTREAM=https://api.anthropic.com/v1/messages` | `BLEIB_ANTHROPIC_PROVIDER` defaults to Anthropic. Set `BLEIB_ANTHROPIC_API_KEY` for the upstream. |

Use HTTPS for hosted endpoints. Use a literal loopback address such as `http://127.0.0.1:11434/v1/chat/completions` for a model served on your device. Restart the daemon if you change its upstream settings.

Pair with `--via-proxy openai` or `--via-proxy anthropic`. In the client, use the `modelProxy` base URL printed by `bleib connect` and the paired credential as the client-side API key. Send OpenAI requests to `/v1/chat/completions` with a bearer credential and Anthropic requests to `/v1/messages` with `x-api-key` or a bearer credential. Keep the upstream key in the daemon environment.

For an approved request, keep the opaque bleib reference as the entire text of a tool result. The proxy inserts the note, writes an observed receipt, then starts the upstream request. References work once and expire after ten minutes or on lock. When a request replays a used or expired reference, the proxy inserts a short notice in place of the excerpt. To share again, ask the wallet for another reference. Clients that rewrite tool-result text can use ordinary MCP pairing with declared receipts.

A model or endpoint conflict blocks the request. Open **Sharing requests** to see which tool was blocked. Open **Receipts** for the observed host, provider, model, and request fingerprint. An observed receipt records a dispatch attempt; the upstream can still reject the request or the connection can fail.
