# bleib for Chrome and Firefox

Save preferences from ChatGPT, Claude, and Gemini into your encrypted local wallet. Review what can be used by each AI and see the exact text in your draft before sending it.

## Install from this checkout

The trial build runs on desktop Linux or macOS with Node 20 or later and the wallet from this checkout.

1. Build both packages from the repository root.

   ```sh
   npm --prefix wallet ci
   npm --prefix wallet run build
   npm --prefix extension ci
   npm --prefix extension run build
   ```

2. For a new wallet, run `node wallet/dist/cli.js init` and follow the recovery kit prompts. Run `node wallet/dist/cli.js serve` and leave that terminal open.

3. Load the extension in one or both browsers.

   | Browser | Load | Register the local companion |
   | --- | --- | --- |
   | Chrome or Chromium | Open `chrome://extensions`, turn on Developer mode, select **Load unpacked**, and choose `extension/dist/chrome`. Copy bleib's extension ID on that page. | `node wallet/dist/cli.js browser-install chrome YOUR_EXTENSION_ID` |
   | Firefox 140 or later | Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on**, and choose `extension/dist/firefox/manifest.json`. Reload it after Firefox restarts. | `node wallet/dist/cli.js browser-install firefox bleib@bleib.dev` |

   A Chromium launch using a custom `--user-data-dir` should supply the same directory to the installer with `--browser-profile <directory>`. Pass the same `--home` to every wallet command if you use a nondefault wallet. The registration uses standard per-user directories for unconfined desktop browsers. A sandboxed Firefox distribution can require integration with its packaging portal.

4. Open bleib from the toolbar and select **Settings → Get Pairing Code**. Unlock the local wallet page, choose **Create Pairing Code**, and paste the code into the extension settings. Select **Pair**. Repeat with a fresh code for another browser profile. **Access** in the wallet can revoke any of the three browser identities independently. If you move the checkout or Node executable, run registration again.

## First save and fill

1. Type `I prefer aisle seats` in a ChatGPT message box. After you stop typing, choose **Save** on the bleib suggestion.
2. Open **Review in Wallet**, choose **Make available for sharing**, then select **Save**. This makes the note eligible for an AI to ask. The note still needs per-AI permission.
3. Open an empty Claude or Gemini chat. Choose **Use from bleib**, leave the kind on **Preferences**, enter `aisle` as the optional topic, and select **Preview**.
4. On the first request, choose **Review in Wallet**, inspect the text and destination, and select **Allow Once** or **Always for …**. Return to the bleib preview tab and choose **Check Again**.
5. Select **Insert** when the exact draft looks right. The provider can read it as soon as it is in the draft. You control the provider's Send button. **Receipts** in the wallet shows the exact released text, site identity, time, kind, and consent decision.

The current build offers at most one save prompt per site every 12 hours in each browser profile. **Not Now** dismisses it. **Never on This Site** disables suggestions there until re-enabled in Settings. bleib pauses on unrecognized surfaces and offers a report link you can open and send yourself. Include the browser, provider and generic page type. Leave out chat text and account identifiers.

## Import provider memories

- **ChatGPT** · Open Settings → Personalization → Memory, then open Saved memories or the memory summary. [ChatGPT memory controls](https://help.openai.com/en/articles/8590148-memory-in-chatgpt)
- **Claude** · Open Settings → Your Claude → Manage beside Your memory. On some accounts this is under Memory or Capabilities. For a panel showing one topic at a time, open the topic to make its contents visible. [Claude memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- **Gemini** · Open Your instructions for Gemini or Saved info from Settings. [Gemini memory controls](https://support.google.com/gemini/answer/16598625)

On a recognized view, choose **Import into bleib**. Confirm, then choose **Review in Wallet**. Each entry is marked with its provider and offers **Save**, **Edit**, and **Not Now**. Imported notes start private. Edit a saved note in the wallet to make it available for sharing. The extension reads only the supported, visible entries, so open other topic panels individually if the provider splits them.

If the provider's layout pauses, use **Wallet → Suggestions → Paste memory**. Ask the provider what it remembers about you, copy the relevant lines, choose the provider, and add the text for review. You can also copy relevant text from an official account export. The wallet reads pasted text and does not parse entire export archives. [ChatGPT export](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) · [Claude memory export](https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude) · [Google Takeout](https://takeout.google.com/)

## Permissions and privacy

bleib runs on the three provider sites so it can notice an explicit preference in your draft, insert approved text, or read visible provider memory entries when you choose Import. Native messaging connects to the local wallet. Browser-local storage holds a revocable pairing credential and prompt settings. The wallet encrypts notes, approvals and receipts on disk. There are no bleib servers, analytics or remotely delivered rules. The browser build never reads full chat histories or uses cookies. Use **Manage Access in Wallet** to revoke a provider identity and remove the extension to clear its browser-local configuration.

The wallet records a release to the draft boundary. If the page changes between the receipt write and the browser edit, the extension stops and tells you if a receipt already exists. A receipt does not attest to whether you pressed Send, the provider processed a request, or a particular model was selected.

## Daily compatibility watcher

[The workflow](../.github/workflows/extension-watch.yml) runs daily on the default branch or via **Run workflow** there. Each provider job skips before installing dependencies when its secret is absent.

1. Make dedicated test accounts. Use the normal sign-in flow in a headed Playwright session and put one synthetic preference in each provider's memory. The watcher expects an empty chat draft, an English provider UI and at least one synthetic saved item. Keep personal and production data out of these profiles.
2. From `extension/`, run `npx playwright codegen --save-storage /tmp/bleib-one-provider.json https://chatgpt.com` (use the relevant base URL for each account). Sign in normally and close the browser to save state. Set the corresponding **Actions repository secret** to the raw JSON. Refresh the secret manually as the session expires, and delete the temporary file when finished. Treat the JSON like a password.

   | Provider | Secret |
   | --- | --- |
   | ChatGPT | `BLEIB_WATCH_CHATGPT_STATE` |
   | Claude | `BLEIB_WATCH_CLAUDE_STATE` |
   | Gemini | `BLEIB_WATCH_GEMINI_STATE` |

3. Optionally enable Copilot cloud agent for the repository and add `BLEIB_WATCH_AGENT_TOKEN`. GitHub requires a user token and the repository-scoped permissions listed in its API docs. The agent receives confirmed adapter drift issues only. Review the draft PR and its offline fixtures before merging and performing a normal signed store release. [GitHub agent API](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api)

The probe uses the same adapters and insertion code as bleib. It inserts a synthetic message into a verified empty editor, clears it and checks the memory surface. It sends no chat. If a login, CAPTCHA, rate-limit or access block appears, the provider job stops and reports it. An open issue links to the workflow's seven-day artifact. It includes a DOM-structure diff and a redacted layout screenshot made from element geometry. Provider text, raw HTML, account screenshots and credentials stay out of diagnostics. Use manual checks or user reports if a provider does not allow automated checks. The workflow can still file issues without a coding-agent token.

## Development checks

```sh
npm run typecheck
npm test
npx playwright install chromium firefox
npm run test:browser
```

Tests use local fixtures. The production bundle has exactly three provider grants. The fixture build is generated separately and only loads the dedicated loopback fixture origin. Do not package `dist/fixture-*` or `dist/watcher` for stores.
