---
phase: quick-261205-ena
plan: 01
subsystem: wallet-cli
status: complete
tags: [cli, disconnect, doctor, codex, rotate-key, docs]
requires: []
provides:
  - "bleib disconnect <app> for claude-desktop, claude-code, codex, cursor, gemini"
  - "bleib doctor (read-only)"
  - "connect --rotate-key rotates only after the app's settings are saved"
affects: [wallet/src/cli.ts, wallet/src/mcp-install.ts, wallet/src/client-connect.ts, wallet/src/prompt-hooks.ts]
tech-stack:
  added: []
  patterns:
    - "Text-exact JSON member removal (json-cut.ts) instead of re-serialising app settings"
    - "Doctor read-only by construction: lstat/stat/readFile/realpath plus one owner-status socket call"
key-files:
  created:
    - wallet/src/json-cut.ts
    - wallet/src/doctor.ts
    - wallet/test/json-cut.test.ts
    - wallet/test/disconnect.test.ts
    - wallet/test/doctor.test.ts
    - wallet/test/uninstall.test.ts
  modified:
    - wallet/src/cli.ts
    - wallet/src/client-connect.ts
    - wallet/src/prompt-hooks.ts
    - wallet/src/mcp-install.ts
    - wallet/src/connect-copy.ts
    - wallet/src/extension-places.ts
    - wallet/src/store.ts
    - wallet/test/codex-connect.test.ts
    - wallet/test/mcp-install.test.ts
    - wallet/test/dev2-rules.test.ts
    - wallet/test/extension-places.test.ts
    - wallet/README.md
    - wallet/docs/setup.md
    - docs/pilot/mcp-en.md
    - docs/pilot/mcp-de.md
    - docs/architecture/mcp.md
    - wallet/src/cli-arguments.ts
    - wallet/src/rules-file.ts
    - wallet/test/cli-messages.test.ts
    - wallet/test/docs-words.test.ts
decisions:
  - "No CLI wallet is a — line, not a Check (in the pilot the browser keeps the wallet)"
  - "Doctor output is English only; disconnect is bilingual through terminalLanguage()"
  - "Disconnect also cuts an mcpServers / hooks container it leaves empty, so connect+disconnect round-trips byte-identically"
  - "--rotate-key: write the app's settings first, then rotate the key"
  - "Doctor's serve/lock line uses owner-status, which never calls touch(), so the idle timer is not reset"
metrics:
  duration: "~25 min of execution after the usage-limit resume"
  completed: 2026-12-05
actuals:
  tokens: 25200
  tasks: 5
  commits: 5
plan_head_before: a6f6d0304d92ad72d59ab585acad87db74d32bfd
plan_head_after: 332fb1eb6ed37e826f7200dcbc4c59410dca48d5
---

# Phase quick-261205-ena Plan 01: CLI part 2 (disconnect for every app, doctor, safe rotate-key) Summary

`bleib disconnect <app>` now works for all five apps and removes exactly bleib's entry, its prompt hook and the app's key through a text-exact JSON cutter. A new read-only `bleib doctor` names one fix per Check line. `connect --rotate-key` only makes the new key after the app's settings are saved, so a refused save leaves the earlier connection working.

## Commits

| Task | Commit | Message |
| --- | --- | --- |
| 1 | dc5b3855 | feat(cli): disconnect every app bleib connects, with clear Codex errors |
| 2 | 37197b02 | feat(cli): add bleib doctor, a read-only check with one fix per line |
| 3 | a22c3c68 | fix(cli): rotate the connection key only after the app's settings are saved |

## Test counts

- Before: 766/766 (baseline at a6f6d030)
- After: 796/796 (`npm run build && npm run typecheck && npm run lint && npx vitest run`), 63 test files. That is 30 new tests: json-cut 6, disconnect 14, doctor 7 and codex-connect 3 (hook and key removal, missing or refusing Codex on disconnect, and the rotate-key refusal). extension-places gained one assertion, not a new test.
- dev2-rules.test.ts and mcp-install.test.ts also pass with TMPDIR under $HOME (`wallet/.tmp-under-home`, deleted afterwards, never staged).

## What was built

- **json-cut.ts**: `jsonTree` (an offset-aware scanner over text JSON.parse has already accepted) and `cutJson(text, path)`. It removes one member or element with one neighbouring comma. The only child leaves `{}` or `[]`, and a duplicate key counts as not found.
- **client-connect.ts**:
  - `planClientCut` reads through snapshot, so the symlink and outside-home refusals still apply, and writes through writeConfig/restoreConfig.
  - `planExtensionRemoval` replaces removeClaudeCodeClient. It covers claude-desktop, claude-code, cursor and gemini, and folds Gemini's hook cut into the same single write.
  - `removeCodexClient` now returns `{ file, removed }`, checks codexLoads first, and keeps the X12 byte-identical restore.
  - Doctor helpers: `appSettingsFile`, `readAppSettings`, `bleibEntryCommand`. `realHome` is now exported.
- **Codex wording (G20)**: the not-installed text is unchanged. The broken pre-check and the post-write rejection both now say: "Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again." Every disconnect refusal says "Codex couldn’t remove bleib. …"
- **prompt-hooks.ts**: exports `promptHookFile` and `isOwnPromptHook`, and adds `cutPromptHooks` (last row to first; containers emptied by the cut are cut too; Cursor's `version` stays) and `planPromptHookRemoval`.
- **mcp-install.ts**:
  - `disconnectMcp(client, browser, home, connector)` reads everything first, then writes the entry, then the hook. If the hook write fails, it rolls the entry back.
  - It deletes `<root>/<client>.key` only when an entry or hook was removed, and only if lstat says it is a regular file.
  - `extensionServer` and `connectorArgs` are now exported.
  - `checkConnectionKey` is split out of `connectionKey`.
- **connect-copy.ts / extension-places.ts**: `disconnectMessage` gives the EN and DE success and no-entry lines from the lead's table. `appPlace` builds the place path, and `disconnect: 'Disconnect' | 'Trennen'` comes from the extension's own labels, which a test checks.
- **doctor.ts / cli.ts**: `runDoctor` prints lines in this order: version, wallet, serve, the Chrome, Edge and Firefox connections, then the apps. It exits 1 when any line says Check. `--help` lists `doctor`, and the version is read by one `packageVersion()` helper.
- **Docs**: all four guides now cover `bleib disconnect <app>` and `bleib doctor`, using only current place names. The Codex disclosure, the package name and the Node.js phrases are unchanged byte for byte.

## Notes requested by the plan

- **Doctor serve/lock decision**: kept. `callOwner(home, { action: 'owner-status' })` reaches `wallet.ownerStatus()`, a serial read with no `touch()`, so the idle timer is not reset. Doctor calls it only when `<home>/owner.sock` is a socket. The doctor test runs the daemon in-process and sees "bleib serve is running. Your bleib is locked."
- **Choices**: a missing CLI wallet is a `—` line, not a Check, and doctor output is English only.
- **Empty containers**: disconnect also removes an `mcpServers` or `hooks` object, or a hook event array, that its own cut left empty, because connect created it. If connect created a whole hook file, disconnect leaves it as `{}` (Cursor: `{ "version": 1 }`) rather than deleting the file.

## Deviations from Plan

### Auto-fixed issues

None beyond small adjustments within the plan's intent:

- `planExtensionRemoval` takes an optional `also(text)` callback for Gemini's hook cut, not an import of `cutPromptHooks`. This avoids a circular import between client-connect.ts and prompt-hooks.ts, and the single-write behaviour is the same.
- In the extension-places test, the connect-sheet segment assertion now lists `settings, ais, connectApp` explicitly, because `extensionPlaces` gained a fourth key (`disconnect`).
- mcp-install.test.ts needed no new rotate test in Task 3. Its existing successful-rotate assertions still pass, and the failure path is tested in codex-connect.test.ts as the plan specified.
- If `appSettingsFile` itself throws (for example, CODEX_HOME goes through a symlink), doctor prints `Check   bleib can’t read the <App> settings. Fix them or move them aside, then run bleib connect <client>.` That line names the fix even though no file path is available.

### Flaky run observed (not caused by this plan)

The first full-suite run showed 3 timeouts in browser-extension.test.ts, template-migration.test.ts and transports.test.ts, which are unrelated files. The machine load average was about 21 on 12 cores at the time. All three files pass in isolation, and the full rerun passed 796/796.

## Known Stubs

None.

## Threat Flags

None. No new network endpoints. Doctor's only socket call is the existing owner-status action. File removal is limited to `<connector root>/<client>.key`, after an lstat regular-file check.

## Self-Check: PASSED

- Files present: wallet/src/json-cut.ts, wallet/src/doctor.ts, wallet/test/json-cut.test.ts, wallet/test/disconnect.test.ts, wallet/test/doctor.test.ts
- Commits on HEAD: dc5b3855, 37197b02, a22c3c68
- Local-path grep over wallet/src, wallet/test, wallet/docs, wallet/README.md and docs/pilot: no matches

## Task 4: security-review findings F-03, F-06 and F-07

Added by the coordinator after Tasks 1 to 3 were accepted. Commit **1f70211e**: feat(cli): clean up rules on disconnect, add uninstall, keep repeat codes private.

**Test count:** 803/803 across 64 files, up from 796. The full `build && typecheck && lint && vitest run` passed on the first try. The 7 new tests are: cli-messages 1, disconnect 2, uninstall 3 and docs-words 1. Existing tests were also extended: the Codex AGENTS.md removal sits in the codex-connect hook test, and the rotation and repeat-connect assertions were updated.

### F-06: what disconnect leaves behind, and `bleib uninstall`

- `disconnect <app>` now also removes bleib's managed rule block (`planRuleBlockRemoval` in rules-file.ts, built on the existing `replaceRuleBlock`) and the bleib-rules skill (the existing `planSkillFolder` and `applySkillPlan`).
  - Files covered: Claude Code `~/.claude/CLAUDE.md` and `~/.claude/skills/bleib-rules`; Codex `$CODEX_HOME/AGENTS.md`; Cursor `~/.cursor/rules/bleib.mdc`; Gemini CLI `~/.gemini/GEMINI.md`. Claude Desktop has none.
  - Every byte of the person's text is kept, CRLF included, and tests check this. A bleib.mdc left with only bleib's own header is deleted, because the whole file was bleib's.
  - A skill folder holding a SKILL.md that bleib didn't write is left alone.
  - Broken bleib markers stop disconnect before any write, with "Repair the bleib markers in <file>, then run this command again."
- The success line now lists the parts it removed, for example: "Removed bleib from Claude Code (~/.claude.json, its prompt hook, its rules in ~/.claude/CLAUDE.md and the bleib-rules skill)." German uses "die Regeln in …" and "der Skill bleib-rules".
- New `bleib uninstall` (`uninstallMcp`):
  - It removes `~/.bleib-mcp` and `~/.bleib-mcp-edge`, plus the Chrome, Edge and Firefox native messaging manifests. A manifest counts as bleib's only if it is a regular file whose name, description, type and launcher path (`<connector>/<browser>-host`) all match what bleib writes.
  - It refuses while any app still has a bleib entry or bleib's prompt hook, for example: "bleib is still set up in Claude Code and Cursor. Run bleib disconnect claude-code --browser edge and bleib disconnect cursor first, then run bleib uninstall again."
  - Afterwards it says to also remove the apps in bleib → Settings → AIs and Tools, in English or German.
  - It is idempotent and listed in `--help`.
  - On Windows it says the registry entries are not removed yet. That code path is a TODO comment in `uninstallMcp`.
  - Tests use disposable HOMEs, including a foreign manifest under bleib's host name in Chromium and Firefox folders that is left alone.

### F-07: printing the key, and the rotation message

- When `connect <app>` runs again and the app's entry and key are both unchanged (no `--rotate-key`), it prints "<App> is already connected to bleib. To see its connection code again, add --show-code." to stderr, with nothing on stdout. The German line is "<App> ist bereits mit bleib verbunden. …".
  - The new `--show-code` flag prints the code and the usual instructions.
  - A first connect, an update after a Node.js move, and a rotation still print the code.
  - `installMcp` still returns `code` and adds `alreadyConnected`, so in-process callers are unchanged.
- The rotation message now reads: EN "bleib made a new code for <App>. The old code keeps working in bleib until you paste this one or disconnect <App> there. Open bleib → … and paste this connection code:" DE "bleib hat einen neuen Code für <App> erstellt. Der alte Code funktioniert in bleib weiter, bis du diesen einfügst oder <App> dort trennst. Öffne in bleib … und füge diesen Verbindungscode ein:"
- Extension tests: `extension/test/mcp-chrome.mjs` gets its code from `installMcp(...)` in-process, not by parsing CLI output, so it needed no change. No other extension test parses `connect` output.
- Docs: the pilot guides (EN and DE step 3), setup.md and architecture/mcp.md now mention `--show-code` for a repeat connect.

### F-03: disclosure paragraph

- The paragraph is in docs/pilot/mcp-en.md and wallet/docs/setup.md (EN) and in docs/pilot/mcp-de.md. The German reads: "Apps unter demselben Benutzerkonto auf deinem Computer können füreinander handeln: Eine App, die Befehle ausführt, könnte die Verbindung einer anderen App nutzen. Lass bleib deshalb bei Apps, die Befehle ausführen, wie Claude Code, Codex, Cursor und Gemini CLI, jedes Mal fragen."
- A docs-words test requires the paragraph in all three guides and `--show-code` in the four guides that mention pasting the code.

### Task 4 deviations and choices

- **Gemini skill:** disconnect also removes `~/.gemini/skills/bleib-rules`, because the existing skill sync writes a bleib-rules skill for Gemini CLI too (`skillBases`). The coordinator's mapping named only GEMINI.md.
- **Codex AGENTS.md in two places:** bleib's block is removed from both `$CODEX_HOME/AGENTS.md` (where Codex reads it) and `~/.codex/AGENTS.md` (where the existing rules sync writes it). When CODEX_HOME is unset these are the same file.
  - Flag for later, outside this scope: the rules sync ignores CODEX_HOME.
- **Shared rules stay:** the rule block and skill are kept while the app still has bleib's entry for the other browser. Disconnecting Edge leaves the rules that the Chrome connection still uses, and a test covers this.
- **Hook counts as set up:** uninstall also counts a leftover prompt hook as "still set up", because the hook would fail on every prompt once the connector is gone.
- **Apostrophe:** the F-03 English sentence uses the guides' typographic apostrophe ("another app’s") rather than the straight one in the brief.
- **Custom browser folders:** manifests written to a custom `--browser-profile` folder aren't found by uninstall, because it checks only the standard per-user locations.

## Review fixes (Task 5)

Commit **332fb1eb**: fix(cli): address the review of disconnect, uninstall, rotate-key and doctor. The full suite passes 810/810 across 64 files, up from 803, with build, typecheck and lint clean.

Each fix has a test that fails without it:

1. **Codex lockout.** When Codex CLI is missing, `disconnect codex` still cuts bleib's exact block byte for byte. An entry in another spelling still asks for Codex. With Codex missing or broken, `uninstall` goes ahead and names the leftover entry, and the hook if there is one, with its file. Tests in codex-connect: "takes out bleib’s own block without Codex…" and "lets uninstall go ahead past an entry only Codex could remove…".
2. **Connector still in use.** New helpers `codexConnectorEntries` and `connectorUsers` count any server table whose args name the connector folder. Uninstall uses them for every app, and doctor uses them for Codex. Cutting text still uses only the exact spelling. A table under any other name gets "Remove the “x” entry from <file> first". Tests: codex-connect "keeps the connector while any Codex table starts it", the blocked uninstall in the previous Codex test, and doctor "counts a Codex entry in any spelling".
3. **Rotation message.** EN: "<App> now uses this new code. Until you paste it, bleib still accepts the old code. In bleib, open Settings → AIs and Tools → <App>, choose Disconnect, then connect it again and paste this code:". DE in the same style. Both use `appPlace` and the Disconnect/Trennen labels. The `--rotate-key` sentences in the docs are corrected, and a docs-words test checks them.
4. **Broken key file.** `--rotate-key` no longer refuses on the key check. The replace is atomic, a link is replaced itself and never followed, and the earlier key is read only from a regular file. Plain connect refuses with "…isn’t private, so run this command again with --rotate-key to replace it." Test: cli-messages "repairs a broken key file only with --rotate-key", covering mode 0644 and a symlink.
5. **Key left after a half-failed disconnect.** The key is now deleted whenever, after the run, nothing in the app starts that connector folder: no entry in the active place, and for Claude Code and Codex also none in the default place, and no hook. This no longer depends on what the current run removed. Key deletion now runs before the rule cleanup. Test: disconnect "removes a key nothing uses any more…", which also checks the CLAUDE_CONFIG_DIR guard. The existing owner-entry test now expects the unused key to be gone.
6. **Doctor said OK while broken.** Doctor now gives a Check when `<connector>/connector.cjs` is missing ("Run bleib connect <app>."). It also gives a Check when an app's browser has no registration ("Chrome has no bleib connection, but Cursor uses it. Run bleib connect cursor --browser chrome."). Chrome and Firefox share one connector, so either browser's registration is enough. Test: doctor "checks that the connector and a browser registration are still there".

**Nits:**
- `--learn-rules` on an already connected app now says ", and its prompt hook is now set up" (EN and DE).
- The help line for disconnect now mentions the rules and skill.
- The docs say that disconnect removes rules once no connection is left for either browser, and that uninstall leaves the Windows registry entries for now.
- doctor.ts has a comment explaining what owner-status does and doesn't write.

**Housekeeping:** stray `wallet/after.txt`, `before.txt` and `trace.txt` came from running the reviewer's doctor.sh from inside `wallet/`. They were deleted and never staged.
