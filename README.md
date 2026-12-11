# bleib

**One memory for every AI. Kept by you.**

bleib is a free, open source wallet for what your AIs know about you. Your notes stay encrypted on your own device. Any AI app or agent can use them through one local door. You introduce each AI once. bleib then shares the relevant ordinary minimum and asks again for sensitive or private information. Every time something is shared, it writes a receipt: which AI, which model, exactly what, and why.

"bleib" is German for "stay". Your memory stays with you when you change AI.

> In development. The security and privacy review identified release blockers. Local changes still need signed-package and production acceptance.

## What's here

| Folder | What |
|---|---|
| [`wallet/`](wallet/) | The wallet: encrypted notes, the local MCP door, permissions, plain-word rules, the model proxy, receipts. Start with [`wallet/README.md`](wallet/README.md). |
| [`extension/`](extension/) | Chrome and Firefox save, fill and memory import from ChatGPT, Claude and Gemini. See the [trial install](extension/README.md). |
| [`site/`](site/) | The website, [bleib.dev](https://bleib.dev) (Astro, static). |
| [`docs/`](docs/) | Brief, research, legal notes and drafts. |
| [`.planning/`](.planning/) | Requirements, roadmap and phase plans. |

## Try it

Open and set up bleib in the browser extension. After the CLI package is published, install it with:

```sh
npm install --global @bleib/wallet
```

Then follow the [`wallet/README.md`](wallet/README.md) to connect Claude Code, Codex CLI or another supported AI app to your browser wallet.

## How it's built

I direct the work and review every change. AI coding assistants (Claude and Codex) write much of the code. Tests enforce the principles: nothing leaves without permission, receipts are written before anything is released, and agents can't widen their own access.

## Licence

- The app uses [AGPL-3.0-or-later](LICENSE), as does everything in this repository unless stated otherwise.
- The specifications in [`spec/`](spec/) cover import format v2 and rule packs v1. They use [Apache-2.0](spec/LICENSE), so any AI app can implement them freely. The encrypted wallet and backup format and the SDK will be published there under Apache-2.0 too.

Neither licence grants rights to the bleib name or logo.

Third-party assets on the website are listed in [`site/CREDITS.md`](site/CREDITS.md).

## Contact

hello@rouxdutoit.com · Security issues: please email rather than opening a public issue.

### Building these sources

The browser extension uses Node 24.22.2 for the release build. Install the pinned dependencies with `npm ci` in `wallet/` and `extension/`. Run `npm run package` from `extension/` to build Chromium and Firefox packages and regenerate the third-party notices. Run `npm run test:package` there to check the archives. From the repository root, `extension/tools/amo-source.sh HEAD` creates the Firefox source archive from the selected commit. Its build instructions and source revision are included.

Run `npm pack` from `wallet/` to build the local connector package. See the wallet README for native build requirements. The AGPL licence, dependency notices and any applicable third-party asset terms travel with the respective source or package. The optional model has its own files and terms.
