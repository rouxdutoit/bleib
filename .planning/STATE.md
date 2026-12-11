---
gsd_state_version: '1.0'
status: planning
progress:
  total_phases: 3
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-11-24)

**Core value:** You can change AI without losing who you are to it, and you can always see exactly what each AI was given, because your context lives in a wallet you hold the keys to.
**Current focus:** Phase 1 - Website

## Current Position

Phase: 1 of 3 (Website)
Plan: 0 of TBD in current phase
Status: Ready to plan
Last activity: 2026-12-05 - Completed quick task 261205-ena: CLI part 2: disconnect for every app, doctor, uninstall, Codex errors, rotate-key order, F-03/F-06/F-07

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: - min
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: -
- Trend: -

*Updated after each plan completion*

## Accumulated Context

### Roadmap Evolution
- Phase 4 added (24 Nov 2026): Browser extension: save and fill with your bleib. Founder: the extension is crucial to reaching ordinary users.

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: 3 phases at coarse granularity; website first by founder choice, then the wallet MVP as two vertical slices (core loop, then broadening)
- [Roadmap]: Phase 2 is the thinnest full loop: encrypted wallet, workspace import, one agent over MCP, consent, receipt
- [Roadmap]: IMPT-02 (pasted ChatGPT/Claude memory) sits in Phase 3 so it shares the proposals review queue instead of a second review screen
- [Roadmap]: Receipts are encrypted from their first write in Phase 2; tamper-evidence and export (RCPT-03) follow in Phase 3

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1] Needs a licensed hero photo and bleib-owned imagery (SITE-12); the parked October site and assets are in `_archive/bleib-v0/`
- [Phase 1] Impressum/legal page needs the founders' real legal entity details
- [Phase 1] bleib.pages.dev currently serves the old October site; the first deploy replaces it
- [Phase 2-3] Competitor teardowns 4 and 5 are pending and may adjust MVP scope
- [Phase 2-3] Likely need research before planning: MCP elicitation client support, age + SQLCipher from Node, OpenClaw request hook, local model proxy
- [Open] Trademark check ("bleib", EUIPO/DPMA) and domain still open
- [Open] HCP public comment closes 27 Nov 2026 (draft in `docs/hcp-comment-draft.md`)

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 1 | bleib connect codex pre-approves bleib's three tools; bleib disconnect codex | 2026-12-05 | ab67db08 | [261204-tku-codex-connect-pre-approves-bleib-tools-a](./quick/261204-tku-codex-connect-pre-approves-bleib-tools-a/) |
| 2 | Reproducible Debian-policy .deb from wallet/desktop/build.mjs | 2026-12-05 | 84f84798 | [261205-0ay-reproducible-debian-policy-deb-from-wall](./quick/261205-0ay-reproducible-debian-policy-deb-from-wall/) |
| 3 | CLI connect in the extension's words, own errors, rerun after a Node.js update, Codex hook in CODEX_HOME, docs | 2026-12-05 | 26eccbc3 | [261205-0us-fix-cli-connect-wording-errors-and-rerun](./quick/261205-0us-fix-cli-connect-wording-errors-and-rerun/) |
| 4 | Release @bleib/wallet 0.10.1 and keep compiled sync code out of the npm package (fast task) | 2026-12-05 | 2dd837ed | — |
| 5 | CLI part 2: disconnect for every app, doctor, uninstall, Codex errors, rotate-key order, F-03/F-06/F-07 | 2026-12-05 | 1f70211e | [261205-ena-cli-part-2-disconnect-for-every-app-doct](./quick/261205-ena-cli-part-2-disconnect-for-every-app-doct/) |

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| *(none)* | | | | |

## Session Continuity

Last session: 2026-11-24
Stopped at: Roadmap created; Phase 1 ready to plan
Resume file: None

## Phase 2 — Parallel wallet worktree

- Branch `wallet` completed plans 02-01 and 02-02 on 24 November 2026. Claude review is pending.
- The SDK tracer completed wallet setup, import, pairing, browser approval and a durable exact-text receipt. Both transports, lint, typecheck, packaging and browser verification passed.
- Vitest passed 20 of 20 tests on Node 20.0.0 and Node 24.22.2. See [Phase 2 verification](phases/02-wallet-core-loop/02-VERIFICATION.md).
- Founder review should confirm purpose-scoped re-asking, the authenticated browser handoff for elicitation, and how strongly to require a declared model in the pairing prompt.

## Phase 3 — Parallel wallet worktree

- Branch `wallet` implemented plans 03-01 through 03-03 on 24 November 2026. Remembered permissions follow agent, kind and destination. A stated purpose is recorded on every receipt. Hosted model names remain optional at pairing, and proxy receipts record the observed name.
- Vitest passed 33 tests on Node 20.0.0 and 24.22.2. Chromium passed 36 axe scans at 360 and 1280 px in light and dark. All five snippets passed SDK disclosure tests. Claude Code, OpenClaw and Hermes also connected in their native CLI checks. See [Phase 3 verification](phases/03-full-control-and-proof/03-VERIFICATION.md).
- The independent Phase 2 review remained pending at the verification cut. Native Claude Desktop and Cursor acceptance and founder publication remain open. The standalone OpenClaw final-request adapter is deferred.


## Phase 4 — Browser extension worktree

- Branch `extension` has Chrome and Firefox MV3 builds, native wallet pairing, provider adapters, review-queue import and a scheduled page watcher.
- The Chromium tracer completed capture, wallet review, destination consent and exact draft insertion with a durable receipt. Wallet tests passed 39/39 on Node 20 and 24. Chromium completed 17 extension flows and 105 accessibility scans. Firefox completed 32 content-surface scans. The existing wallet browser suite completed 36 scans.
- Founder acceptance remains open for signed-in provider layouts, stock Firefox native pairing, a populated watcher run and coding-agent assignment. No package or store release was published. [Phase 4 verification](phases/04-browser-extension-save-and-fill/04-VERIFICATION.md)


## Phase 4 — Founder follow-up: automatic minimum

- **Note, 4 Dec 2026:** superseded in part by founder decision 9 (26 Nov 2026). The first everyday share is manual. Later automatic adds require an explicit Always Add choice, offered after two confirmed one-time Adds of the same eligible kind for the same verified account and workspace. A prior receipt alone grants nothing.
- The follow-up supersedes the earlier Phase 3/4 default of per-kind and per-insert approval. Local matching selects at most two relevant excerpts. The first disclosure to each AI/destination asks; later ordinary matches flow automatically. Sensitive, owner-private and unknown content needs fresh approval. Receipt-before-release, rules and revocation remain enforced.
- Implemented quiet ordinary saves with Undo, encrypted weekly review, quiet new-chat filling with reversible drafts, one-action visible-memory imports, normalized duplicate merging, explicit-slot maintenance history and confirmed setup for detected tools.
- Built a Linux desktop .deb with a bundled runtime, OS-keyring setup, recovery export, native host registration and login startup. Added macOS companion build source. Native Linux installer/keyring and macOS acceptance remain open. A temporary isolated Secret Service probe was blocked by the host’s AppArmor environment; no successful native round-trip is claimed.
- Final checks: 51/51 wallet tests on Node 20.0.0 and 24.22.2; 8/8 extension tests; 27 Chromium E2E flows, 109 Chromium extension axe scans, 32 Firefox scans and 44 wallet axe scans, with zero axe violations. Lint, typechecks, Knip, audits, watcher syntax/actionlint and Linux packaging passed. macOS helper syntax parsed successfully.
- The revised plans, CONS wording and EXT-08–11 traceability are ready for Claude’s review. Windows, universal password-manager/iCloud recovery exchange and provider-profile mirroring are deferred with reasons. Signed distribution, a published Chrome ID, dedicated provider accounts, stock Firefox native pairing and watcher acceptance are release gates.
- The measured post-install browser walkthrough uses 12 clicks/tab activations and 3 confirmations, plus typing; owner unlock adds one click and prompt if needed. Full installer/store/keyring totals are unmeasured and platform-dependent. See [follow-up verification](phases/04-browser-extension-save-and-fill/04-VERIFICATION.md) and [installation guide](../extension/README.md).
- Git sandbox note: the worktree index directory is mounted read-only. Commits were created through `/tmp/bleib-follow-git/index` and the `extension` ref was updated. The actual files match the committed tree. Outside this sandbox, run `git read-tree HEAD` in this worktree to refresh the stale default index before using normal status; no source reset is needed.


## Phase 4 — Independent security review and About me

- Branch `extension` closes the reported C1/H1/H2/M1/M2 paths in `1355923`, with regression coverage. HTTP cannot trigger system unlock; every recovery export requires a passphrase; owner sessions expire and repeat unlock preserves them. Linux no longer stores unlock/recovery secrets in the login keyring. Prototype migration preserves access until owner-confirmed off-device backup and successful rewrap/unlock.
- Automatic sharing requires an explicit introduction decision; Allow Once and old receipts do not create it. (Since founder decision 9, 26 Nov 2026, that decision is the in-chat Always Add choice in the browser.) Quiet capture follows fresh trusted typing and refuses page rewrites. Protected captured slots retain their privacy. Browser output is a capped About me / Über mich data line, with unsafe/unclassifiable candidates omitted and recorded in encrypted receipts. Context removal preserves the person's words and cannot recall sharing.
- L1/L2/L4/L7/L8/L9 have code fixes; L5 enforces absolute helper paths with signing/native acceptance still gated; L6 requires claiming the Firefox ID on AMO. L3 uses top-layer/important styling and owned authorization surfaces, while the remaining page-JavaScript presentation limitation is explicitly documented. See the per-finding [security dispositions](phases/04-browser-extension-save-and-fill/04-VERIFICATION.md).
- Final checks: 73/73 wallet tests in 12 files on Node 24.22.2 and Node 20.0.0 (two workers); 11/11 extension tests; 37 Chromium E2E flows; 111 Chromium extension, 32 Firefox content-surface and 44 wallet axe scans, zero violations. Typechecks, lint, Knip, audits, watcher checks, Linux package rebuild/module comparison and Swift syntax parsing passed.
- A fresh read-only patch review helped identify and correct unsafe imperative parsing, negative-fact loss, destructive migration, repeat-pairing, old-grant, missing-Keychain and removal regressions. Native Linux/macOS prompts/signing, live provider variants, stock Firefox native pairing and store ownership remain release gates; no native OS acceptance is claimed from mocked tests.
- Updated setup, consent and release guidance is in `dde0fe6`. The default worktree index remains read-only; commits used `/tmp/bleib-security-git/index` and updated the branch ref. Refresh normal staging outside the sandbox with `git read-tree HEAD`; actual source files match the committed tree.
