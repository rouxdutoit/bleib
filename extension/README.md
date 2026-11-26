# bleib browser extension

bleib is an AI memory wallet for ChatGPT, Claude and Gemini. Your bleib is encrypted in your browser and works with each provider’s Memory switched off.

Open your bleib from the toolbar. Create it with a passphrase, then save the encrypted backup and recovery kit outside the browser. Keep both files somewhere safe. In a fresh profile, **Restore your bleib** accepts those files or an encrypted backup made by the desktop wallet. Set a passphrase for the new browser. Chrome can also use a passkey that supports unlocking encrypted data.

Choose which AIs bleib can work with in Settings. When you type a clear everyday preference, bleib saves it with Undo. Private or unclear details wait for a decision. In a new chat, check the suggested details before adding an **About me** line. bleib writes a receipt before adding the line. The AI’s site can read it as soon as it appears in the draft. Removing it keeps it out of the draft and the site may already have seen it.

The first share asks. Automatic is available for supported accounts after you choose it. Sensitive information always asks. You can stop reading drafts for a site or withdraw all chat access at any time. Providers may keep details they already received.

Your bleib includes a weekly summary, receipts, a backup reminder, open-format export and a confirmed erase action. Losing or removing a browser profile may also remove your bleib. The encrypted backup and recovery kit restore it without an account.

## Build and verify

Run `npm ci` in `wallet/` and `extension/`. In `extension/`, `npm run build` produces `dist/chrome` and `dist/firefox`. These use only packaged code, local storage and scripting with access to the three supported chat sites. Chat processing starts after the person enables it.

With Python 3 installed, run `npm run package` in `extension/` to build the two desktop store uploads and a Chrome unpacked pilot ZIP in `dist/store/`. `npm run test:package` checks the archive contents. See the [changelog](CHANGELOG.md) for versioning.

The Chrome unpacked build and pilot ZIP use the public key in `assets/chrome-pilot-key.txt`, which gives them the stable ID `nnipflgljfkimiemoooapbdcldpidiep`. Keep the key and use **Reload** on the existing install to keep its browser-profile storage. A native host used by a separate build can allow-list `chrome-extension://nnipflgljfkimiemoooapbdcldpidiep/`. This browser wallet needs no native host. The Chrome Web Store ZIP uses the store’s signing identity. Keep a verified backup and recovery kit before moving between IDs, and check the assigned ID in the dashboard before testing signed installs. [Chrome extension key documentation](https://developer.chrome.com/docs/extensions/reference/manifest/key).

The fixture runners use disposable profiles and local pages. They use the installed Playwright Chromium and Firefox binaries. `PLAYWRIGHT_BROWSERS_PATH` can point to an existing installation.

| Command in `extension/` | Coverage |
| --- | --- |
| `npm run typecheck` | Browser and shared wallet contracts |
| `npm test` | Providers, trusted drafting, parsing, manifests and consent |
| `npm run test:browser -- en-US` | Chromium chat and owner workflows in English |
| `npm run test:browser -- de-DE` | Chromium chat and owner workflows in German |
| `npm run test:firefox` | Firefox event page, chat and owner workflows |
| `npm run test:owner` | Setup, recovery, archive interchange, passkey, lifecycle and performance |

The optional desktop wallet has its own transport and build. See [wallet setup](../wallet/docs/setup.md).

Contact [hello@bleib.dev](mailto:hello@bleib.dev) for help, [privacy@bleib.dev](mailto:privacy@bleib.dev) about privacy, or [security@bleib.dev](mailto:security@bleib.dev) to report a security issue.

The Firefox listing declares the kinds of information in drafts and approved details. Drafts are processed by bleib on this device. When you allow a share, only the approved details are added to your draft on the AI site.

The default build uses the packaged hashed-subword picker. To build the experimental Chromium MiniLM tier, use `BLEIB_MINILM=1 npm run build`. It uses a dedicated worker in the owner tab and falls back when the owner tab is closed or the device misses the warm-up or response budget. `BLEIB_NANO=1` additionally enables evaluation of Chrome’s built-in model when the browser reports that it is already available.
