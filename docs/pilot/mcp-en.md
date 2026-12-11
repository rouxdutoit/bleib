# Connect bleib to your AI apps

Use the MCP pilot build in Chrome or Microsoft Edge. Keep the browser open in the profile where your bleib lives. You’ll need Node.js 22.12 or newer and one of these apps.

| App | Name for the install command |
| --- | --- |
| Claude Desktop | `claude-desktop` |
| Claude Code | `claude-code` |
| Codex CLI | `codex` |
| Cursor | `cursor` |
| Gemini CLI | `gemini` |

1. Finish setting up bleib, including your recovery kit. Open **Settings → AIs and Tools**.
2. Install the local connector from the supplied pilot package, which `npm pack` makes in `wallet/`. This example uses Claude Code.
   ```sh
   npx --package /path/to/bleib-wallet-0.10.1.tgz bleib connect claude-code
   ```
   In Edge, append `--browser edge --extension-id YOUR_EDGE_EXTENSION_ID`. Copy your ID from **Connect an app** or from `edge://extensions` in Developer mode. When this build is published on npm, use the Pilot command shown in bleib.
3. Under **Connect an app**, choose **Claude Code** and paste the code from the terminal. If you ran the command for this app before, add `--show-code` to see the code again. Select **Connect Claude Code** and allow the browser permission. If the app can’t connect yet, restart the browser and unlock bleib. Keep the connection code private.
4. Restart your AI app. Ask it to use bleib for a specific task, for example “Check bleib for my tea preference before suggesting breakfast.” When the toolbar shows a request, review the exact details. Choose **Allow Once** or, for eligible everyday details, select **Always add these categories** for this app. Ask the app to retry after your choice.

**Activity** shows which details went to the app. Private details always ask. The app can keep or forward what you share. Disconnect an app under **Settings → AIs and Tools** to stop its access to your memories. To also remove bleib, its prompt hook and its rules from that app on this computer, run `bleib disconnect <app>` with the name from the table, the same way you ran the install command. For Edge, add `--browser edge`. bleib’s rules leave the app once it has no bleib connection left for either browser. Once no app uses bleib, `bleib uninstall` removes its connector and browser registration. On Windows it leaves the browser entries in the registry for now. To give an app a new code, run the install command with `--rotate-key`. The app uses the new code at once, so under **Settings → AIs and Tools** choose the app, choose **Disconnect**, connect it again and paste the new code. Until then, bleib still accepts the old code.

Apps on the same computer account can act for one another: an app that runs commands could use another app’s connection. Keep apps that run commands, like Claude Code, Codex, Cursor and Gemini CLI, on Ask.

After a Node.js update, run the same install command again. bleib updates its entry in the app and names the file it changed. If it says the app already has an entry bleib didn’t write, remove that entry and run the command again.

With Codex CLI, the install command also allows bleib’s three tools in Codex. Codex won’t ask before using bleib. bleib asks you before Codex sees anything, unless you chose Always Add for Codex. It always asks before sharing private details like health or money. To remove the connector and this setting, run `bleib disconnect codex` the same way you ran the install command. For Edge, add `--browser edge`.

If an app can’t reach bleib, run `bleib doctor`. It changes nothing. Each `Check` line explains what to do. Most name a command to fix the problem; some need a manual step first.

If the app says bleib is locked, unlock it in the connected browser and ask the app to retry. For a signed Chrome extension, pass `--extension-id` followed by the ID shown at `chrome://extensions`. See the [connector documentation](../architecture/mcp.md) for platform support and tests. ChatGPT Desktop uses a separate route through local plugins.
