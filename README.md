# bleib

**One memory for every AI. Kept by you.**

bleib is a free, open source wallet for what your AIs know about you. Your notes stay encrypted on your own device. Any AI app or agent can use them through one local door. You introduce each AI once. bleib then shares the relevant ordinary minimum and asks again for sensitive or private information. Every time something is shared, it writes a receipt: which AI, which model, exactly what, and why.

"bleib" is German for "stay". Your memory stays with you when you change AI.

> In development. It works, it is tested, and it has not yet had an independent security review. Don't trust it with anything you can't afford to lose yet.

## What's here

| Folder | What |
|---|---|
| [`wallet/`](wallet/) | The wallet: encrypted notes, the local MCP door, permissions, plain-word rules, the model proxy, receipts. Start with [`wallet/README.md`](wallet/README.md). |
| [`extension/`](extension/) | Chrome and Firefox save, fill and memory import from ChatGPT, Claude and Gemini. See the [trial install](extension/README.md). |
| [`site/`](site/) | The website, [bleib.dev](https://bleib.dev) (Astro, static). |
| [`docs/`](docs/) | Brief, research, legal notes and drafts. |
| [`.planning/`](.planning/) | Requirements, roadmap and phase plans. |

## Try it

```sh
npm install --global @bleib/wallet
bleib init
```

Then follow [`wallet/README.md`](wallet/README.md) and the [client setup guide](wallet/docs/setup.md) for Claude Desktop, Claude Code, OpenClaw, Hermes and Cursor.

## How it's built

I direct the work and review every change. AI coding assistants (Claude and Codex) write much of the code. Tests enforce the principles: nothing leaves without permission, receipts are written before anything is released, and agents can't widen their own access.

## Licence

- The app uses [AGPL-3.0-or-later](LICENSE), as does everything in this repository unless stated otherwise.
- The specifications in [`spec/`](spec/) cover import format v1 and rule packs v1. They use [Apache-2.0](spec/LICENSE), so any AI app can implement them freely. The encrypted wallet and backup format and the SDK will be published there under Apache-2.0 too.

Neither licence grants rights to the bleib name or logo.

Third-party assets on the website are listed in [`site/CREDITS.md`](site/CREDITS.md).

## Contact

hello@rouxdutoit.com · Security issues: please email rather than opening a public issue.
