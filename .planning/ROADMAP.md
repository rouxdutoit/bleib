# Roadmap: bleib

## Overview

The website and the local wallet established the product and its trust boundaries. The current release path is a Chrome and Firefox extension with encrypted browser storage, user-selected export import, suggestions and verified backups. A 20-person repeat-use pilot gates investment in optional paid end-to-end encrypted sync. The retained cohort informs one phone route. A connector needs separate evidence.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Website** - A bilingual, accessible landing site in roze.ai's structure with bleib's own assets, live on Cloudflare Pages with early-access signup
- [ ] **Phase 2: Wallet Core Loop** - Encrypted wallet with workspace import, one agent connected over MCP, consent asked once, and a receipt of exactly what was shared
- [ ] **Phase 3: Full Control and Proof** - All agent setups, plain-word rules, observed destinations, "What your AI saw" timeline, weekly summary and export, and the proposals review queue
- [ ] **Phase 4: Browser extension: save and fill**
- [ ] **Phase 5: Frictionless owner app and unlock**
- [ ] **Phase 6: Extension-only wallet**
- [ ] **Phase 7: 20-person pilot gate**
- [ ] **Phase 8: Optional paid end-to-end encrypted sync**
- [ ] **Phase 9: One phone route**
- [ ] **Phase 10: Evidence-gated connector**

## Phase Details

### Phase 1: Website
**Goal**: A visitor understands what bleib is within one scroll, sees that it is open source and free, and can join early access on a live, accessible, bilingual site.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: SITE-01, SITE-02, SITE-03, SITE-04, SITE-05, SITE-06, SITE-07, SITE-08, SITE-09, SITE-10, SITE-11, SITE-12
**Success Criteria** (what must be TRUE):
  1. A visitor landing on the site sees a full-bleed photo hero with the bleib mark, a headline, an early-access button, and "Open source. Free. Your keys." with a GitHub link, all in the first screen; scrolling shrinks the photo into a framed panel beside the headline.
  2. Scrolling past the sticky product card walks through five scenes in order (your context in one place, permission asked once, "what your AI saw", change AI and keep your context, agents propose and you decide), each with a short headline and one line beside it, and a vertical tick navigation shows the current scene and jumps to any scene; at 360px wide the story stacks with no horizontal scroll.
  3. A visitor can play with the finale (sweeping scattered context cards into the wallet and putting them back) with mouse, touch or keyboard; the whole site is keyboard operable, meets WCAG 2.2 AA contrast, lets motion be paused, and shows a complete static version under reduced motion.
  4. A visitor can join early access with an email address and sees a confirmation, and the founders can export the stored signups from Cloudflare; the home page links to working How it works, Developers, Pricing, Privacy and Impressum pages; and the whole site reads natively in English and German with a language switch.
  5. The site is live on the Cloudflare Pages project `bleib`, scores at least 90 on mobile Lighthouse for performance, accessibility, best practices and SEO, and uses only bleib's own mark, copy and licensed imagery, with nothing taken from roze.ai.
**Plans**: TBD
**UI hint**: yes

### Phase 2: Wallet Core Loop
**Goal**: A person can create an encrypted wallet from their existing workspace, connect one agent over MCP, decide what it may see, and open a receipt showing exactly what it was given.
**Mode:** mvp
**Depends on**: Phase 1 (sequenced after the website; no technical dependency)
**Requirements**: WALT-01, WALT-02, WALT-03, WALT-04, IMPT-01, DOOR-01, DOOR-02, DOOR-04, DEST-01, CONS-01, CONS-02, CONS-03, CONS-05, CONS-06, RCPT-01
**Success Criteria** (what must be TRUE):
  1. A user installs bleib with one command and creates a wallet, and setup refuses to store anything until the recovery kit is saved; the user unlocks once per session (until reboot or auto-lock) and no agent can unlock it.
  2. A user imports an OpenClaw or Hermes workspace (`USER.md`, `MEMORY.md`, daily notes); the context sits on disk as Markdown files that cannot be read without the wallet, and the user can open, read and correct it in a local bleib page in the browser.
  3. A user pairs one agent with a one-time code and declares where its model runs; the agent gets its own credential, asks for context for a stated purpose over a local MCP server and receives the smallest useful answer rather than whole files; before access is granted it receives an actionable "approval required" state with a link for the user, not a bare refusal.
  4. The first time the connected agent asks for a kind of information, the user sees exactly what would be shared and where it goes (inside the agent where MCP elicitation is supported, otherwise in a local bleib notification or page) and chooses Allow once / Always for this agent / No; the answer is remembered and asked again only when the agent, the kind of information or the destination changes, and sensitive kinds (health, finances, other people's private details, credentials) default to Allow once.
  5. After the agent is given context, the user can open a receipt showing agent, model and provider, destination (marked "declared"), purpose, the exact content given and the time, and it was recorded before the answer was released; when the user revokes the agent or a permission, the agent's next request is refused or asked again.
**Plans**: TBD
**UI hint**: yes

### Phase 3: Full Control and Proof
**Goal**: A person can connect any of their agents, set rules in plain words, see where data really went, review what agents propose to remember, and read a plain-language summary of what their AI saw.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: DOOR-03, CONS-04, DEST-02, RCPT-02, RCPT-03, PROP-01, PROP-02, IMPT-02
**Success Criteria** (what must be TRUE):
  1. A user can follow copy-paste setup for Claude Desktop, Claude Code, OpenClaw, Hermes and Cursor, and each one connects and gets answers.
  2. A user can set a rule in plain words (for example "never share health with hosted models") and it is enforced on the next request; no agent can widen a rule or approve its own access.
  3. For an agent whose model endpoint is pointed at bleib's local model proxy, or that runs through OpenClaw's request hook, receipts show the real destination marked "observed" instead of "declared".
  4. A user can read "What your AI saw" as a timeline and as a plain-language weekly summary, and can export receipts as consent/disclosure records aligned with ISO/IEC 27560; receipts are encrypted, and editing or removing one is detected.
  5. When an agent wants to remember something, a proposal appears in a review queue showing the change and the agent's reason, and the user can approve, edit or reject it; approving a memory never lets any agent read it; memory pasted from ChatGPT or Claude is split into reviewable entries in the same queue.
**Plans**: TBD
**UI hint**: yes

## Scope Notes

Where a requirement straddles the two wallet slices, it is mapped to exactly one phase. The other phase still needs a minimal version to make its loop work.

- **Receipts (RCPT-01 / RCPT-02 / RCPT-03):** Phase 2 records every receipt and lets the user open a single receipt (RCPT-01). The timeline, weekly summary (RCPT-02), tamper-evidence and ISO/IEC 27560 export (RCPT-03) land in Phase 3. Phase 2 must never write receipts unencrypted, because they hold the exact content shared; Phase 3 adds hash-chaining and export on top.
- **Agent setup (DOOR-01 / DOOR-03):** Phase 2 ships setup guidance only for the one agent it connects (DOOR-01 covers pairing). DOOR-03, copy-paste setup for all five agents, completes in Phase 3.
- **Import (IMPT-01 / IMPT-02):** The workspace importer is in Phase 2. Pasted ChatGPT/Claude memory (IMPT-02) is in Phase 3, because it produces reviewable entries that share the proposals queue (PROP-01) rather than needing a second review screen.
- **Destination (DEST-01 / DEST-02):** Phase 2 binds consent to the destination the user declares at pairing. Phase 3 adds observation through the local model proxy and OpenClaw's request hook.
- **Open input:** competitor teardowns 4 and 5 are pending and may adjust the scope of Phases 2 and 3.

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Website | 0/TBD | Not started | - |
| 2. Wallet Core Loop | 0/TBD | Not started | - |
| 3. Full Control and Proof | 0/TBD | Not started | - |
| 5. Frictionless owner app and unlock | 1/4 | In progress | - |

### Phase 4: Browser extension: save and fill

**Goal:** An ordinary person who chats with ChatGPT, Claude or Gemini in the browser can keep their memories in bleib. Everyday details save with Undo. Private or unclear details get a "Save to bleib?" card. In any chat, a "Use from bleib" button inserts only the memory they approve for that AI, and every insert leaves a receipt. Everything is processed locally against their encrypted wallet.
**Import:** This phase prototyped provider Memory-page import. Phase 5 replaces it with local file and paste import into Review.
**Keeping up with page changes:** Check chat editors and insertion in separately scheduled dedicated-account runs. An unknown layout pauses the extension. Reports are user-initiated.
**Scope notes:** Manifest V3 for Chrome and Firefox first, Safari after; host permissions only for chatgpt.com, claude.ai and gemini.google.com; talks to the local wallet over native messaging; no remote servers. Research first: existing memory extensions (Mem0 OpenMemory, Supermemory, MemoryPlugin) and how bleib differs, MV3 limits, store review rules, minimal permissions, resilience to chat-site UI changes.
**Requirements:** EXT-01 through EXT-11; revised CONS-01 through CONS-06
**Depends on:** Phase 3
**Success Criteria:**
1. A person connects once, captures an ordinary preference quietly and can undo the saved fact.
2. The first everyday browser share uses Add, once; Allow Once remains single-use for local AI apps, and every sensitive share asks again. After two confirmed Adds of the same eligible kind for the same verified AI account and workspace, the next matching ask can offer Always Add. Private details require fresh consent. (Founder decision 9, 26 Nov 2026, replaced “Automatic as the primary first-share choice”.)
3. Import adds attributed entries for Review.
4. A changed page pauses and the daily watcher reports drift or an authentication block.
5. Offline browser and accessibility tests cover the supported flows.
6. Desktop builds bundle the wallet runtime and native host, use OS-backed unlock, preserve recovery, and expose their native acceptance gates.
7. One-action import, weekly review, explicit-slot maintenance and confirmed installed-tool setup remove routine work.

**Plans:** 3 plans

- [x] 04-01 Native pairing and save-to-receipt tracer
- [x] 04-02 Provider adapters, import, Firefox and accessible fixture checks
- [ ] 04-03 Daily watcher, security review and founder live verification

The offline build is verified. Close Phase 4 after dedicated-account acceptance on all three providers, stock Firefox native pairing, native desktop/keyring acceptance, signed distribution and a populated watcher run.


### Phase 5: Frictionless owner app and unlock

**Goal:** Open your bleib from a full Chrome or Firefox tab or from the desktop app. Keep permissions, sensitive actions and recovery under the person's control.

**Depends on:** Phase 4.

1. [x] **Owner app.** Use the browser-owned tab and native desktop app for unlock, review, sharing and data management. Route owner commands over native messaging or the private socket and retire the HTTP owner page and browser codes.
2. [ ] **Passkey unlock.** Add WebAuthn PRF-based unlock with a passphrase fallback. Qualify the browser, authenticator and OS combinations before enabling them.
3. [ ] **One-touch confirmation.** Authorize each sensitive action with a fresh device confirmation bound to the exact action and target.
4. [ ] **Recovery on two devices.** Verify that an encrypted backup and an independent recovery method work on two physical devices. Test lost-device and revoked-credential scenarios.


### Phase 6: Extension-only wallet

**Goal** Launch the v1 browser wallet with one privileged core, encrypted browser storage, extension-owned consent and verified backup and restore. See [Phase 6 context](phases/06-extension-only-wallet/06-CONTEXT.md).

**Depends on** Phase 5. The desktop implementation supplies migration files and portable test vectors.

1. Port policy, review, receipts, backup, and capture to Chrome and Firefox backgrounds. Qualify browser worker wake, lock, low storage, and interrupted transactions.
2. Keep suggestions responsive and manual. Verify first-share approval, fresh sensitive approval, account and workspace changes, and durable receipts before release.
3. Verify native provider exports through Review and show backup and recovery during setup. Restore with the old device unavailable. Qualify signed builds, separate profiles and uninstall or reinstall.

### Phase 7: 20-person pilot gate

Recruit 20 people across English and German who already use two AIs each week. Compare a recurring task with their usual approach. Proceed when at least 12 of 20 prefer the bleib result and at least 8 of 20 use it without a reminder in week two. Check week-four retention and actual second-provider use. Use participant interviews and voluntary local totals.

### Phase 8: Optional paid end-to-end encrypted sync

Advance on retained users’ second-device demand. Look for five retained users willing to pay the stated pilot price who use a second device. Verify conflicts, offline deletion, revocation and concurrent receipts. Keep verified file backups and restore free.

### Phase 9: One phone route

Choose one platform with the retained cohort. Verify that a foreground picker and share action help people finish real tasks in fewer steps than copy-and-paste.

### Phase 10: Evidence-gated connector

Test one provider with read-only ordinary details and independently measure accurate invocation, approval, cancellation, retries, and end-to-end availability. Require a viable provider distribution route and at least 95% of ordinary pilot requests to return the correct permitted result within three seconds across real attempts.

The committed plan excludes a keyboard, sealed server, parallel phone apps and public relay.
