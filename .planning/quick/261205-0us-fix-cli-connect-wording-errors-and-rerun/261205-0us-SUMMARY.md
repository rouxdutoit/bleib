---
phase: quick-261205-0us
plan: 01
status: complete
completed: 2026-12-05
commits:
  - 17c0e46a fix(wallet): give each common CLI mistake its own sentence and add --version
  - edab9be6 fix(wallet): update bleib's own app entry after a Node.js update
  - 8b089a4d fix(wallet): send people to the extension's real connect sheet
  - 8cfd07a3 fix(wallet): put the Codex prompt hook in CODEX_HOME
  - 51602ddd docs: use the extension's place names and current facts
  - d98e3962 test(wallet): follow the connect output and pairing message
---

# Quick task 261205-0us summary

## Done

- **G1** `connect` prints the code alone on stdout. Its instructions go to stderr and name Settings → AIs and Tools → Connect an app → <App>, read from `wallet/src/extension-places.ts`. They say to restart the app and keep the code private, and switch to German when LC_ALL, LC_MESSAGES or LANG starts with `de`. Codex also gets the guide's disclosure, in German too. The skill line is gone, as proposed. `test/extension-places.test.ts` checks the table against `extension/src/owner-copy.ts` and `mcp-view.ts`, and fails if any wallet source writes a Settings path itself.
- **G2** `cli-arguments.ts` gives a misspelt option, a missing value and a value on a switch one sentence each. `bleib --version` prints `bleib <version>`. `prepareKit` names a missing kit folder and catches a kit inside a bleib folder that doesn't exist yet. `--learn-rules` with Claude Desktop gets its own sentence.
- **G3** One ownership rule for JSON apps and Hermes: same args with another command means update, keeping the person's extra keys. Codex cuts bleib's old text with `codexEntrySpans`/`cutSpans` and appends the new entry in one locked write, then validates and restores on failure. Refusals name the file, and connect writes the app config before the connector, hook or native host.
- **G12** The locked error still starts with `Unlock`, so the browser keeps mapping it to `owner_locked`. Pairing-code and unreadable-config errors say what to do next.
- **G25** The Codex prompt hook goes to `$CODEX_HOME/hooks.json`, and `docs/architecture/mcp.md` says so.
- **G5/G6** README, setup guide and both pilot guides are updated. `test/docs-words.test.ts` fails on retired labels, a stale tarball name or a stale Node.js version.

## Verification

On origin/main cfd88bd1: build, typecheck and lint pass, and all 758 tests in 59 files pass.

## Deviations

- A setup-flow `bleib` entry with the same command but a new credential still stops, so a working connection's credential is never overwritten silently. After an update, the replaced credential's agent stays listed until it is revoked.
- A Codex entry with bleib's arguments that bleib can't cut (a table added under it, say) stops with "bleib can’t update the … entry in <file>". bleib doesn't fall back to `codex mcp remove`.

## Left for later

G4, G7 (doctor), G13 (disconnect for every app), G26 and the other polish gaps.
