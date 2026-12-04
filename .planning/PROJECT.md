# bleib

## What This Is

bleib is an open source **AI memory wallet** for people who use more than one AI. Memories live in **your bleib**, encrypted in your browser. bleib suggests relevant everyday details as an **About me** line, and you put them in with **Add**. After two confirmed Adds of the same kind, bleib can offer **Always Add** for that AI when it can verify the same account and workspace. It asks every time before sharing private details. Every share has a receipt. With sync turned on, your devices share your bleib end-to-end encrypted, and AI apps on each computer use it through the extension.

## Core Value

Use the same details with ChatGPT, Claude and Gemini, decide what to share and see what each AI received.

## Business Context

- Start with people who use at least two AIs in an ordinary week, in English and German.
- **Launch everywhere at once, free for users (decided 4 Dec 2026).** bleib launches like a password manager does: browser extensions, the companion for AI apps on your computer, and end-to-end encrypted sync between your devices, all free and open source. bleib pays for hosting.
- Launch in two waves. **Wave 1:** the Chrome, Edge and Firefox extensions, the companion and CLIs, and encrypted sync between the extensions. **Wave 2:** the Claude and ChatGPT connectors and the hosted web wallet for phones, on the same hosted service, once their directory reviews pass.
- The launch test is switching completely: move everything your AIs know about you into bleib, turn provider memory off, and keep getting the same personal help through bleib alone, with receipts.

## Requirements

### Validated

(None yet — ship to validate)

### Active

**Milestone 1: website**
- [ ] A landing site that closely follows roze.ai's structure and pacing: a photo hero that shrinks into a framed panel, a sticky product card that changes scene as you scroll with short headlines beside it and tick navigation, an interactive finale and a minimal footer
- [ ] The site uses bleib's own mark, name, copy and imagery, with none of Roze's text, images, code or brand assets
- [ ] The scenes show exactly what bleib is: your context in one place, permission asked once, receipts ("what your AI saw"), change AI and keep your context, agents propose and you decide
- [ ] "Open source" and "free until you want convenience" are visible near the top
- [ ] Simple single page that links to subpages (How it works, Developers, Pricing, Privacy) and an early-access signup
- [ ] Accessible (WCAG 2.2 AA / BITV 2.0), responsive to phone width, respects reduced motion, works in German and English
- [ ] Deployed to Bunny.net (EU) at bleib.dev

**Milestone 2: browser extension v1**
- [ ] Chrome and Firefox with encrypted browser storage, extension-owned approvals, and a passphrase on both browsers.
- [ ] The first everyday share with each AI uses **Add**, once. After two confirmed one-time Adds of the same eligible kind, offer **Always Add** in chat for the same verified AI account and workspace. Later automatic additions need that scoped choice; with it, add high-confidence everyday matches of those kinds in new chats (founder decision 9). Offer lower-confidence matches for one tap and ask every time for sensitive details. Write the receipt before releasing any detail.
- [ ] Save everyday preferences quietly with Undo. Ask in place about sensitive and unclear details.
- [ ] Read the person’s own provider exports on-device, keep everyday details with one Undo import, and ask before keeping sensitive or uncertain details. Retain paste import.
- [ ] Show receipts, weekly summary, open-format export and deletion. Verify encrypted backups and restore on a fresh profile.
- [x] ~~Before advancing, run the 20-person pilot.~~ Superseded on 4 Dec 2026 by the launch-everywhere decision below.

**Milestone 3: bleib everywhere 1.0 (launch)**
- [ ] Wave 1: Chrome, Edge and Firefox extensions in their stores; the companion and CLIs on Linux and macOS; encrypted sync between the extensions, with Link a Device, removing a lost device and recovery without the original device.
- [ ] Every CLI on a computer reads the synced wallet through the extension over Native Messaging: Claude Code, Codex CLI, Gemini CLI and the other supported AI apps.
- [ ] One encryption format from the first public release: hybrid post-quantum keys (ML-KEM-768 with X25519), with no legacy format.
- [ ] Wave 2: the Claude connector and the ChatGPT app through their directories, and the hosted web wallet for phones.
- [ ] Before go-live: a full QA run and two independent security and privacy reviews, then the founder's go-live decision.

### Out of Scope

- Social coordination ("Nudge") as the first product — needs both people to have bleib, so it starts with an empty network; good later demo
- On-chain permission registry — leaks metadata publicly, conflicts with GDPR erasure, and puts off mainstream and public-sector buyers; signed credentials with a revocation list do the job
- Our own model, chat interface or agent — agents exist (OpenClaw, Hermes, Claude, ChatGPT); bleib sits underneath them
- Payments and agent mandates for purchases — later, building on AP2 / EUDI delegation
- Native phone apps and a Safari extension at launch. Phones use the hosted web wallet and the Claude and ChatGPT apps through connectors. Safari needs a separate Apple build and comes later.
- The companion on Windows at launch. It follows soon after (it needs native work).
- A connector inside the Gemini consumer app at launch. The extension works on gemini.google.com and Gemini CLI is supported at launch; a Gemini app connector follows where Google allows custom apps.
- Keyboard, sealed server, simultaneous phone apps and public relay infrastructure.
- Promising anonymity or legal compliance — we promise evidence only

## Context

- **History:** an October 2026 version ("authority for agents", social coordination via Nudge, on-chain permissions) was built and parked on 29 Oct 2026 after competitor research. Its site, mark, fonts and licensed provider icons are in `_archive/bleib-v0/` (not tracked). bleib.pages.dev currently serves that old site.
- **Market (24 Nov 2026):**
  - Funded closed rivals: Egoist AI Passport ($3M, YC), First Person Labs "Second" ($10M, a16z), Plurality, Vana.
  - Standard: HCP (Stanford + Consumer Reports Loyal Agents), draft 3, public comments until 27 Nov 2026; draft comment in `docs/hcp-comment-draft.md`.
  - Open source with traction: Basic Memory (closest business model; no encryption, consent or receipts), Mem0, Supermemory, Compartment, TotalReclaw.
  - Unclaimed: receipts with the exact content disclosed, consent bound to the real destination, both in an open, user-keyed wallet.
- **Agent ecosystem:** OpenClaw (MIT, about 370k stars, plain-text unencrypted memory, metadata-only audit) and Hermes Agent, which imports OpenClaw workspaces. A local model proxy or OpenClaw's request hook is where the real destination is visible; a plain MCP server can't know which model receives data.
- **Related product:** Fazit (fazit.dev), from the same founders: read-only, offline reports, same principles. Its site was also inspired by roze.ai.

## Constraints

- **Open source**: all wallet code public; free tier never limits privacy — positioning against closed funded rivals
- **Build on established pieces**: HCP grants/logs, OpenClaw workspace format, age + SQLCipher, W3C DPV, ISO 27560, official MCP SDK — speed and credibility
- **Privacy**: local first, no telemetry, we never hold keys that let us read data, fail closed
- **Language**: plain words in the interface; German and English written natively
- **Accessibility**: WCAG 2.2 AA / BITV 2.0 from day one
- **Hosting**: the website is on Bunny.net in the EU (storage in Frankfurt with a Stockholm copy, EU-only delivery; DNS for bleib.dev at Cloudflare since 27 Nov 2026, DNS only), deployed by GitHub Actions from the `live` branch like Fazit. The hosted service (my.bleib.dev: sync, Link a Device, the hosted wallet and connectors) runs on Cloudflare Workers on the paid plan, with storage bound to the EU jurisdiction
- **Brand**: keep the bleib name, the monochrome mark with transparent cutouts and the neutral-glass visual design across the site and extension. Trademark still to be checked.
- **Website licensing**: follow Roze's structure and feel, but no copying of its text, images, code or assets

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Open source wallet, not "what did my agent send?" check | The check is one feature (receipts); the product is the wallet | — Pending |
| Free and open source; pay only for convenience | Bitwarden/Obsidian model; trust beats funded closed rivals | Updated 4 Dec 2026: launch is free for users, sync included |
| Lead with proof (receipts, real destination), not just portability | Portability is crowded and funded; proof is unclaimed | — Pending |
| Be compatible with HCP and run as an e2e provider in the person's trust domain | Standard credibility; spec §4.8 fits our architecture | — Pending |
| Drop on-chain registry for signed credentials + revocation list | Privacy, GDPR, buyer acceptance | — Pending |
| Single-player MVP before social coordination | Day-one value without network effects | — Pending |
| Site follows roze.ai's structure closely with bleib's own assets | Founder preference; proven clarity | — Pending |
| Skip GSD research; use our own reports and the teardown | Research already done today | — Pending |
| v1 ships as an extension-only browser wallet | Encrypted browser storage, extension-owned approvals, and verified backups support a browser install | Decided 25 Nov 2026. Extended 4 Dec 2026: the companion and encrypted sync launch with the extension, and the extension stays the place the wallet lives on each computer |
| Automatic is the primary first-share choice | The founder reversed “Automatic off at launch” on 26 Nov 2026 because people would not use bleib without automatic adding. Each AI still needs consent. Automatic starts with owner-selected everyday details and high-confidence everyday picks. Widening requires independently labelled precision evidence above the 90% lower-bound floor for each need and language. | Decided 26 Nov 2026. Historical: founder decision 9 narrowed it for the browser the same day (next row) |
| Founder decision 9: Always Add only after two confirmed one-time Adds | The first everyday share stays a one-tap choice, and automatic adding is tied to a recipient bleib can verify. The founder recorded no separate reason for the number two. Recorded in `docs/design/blueprints/00-founder-decisions.md` (commit `50e5770`); the threshold is pinned in `wallet/test/always-add.test.ts` | ✓ Decided 26 Nov 2026. The first everyday browser share uses Add, once. After two confirmed one-time Adds of the same eligible kind, the next matching ask can offer Always Add in chat for the same verified AI account and workspace. It switches itself off after 90 days without use. Private details always ask. Local AI apps keep their own approval sheet |
| Import user-selected exports locally | Keep everyday memories with one Undo import. Review sensitive and uncertain memories as a batch. | Updated 26 Nov 2026 |
| Pilot gate before sync, phone and connector | Repeat use and real second-device demand justify investment | Superseded 4 Dec 2026 by "Launch everywhere at once, free" |
| Launch everywhere at once, free for users: extensions, companion and CLIs and encrypted sync in wave 1; the Claude and ChatGPT connectors and the phone web wallet in wave 2 | A complete launch across every surface, like a password manager's, is more credible than a pilot; free keeps trust ahead of funded closed rivals | ✓ Decided 4 Dec 2026 |
| D1 Browsers at launch: Chrome, Edge and Firefox. Safari later | Safari needs a separate Apple extension build and App Store account | ✓ Decided 4 Dec 2026 |
| D2 Companion at launch: Linux and macOS (signed and notarised). Windows soon after | Windows needs native work | ✓ Decided 4 Dec 2026 |
| D3 Gemini: the extension on gemini.google.com and Gemini CLI at launch. A connector inside the consumer Gemini app after launch, or as a preview only where Google allows custom apps | Google limits custom apps by country, age, language and developer mode | ✓ Decided 4 Dec 2026 |
| D4 Phones at launch: the hosted web wallet (installable) plus the Claude and ChatGPT apps through connectors. Native phone apps later | Reaches phones without two native apps and their store reviews | ✓ Decided 4 Dec 2026 |
| D5 A deletion on one device and an offline edit on another: the detail stays out of use until the owner restores it | Never share something the owner deleted | ✓ Decided 4 Dec 2026 |
| D6 Hosting: the Cloudflare Workers paid plan; bleib carries the cost | The free plan's CPU limit is too tight for hybrid encryption on multi-item requests, and sync is free for users | ✓ Decided 4 Dec 2026 |
| D7 Hosted code is published as a clean snapshot on the public line | Keeps "all wallet code public" without publishing working history | ✓ Decided 4 Dec 2026 |
| D8 `main` requires pull requests and the three engineering checks | Nothing reaches `main` unreviewed or red | ✓ Done 4 Dec 2026 |
| D9 Merges into `live` deploy bleib.dev, so the founder merges them | A deploy is an outward action | ✓ Decided 4 Dec 2026 |
| Hybrid post-quantum keys (ML-KEM-768 with X25519) are the only encryption format from the first public release, with no legacy format | Protects against harvest-now-decrypt-later; there are no existing user wallets to migrate. Both algorithms on purpose: if either is broken, the other still protects | ✓ Decided 4 Dec 2026 |
| Licence: app AGPL-3.0-or-later; file format, spec and SDK Apache-2.0 | Keeps the app open against closed hosted forks, as with Fazit, while any AI app can integrate freely | ✓ Decided 24 Nov 2026. The import and rule-pack specifications are published in `spec/` (4 Dec 2026) |
| Automatic minimum by default: bleib shares only what a request needs, chosen locally; the person is asked only for sensitive kinds (health, money, people, location), a new AI, or hosted models for sensitive data; receipts let them check afterwards; rules are optional | Choosing per AI is draining (consent fatigue); password managers fill without asking | ✓ Decided 24 Nov 2026. Historical: in the browser, founder decision 9 (26 Nov 2026) governs when automatic adding starts |
| Naming: the product is "bleib", what's inside is "your memory", and "a password manager" is the comparison; "wallet" only for developers (Developers page, `@bleib/wallet`, code) | One mental model for ordinary readers; "wallet" suggests crypto, the password manager explains the behaviour | ✓ Decided 24 Nov 2026 |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated 4 December 2026*
