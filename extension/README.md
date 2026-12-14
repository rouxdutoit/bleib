# bleib browser extension

bleib is an AI memory wallet for ChatGPT, Claude and Gemini. Your bleib is encrypted in your browser and works with each provider’s Memory switched off.

Open your bleib from the toolbar. Create it with a passphrase, then save the encrypted backup and recovery kit outside the browser. Keep both files somewhere safe. In a fresh profile, **Restore your bleib** accepts those files or an encrypted backup made by the desktop wallet. Set a passphrase for the new browser. Chrome can also use a passkey that supports unlocking encrypted data.

Choose which AIs bleib can work with in Settings. In ChatGPT, Claude and Gemini, bleib can automatically add recognized, relevant everyday details to your draft when the account and, where applicable, workspace are verified. These can include reply style and length, food preferences, a home or work city, family members’ ages and cities, marital status, weekly availability, courses, loyalty programme membership, travel preferences and work tools. The icon at the left of the message box opens the added details so you can remove one, or delete the **About me** line while keeping your message. Removing the same automatic detail twice on one AI teaches bleib to stop adding it there, unless you explicitly set it to Always Add. You can restore it in Settings → Suggestions.

bleib asks before adding health details, names of people close to you, sensitive family matters, religion, politics, sexuality, personal finances such as income and debts, a street address or anything you mark Private. Private details appear in a sealed bleib approval with **Share**, which the chat site cannot read before you share. In Firefox this opens in a small bleib window. To review everyday details before adding, turn on **Ask before adding everyday details** in Settings → Suggestions. If bleib cannot verify the receiving account, it asks instead.

Each share leaves a receipt in Activity. The AI site can read a detail as soon as it appears in the draft, before you send; it may already have read a detail you remove. Stored memories and receipts are encrypted on your device, and bleib collects no telemetry. You can stop reading drafts for a site or withdraw chat access at any time.

Your bleib includes a weekly summary, receipts, a backup reminder, open-format export and a confirmed erase action. Losing or removing a browser profile may also remove your bleib. The encrypted backup and recovery kit restore it without an account.

## AI apps

The [pilot guide](../docs/pilot/mcp-en.md) shows how to connect local AI apps to this wallet. The unpacked Chrome build uses the stable pilot ID by default. Settings → AIs and tools shows a Pilot command with the installed browser ID for each app. Back up first if switching extension identities because the browser stores wallets by extension ID.

## Build and verify

Run `npm ci` in `wallet/` and `extension/`. Prepare the [pinned Granite bundle](#chrome-model). In `extension/`, `npm run build` produces `dist/chrome` and `dist/firefox`. These use only packaged code, local storage and scripting with access to the three supported chat sites. Chat processing starts after the person enables it.

With Python 3 installed, run `npm run package` in `extension/` to build the two desktop store uploads and a Chrome unpacked pilot ZIP in `dist/store/`. `npm run test:package` checks the archive contents. See the [changelog](CHANGELOG.md) for versioning.

The Chrome unpacked build, pilot ZIP and identical `bleib-<version>-chrome-granite.zip` use the public key in `assets/chrome-pilot-key.txt`, which gives them the stable ID `nnipflgljfkimiemoooapbdcldpidiep`. Keep the key and use **Reload** on the existing install to keep its browser-profile storage. A native host used by a separate build can allow-list `chrome-extension://nnipflgljfkimiemoooapbdcldpidiep/`. The browser wallet works independently. Connecting an AI app uses the optional native messaging host. The Chrome Web Store ZIP uses the store’s signing identity. Keep a verified backup and recovery kit before moving between IDs, and check the assigned ID in the dashboard before testing signed installs. [Chrome extension key documentation](https://developer.chrome.com/docs/extensions/reference/manifest/key).

The fixture runners use disposable profiles and local pages. They use the installed Playwright Chromium and Firefox binaries. `PLAYWRIGHT_BROWSERS_PATH` can point to an existing installation.

| Command in `extension/` | Coverage |
| --- | --- |
| `npm run lint` | Shared TypeScript lint rules |
| `npm run typecheck` | Browser and shared wallet contracts |
| `npm test` | Providers, trusted drafting, parsing, manifests and consent |
| `npm run test:browser -- en-US` | Chromium chat and owner workflows in English |
| `npm run test:browser -- de-DE` | Chromium chat and owner workflows in German |
| `npm run test:firefox` | Firefox event page, chat and owner workflows |
| `npm run test:owner` | Setup, recovery, archive interchange, passkey, lifecycle and performance |
| `npm run test:chrome` | Google Chrome Stable smoke, native popup and fixture workflows |
| `npm run test:mcp` | Real Chrome Native Messaging and app consent, using a dedicated test display after the wallet build |
| `npm run test:design` | Shared components, desktop layout and accessibility |

The optional desktop wallet has its own transport and build. See [wallet setup](../wallet/docs/setup.md).

Contact [support@bleib.dev](mailto:support@bleib.dev) for help, [privacy@bleib.dev](mailto:privacy@bleib.dev) about privacy, or [security@bleib.dev](mailto:security@bleib.dev) to report a security issue.

The Firefox listing declares the kinds of information in drafts and approved details. Drafts are processed by bleib on this device. Eligible everyday details may be added automatically; Private details require your approval. The AI site can read an added detail as soon as it enters the draft.

### Chrome model

Every Chrome build includes IBM Granite Embedding Multilingual R2 97M A (12 layers, int8, 96 tokens). In 0.10.4 **Smarter suggestions** starts on, including after an upgrade. Turn it off under **Settings → Suggestions** to use just the built-in picker and task rules. Firefox uses the built-in picker and rules.

With the wallet unlocked and a supported chat active, Chrome starts a worker in an offscreen extension document on devices reporting at least 8 GB of memory. It runs locally even with the bleib window closed. Locking, switching off Smarter suggestions, leaving the last supported chat or five minutes without a model request release the worker. The built-in picker serves drafts during loading and takes over if the worker is unavailable, startup plus first inference exceeds four seconds, or a reply takes over 150 ms.

Fetch the pinned bundle into a cache outside the repository. These commands download the three LFS objects directly.

```sh
cache="$HOME/.cache/bleib-codex-tmp/granite"
commit=aaaada9618297bc73f4b995011379138e0370cf9
bundle=granite-97m-a-int8-96
mkdir -p "$cache"
git init --bare "$cache/models.git"
git --git-dir="$cache/models.git" fetch --depth=1 https://github.com/rouxdutoit/bleib.git models
git --git-dir="$cache/models.git" archive "$commit" "$bundle" | tar -x -C "$cache"
(
  set -eu
  cd "$cache/$bundle"
  for name in onnx/model_dynamic.onnx request-int8.onnx save-int8.onnx; do
    curl --fail --location --retry 3 \
      "https://media.githubusercontent.com/media/rouxdutoit/bleib/$commit/$bundle/$name" -o "$name"
  done
  sha256sum -c SHA256SUMS
)
npm run build
```

The build verifies the pinned checksum manifest and all 19 bundle files before packaging. Set `BLEIB_GRANITE_DIR` to use another cache location. Run `npm run test:model` with Chrome Stable or set `BLEIB_CHROME` to Chrome for Testing. After building both packages, run `npm run test:decisions` in `extension/` for the offline wallet harness. It runs the packaged worker in Node with simulated Chrome messaging and uses the Run V negatives when the training commit is available locally.

The Chrome package includes IBM attribution and the Apache-2.0 licence in `picker/granite/THIRD-PARTY.md` and `picker/granite/UPSTREAM-LICENSE.txt`, alongside the ONNX Runtime and Hugging Face Tokenizers licences. The wallet filters eligible memories before applying the sealed first and second rank floors of 0.82 and 0.94. A model-only match needs at least 0.94 and one unambiguous, eligible everyday memory to qualify for automatic adding. A lower qualifying match asks. The same account, permission, privacy and receipt checks apply to model and rule matches.

### Installation signal on bleib.dev

On Chrome, the top-level HTTPS page at `bleib.dev` can send `{ type: 'bleib-installed' }` to the installed extension’s published ID. The only reply is `{ installed: true, version }`. Firefox writes `data-bleib-installed="true"` on the site's top-level document with a narrowly scoped content script. The marker contains no wallet or browser state. [Chrome messaging allowlist](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable) · [Firefox messaging support](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/externally_connectable)
