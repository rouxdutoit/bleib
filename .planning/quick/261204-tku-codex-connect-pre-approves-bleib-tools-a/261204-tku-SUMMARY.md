---
phase: quick-261204-tku
plan: 01
subsystem: wallet/mcp-connector
status: complete
tags: [codex, mcp, connect, disconnect, consent, docs]
requires: []
provides:
  - "bleib connect codex pre-approves bleib's three tools on bleib's own Codex server"
  - "bleib disconnect codex [--browser chrome|edge|firefox]"
affects: [wallet/src/client-connect.ts, wallet/src/mcp-install.ts, wallet/src/cli.ts]
tech-stack:
  added: []
  patterns:
    - "Line-based TOML classifier (no parser dependency) that fails closed"
    - "Digest-checked atomic write plus byte-exact rollback after validating with the Codex CLI"
key-files:
  created:
    - wallet/test/codex-connect.test.ts
    - wallet/test/codex-wallet-consent.test.ts
  modified:
    - wallet/src/client-connect.ts
    - wallet/src/mcp-install.ts
    - wallet/src/cli.ts
    - docs/pilot/mcp-en.md
    - docs/pilot/mcp-de.md
    - docs/architecture/mcp.md
    - wallet/docs/setup.md
decisions:
  - "Codex pre-approval is limited to three per-tool approval_mode = \"approve\" tables on bleib-extension or bleib-edge; no server-wide or global key"
  - "Disconnect removes bleib's approval block itself only when the classifier says 'present'; otherwise codex mcp remove handles the server's subtables"
  - "Lines after bleib's block are classified as belonging to bleib's last tool table, so an added key there is a conflict"
metrics:
  duration: 6min
  completed: 2026-12-04
actuals:
  tokens: 9900
  tasks: 3
  commits: 3
plan_head_before: 9db3a7dfcc617edca9976160a72c19a301d5d4cc
plan_head_after: a50de5887de922312f4c379ca38b351d045754a1
---

# Phase quick-261204-tku Plan 01: Codex connect pre-approves bleib tools Summary

`bleib connect codex` now appends exactly three `[mcp_servers.<server>.tools.<tool>]` tables with `approval_mode = "approve"` (bleib_status, bleib_context_request, bleib_propose_memory) to bleib's own Codex server. It checks the result with `codex mcp get` and restores the original bytes if Codex can't load it. A new `bleib disconnect codex` removes only bleib's entry and those approvals, restoring the file byte for byte.

## Tasks

| Task | Name | Commit | Files |
| ---- | ---- | ------ | ----- |
| 1 | End-to-end Codex pre-approval and exact disconnect (cases a-c) | 2b194781 | wallet/src/client-connect.ts, wallet/src/mcp-install.ts, wallet/src/cli.ts, wallet/test/codex-connect.test.ts |
| 2 | Refusals, rollback, entries that aren't bleib's, Edge, classifier, wallet consent | 7bc2427f | wallet/test/codex-connect.test.ts, wallet/test/codex-wallet-consent.test.ts |
| 3 | EN/DE pilot docs, architecture note, packaged setup guide | a50de588 | docs/pilot/mcp-en.md, docs/pilot/mcp-de.md, docs/architecture/mcp.md, wallet/docs/setup.md |

## What was built

- `client-connect.ts`: `codexTools`, `codexApprovalBlock`, `codexToolSettings` (absent/present/conflict), a private `connectCodex` routine and `removeCodexClient`. The config root comes from `CODEX_HOME` or `~/.codex`, and a symlinked root is refused before any Codex command runs. `writeConfig` now accepts `Uint8Array`, so all writes and the rollback are byte-exact (Buffer concat, no UTF-8 round trip).
- `mcp-install.ts`: `disconnectMcp(client, browser?, home?)` routes `claude-code` and `codex`. Any other client gets the usage error.
- `cli.ts`: help text `disconnect claude-code|codex [--browser chrome|edge|firefox]`, Codex disconnect messages, and the connect line, corrected in review to say exactly when bleib asks: `Codex won’t ask before using bleib. bleib asks you before Codex sees anything, unless you chose Always Add for Codex. It always asks before sharing private details like health or money.`
- Tests: a fake `codex` comes first on PATH and runs only with a throwaway `CODEX_HOME`/`HOME` inside the temp root. The CLI tests are cases a-g. There are 11 classifier checks and 3 wallet consent tests.
- Docs: one added paragraph each in the EN/DE pilot guides, the architecture note and `wallet/docs/setup.md`. No existing line changed (0 deleted lines against `9db3a7d`).

## Verification

- `npm run typecheck`: clean. `npm run lint`: clean.
- `npm test`: **53 files, 672 tests passed** (baseline 51 files / 653 tests).
- A quick check with the real Codex CLI, using a throwaway HOME and CODEX_HOME, confirmed that it loads the exact approval block (`mcp get --json` exit 0) and that `mcp remove` restores the file byte for byte. The real `~/.codex` was not touched.
- `git diff 9db3a7d -- wallet docs` contains no local machine paths. All 3 commits carry the trailer, and nothing is pushed.

## Deviations from Plan

### Orchestrator overrides applied
- Guards diff against `9db3a7d` instead of `663921f` (new base).
- Task 3 also adds the Codex sentence to `wallet/docs/setup.md`.
- Consent test: the first share uses `once`, and Always is used only on a later request, which matches observed wallet-core behaviour. No Always Add rule was invented.

### Auto-fixed Issues

**1. [Rule 2 - Correctness] Keys after bleib's block are counted as conflicts**
- **Found during:** Task 1
- **Issue:** After the plan's classifier removes the block, a key placed directly after the block would be counted under the table before the block, so the result would read 'present' even though bleib's tool table had been changed.
- **Fix:** Scan the text after the block in the context of `mcp_servers.<server>.tools.bleib_propose_memory`. Covered by a classifier test.
- **Commit:** 2b194781

**2. [Rule 2 - Correctness] Disconnect strips the block only when it is exactly bleib's**
- **Found during:** Task 1
- **Issue:** Removing the block from a file that also had other settings for bleib's server could leave orphan keys in the wrong table.
- **Fix:** `removeCodexClient` removes the block only when `codexToolSettings` returns 'present', and removes the preceding newline only when it forms a blank line. Otherwise `codex mcp remove` deletes the server's subtables.
- **Commit:** 2b194781

## Known Stubs

None.

## Threat Flags

None. All new surface (writes to the Codex config) is covered by T-tku-01 to T-tku-06.

## Self-Check: PASSED

## Rework after two independent reviews (2026-12-05)

The first version passed its own checks but two reviews found real problems:

- **Tool order:** Codex sorts tool tables alphabetically when it rewrites the file, so the block now uses that order (`bleib_context_request`, `bleib_propose_memory`, `bleib_status`). Before, any later `codex mcp add` made reconnect refuse.
- **Codex rewrites other entries:** `codex mcp add` and `remove` rewrite every `mcp_servers` table, dropping comments inside them. Connect now appends bleib's server table and approvals in one locked write, in Codex's own spelling (literal quotes for backslash paths). Disconnect cuts exactly that text, checks that Codex still loads the file, and restores it if not. Only an entry edited by hand, or one with a table the person added, goes to `codex mcp remove`.
- **Classifier:** reads quoted, escaped and dotted keys, and ignores text inside multi-line strings, escapes included.
- **Disconnect in the conflict state** now refuses and changes nothing.
- **Working directory:** Codex merges a trusted project's `.codex/config.toml`, so every Codex call now runs from an empty temporary folder.
- **Line endings:** CRLF files and files without a final newline round-trip byte for byte.
- **Messages:** a missing Codex CLI and one that can't load its configuration now get separate messages (ATLAS gap G20).

Verified: wallet suite 56 files and 718 tests on `main` `c9d16c9c`. The real Codex CLI 0.173 was checked in a throwaway `CODEX_HOME` with Chrome, then Edge, then Chrome again, before and after a Codex rewrite, plus a project config in the working directory, CRLF, no final newline, a backslash path, an added `env` table and an escaped multi-line string.
