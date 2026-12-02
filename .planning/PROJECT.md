# bleib

## What This Is

bleib is an open source **AI memory wallet** for people who use more than one AI. Memories live in **your bleib**, encrypted in your browser. bleib adds chosen everyday details as an **About me** line once you enable Automatic for an AI. It suggests other relevant details and asks before sharing private ones. Every share has a receipt.

## Core Value

Use the same details with ChatGPT, Claude and Gemini, decide what to share and see what each AI received.

## Business Context

- Start with people who use at least two AIs in an ordinary week. Recruit 20 across English and German and measure repeat use through voluntary interviews.
- Keep the browser wallet, encrypted file backup and restore free and open source. Test paid end-to-end encrypted sync after the pilot demonstrates repeat use.
- Test a single phone route with the retained cohort. Promote a connector only if real use and a viable distribution route justify it.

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
- [ ] Ask on the first share with each AI. Offer Automatic as the primary choice. Add owner-selected everyday details and high-confidence everyday matches in new chats. Offer lower-confidence matches for one tap and ask every time for sensitive details. Write the receipt before releasing any detail.
- [ ] Save everyday preferences quietly with Undo. Ask in place about sensitive and unclear details.
- [ ] Read the person’s own provider exports on-device, keep everyday details with one Undo import, and ask before keeping sensitive or uncertain details. Retain paste import.
- [ ] Show receipts, weekly summary, open-format export and deletion. Verify encrypted backups and restore on a fresh profile.
- [ ] Before advancing, run the 20-person pilot. Require at least 12 of 20 to prefer the result and at least 8 of 20 to use bleib unprompted in week two.

### Out of Scope

- Social coordination ("Nudge") as the first product — needs both people to have bleib, so it starts with an empty network; good later demo
- On-chain permission registry — leaks metadata publicly, conflicts with GDPR erasure, and puts off mainstream and public-sector buyers; signed credentials with a revocation list do the job
- Our own model, chat interface or agent — agents exist (OpenClaw, Hermes, Claude, ChatGPT); bleib sits underneath them
- Payments and agent mandates for purchases — later, building on AP2 / EUDI delegation
- Desktop app, hosted sync and phone apps in v1. Keep the existing desktop wallet available as a separate add-on and migration source.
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
- **Hosting**: Bunny.net in the EU (storage in Frankfurt with a Stockholm copy, EU-only delivery; DNS for bleib.dev at Cloudflare since 27 Nov 2026, DNS only), deployed by GitHub Actions like Fazit
- **Brand**: keep the bleib name, the monochrome mark with transparent cutouts and the neutral-glass visual design across the site and extension. Trademark still to be checked.
- **Website licensing**: follow Roze's structure and feel, but no copying of its text, images, code or assets

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Open source wallet, not "what did my agent send?" check | The check is one feature (receipts); the product is the wallet | — Pending |
| Free and open source; pay only for convenience | Bitwarden/Obsidian model; trust beats funded closed rivals | — Pending |
| Lead with proof (receipts, real destination), not just portability | Portability is crowded and funded; proof is unclaimed | — Pending |
| Be compatible with HCP and run as an e2e provider in the person's trust domain | Standard credibility; spec §4.8 fits our architecture | — Pending |
| Drop on-chain registry for signed credentials + revocation list | Privacy, GDPR, buyer acceptance | — Pending |
| Single-player MVP before social coordination | Day-one value without network effects | — Pending |
| Site follows roze.ai's structure closely with bleib's own assets | Founder preference; proven clarity | — Pending |
| Skip GSD research; use our own reports and the teardown | Research already done today | — Pending |
| v1 ships as an extension-only browser wallet | Encrypted browser storage, extension-owned approvals, and verified backups support a browser install | Decided 25 Nov 2026 |
| Automatic is the primary first-share choice | The founder reversed “Automatic off at launch” on 26 Nov 2026 because people would not use bleib without automatic adding. Each AI still needs consent. Automatic starts with owner-selected everyday details and high-confidence everyday picks. Widening requires independently labelled precision evidence above the 90% lower-bound floor for each need and language. | Decided 26 Nov 2026 |
| Import user-selected exports locally | Keep everyday memories with one Undo import. Review sensitive and uncertain memories as a batch. | Updated 26 Nov 2026 |
| Pilot gate before sync, phone and connector | Repeat use and real second-device demand justify investment | Decided 25 Nov 2026 |
| Licence: app AGPL-3.0-or-later; file format, spec and SDK Apache-2.0 | Keeps the app open against closed hosted forks, as with Fazit, while any AI app can integrate freely | ✓ Decided 24 Nov 2026 |
| Automatic minimum by default: bleib shares only what a request needs, chosen locally; the person is asked only for sensitive kinds (health, money, people, location), a new AI, or hosted models for sensitive data; receipts let them check afterwards; rules are optional | Choosing per AI is draining (consent fatigue); password managers fill without asking | ✓ Decided 24 Nov 2026 |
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
*Last updated 26 November 2026*
