# Set up bleib

The npm package needs Node.js 22.12 or newer. Install and open the [bleib browser extension](https://github.com/rouxdutoit/bleib/blob/main/extension/README.md), create or unlock your bleib, and keep that browser profile open. Your encrypted memories, approvals and receipts belong to the extension. Save an encrypted backup and recovery kit outside the browser.

## Connect an AI app

Follow the [quick start](../README.md#quick-start) to install the CLI. In the extension, choose **Settings → AIs and Tools → Connect an app**, then choose the app. Run the corresponding `bleib connect <app>` command in the same environment as the app and paste the terminal's code into the extension. Select **Connect** for that app, allow the browser permission, and restart the app. Keep the code private.

| AI app | Command name |
| --- | --- |
| Claude Desktop | `claude-desktop` |
| Claude Code | `claude-code` |
| Codex CLI | `codex` |
| Cursor | `cursor` |
| Gemini CLI | `gemini` |

The default command targets the unpacked Chrome pilot ID. For a different Chrome extension ID, add `--extension-id` followed by the ID shown in the extension. For Edge, add `--browser edge --extension-id` followed by its ID. For Firefox, add `--browser firefox`. The extension shows the browser and ID in its command. Use those options with the installed `bleib` command. Use one connected profile per browser: profiles sharing a connector can replace its local endpoint.

Running connect again for an already connected app normally does not print the code; add `--show-code` to see it. After a Node.js update, run the same connect command again. If the app cannot connect, restart the browser, unlock bleib and retry. For Claude Code 2.1.334, unset an empty `CLAUDE_CONFIG_DIR` before starting Claude Code so it reads the same home config as bleib.

To replace a code, add `--rotate-key` to the same connect command. The app uses the new code at once; until you reconnect it, bleib still accepts the old code. In **Settings → AIs and Tools**, disconnect the app, connect it again and paste the new code.

Apps on the same computer account can act for one another: an app that runs commands could use another app’s connection. Keep apps that run commands, like Claude Code, Codex, Cursor and Gemini CLI, on Ask.

`bleib connect codex` also lets Codex use bleib's three tools without asking. bleib asks before Codex sees a matching detail unless you chose Always Add for Codex. Private and sensitive details always need fresh approval.

## Check and remove a connection

If an app cannot reach bleib, run `bleib doctor`. It reads your settings without changing anything. Each line marked Check explains what to do. Most name a command to fix the problem; some need a manual step first. It checks local configuration, not whether the extension is unlocked or the pairing is complete.

To stop an app's access, disconnect it under **Settings → AIs and Tools** in the extension. Run `bleib disconnect <app>` with one of the command names above to also remove bleib’s entry, the prompt hook `--learn-rules` added, the app’s key, bleib’s rule block and the bleib-rules skill. It leaves unrelated settings in place. The rule block and skill stay while the app still has a bleib connection for the other browser. Use the same `--browser`, `CLAUDE_CONFIG_DIR` or `CODEX_HOME` as when you connected.

Once no app uses bleib, `bleib uninstall` removes its connector folders and browser registrations. On Windows it leaves the browser entries in the registry for now. It does not erase the wallet in the extension.

## Use your browser wallet

Ask the connected app to use bleib for a specific task. When bleib has a matching detail, review the request and exact content in the extension, and choose **Allow Once** if you want to share. Retry the request if needed. For eligible everyday categories, the approval can offer **Always add these categories** for that app. Private and sensitive details ask each time. **Activity** shows what was shared. An app may keep or forward information it receives.

The desktop app and the separate local-wallet setup are coming later. `bleib ui`, `bleib init`, `bleib serve`, `bleib unlock` and related local-wallet commands do not open or manage the browser wallet.
