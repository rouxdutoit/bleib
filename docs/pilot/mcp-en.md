# Connect bleib to your AI apps

Use the MCP pilot build in Chrome on Linux. Keep Chrome open in the profile where your bleib lives. You’ll need Node.js 20 or newer and one of these apps.

| App | Name for the install command |
| --- | --- |
| Claude Desktop | `claude-desktop` |
| Claude Code | `claude-code` |
| Codex CLI | `codex` |
| Cursor | `cursor` |
| Gemini CLI | `gemini` |

1. Finish setting up bleib, including the two recovery files. Open **Settings → AIs and tools**.
2. Install the local connector from the supplied pilot package. This example uses Claude Code.
   ```sh
   npx --package /path/to/bleib-wallet-0.2.0.tgz bleib connect claude-code
   ```
   When this build is published on npm, use `npx @bleib/wallet connect claude-code`.
3. Under **Connect an app**, choose **Claude Code** and paste the code from the terminal. Select **Connect Claude Code** and allow the browser permission. If the app can’t connect yet, restart Chrome and unlock bleib. Keep the connection code private.
4. Restart your AI app. Ask it to use bleib for a specific task, for example “Check bleib for my tea preference before suggesting breakfast.” When the toolbar shows a request, review the exact details. Choose **Allow Once** or enable **Always add these kinds** for everyday details. Ask the app to retry after your choice.

**Activity** shows which details went to the app. Private details always ask. The app can keep or forward what you share. Disconnect an app under **Settings → AIs and tools**. To reconnect it later, run the same command with `--rotate-key` and paste the new code.

If the app says bleib is locked, unlock it in Chrome and ask the app to retry. For an extension with a different ID, pass `--extension-id` followed by the ID shown at `chrome://extensions`. The installer includes macOS, Windows and Firefox paths. This pilot verified the bridge in Linux Chrome with an SDK test client. ChatGPT Desktop uses a separate local plugin route that this installer doesn’t provide.
