---
phase: quick-261205-0us
plan: 01
status: complete
completed: 2026-12-05
commits:
  - 0e6ce6b2 fix(wallet): give each common CLI mistake its own sentence and add --version
  - 8cfa96d1 fix(wallet): update bleib's own app entry after a Node.js update
  - 4b35f3f2 fix(wallet): send people to the extension's real connect sheet
  - 6b01db39 fix(wallet): put the Codex prompt hook in CODEX_HOME
  - 0f180039 docs: use the extension's place names and current facts
  - ec8eba4a test(wallet): follow the connect output and pairing message
  - 3a9840b0 fix(wallet): check every app file before connect writes, and keep credentials safe on rerun
---

# Quick task 261205-0us summary

## Done

- **G1** `connect` prints the code alone on stdout. Its instructions go to stderr and name Settings → AIs and Tools → Connect an app → <App>, read from `wallet/src/extension-places.ts`. They say to restart the app and keep the code private, and switch to German when LC_ALL, LC_MESSAGES or LANG starts with `de`. Codex also gets the guide's disclosure, in German too. The skill line is gone, as proposed. `test/extension-places.test.ts` checks the table against `extension/src/owner-copy.ts` and `mcp-view.ts`, and fails if any wallet source writes a Settings path itself.
- **G2** `cli-arguments.ts` gives a misspelt option, a missing value and a value on a switch one sentence each. `bleib --version` prints `bleib <version>`. `prepareKit` names a missing kit folder and catches a kit inside a bleib folder that doesn't exist yet. `--learn-rules` with Claude Desktop gets its own sentence.
- **G3** One ownership rule for JSON apps and Hermes: same args with another command means update, keeping the person's extra keys. Codex cuts bleib's old text with `codexEntrySpans`/`cutSpans` and appends the new entry in one locked write, then validates and restores on failure. Refusals name the file. Connect reads and checks every app file first, then writes the connector, native host and key, and the app's files last.
- **G12** The locked error still starts with `Unlock`, so the browser keeps mapping it to `owner_locked`. Pairing-code and unreadable-config errors say what to do next.
- **G25** The Codex prompt hook goes to `$CODEX_HOME/hooks.json`, and `docs/architecture/mcp.md` says so.
- **G5/G6** README, setup guide and both pilot guides are updated. `test/docs-words.test.ts` fails on retired labels, a stale tarball name or a stale Node.js version.

## Verification

On origin/main 803386f3: build, typecheck and lint pass, and all 765 tests in 59 files pass.

## Second review

- A refusal after reading no longer leaves an app changed. Connect plans the app settings and prompt hook without writing, sets up bleib's own files, and writes the app's files last. If the settings can't be saved, the hook gets its exact earlier bytes back. Gemini's settings are read again after the hook, because both live in one file.
- bleib's prompt hook is recognised by its `<runtime> prompt-hook <root> <client>` shape, so a Node.js update moves its command in place instead of adding a second hook.
- A `bleib` entry is bleib's own only for the same `BLEIB_HOME`. An update keeps the person's extra env keys, and the wallet revokes the agent whose credential it replaced. `--rotate-key` says the earlier connection stops working and that pasting the new code replaces it.

## Deviations

- A setup-flow `bleib` entry with the same command but a new credential still stops, so a working connection's credential is never overwritten silently.
- The extension's Installed tools sheet still says Connected after an update. connectClient now returns `status` and `replaced`, but the sheet doesn't show them yet.
- A Codex entry with bleib's arguments that bleib can't cut (a table added under it, say) stops with "bleib can’t update the … entry in <file>". bleib doesn't fall back to `codex mcp remove`.

## Left for later

G4, G7 (doctor), G13 (disconnect for every app), G26 and the other polish gaps.
