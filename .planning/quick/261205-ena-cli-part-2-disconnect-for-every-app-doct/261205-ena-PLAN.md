---
phase: quick-261205-ena
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - wallet/src/json-cut.ts
  - wallet/src/client-connect.ts
  - wallet/src/prompt-hooks.ts
  - wallet/src/mcp-install.ts
  - wallet/src/connect-copy.ts
  - wallet/src/extension-places.ts
  - wallet/src/cli.ts
  - wallet/src/store.ts
  - wallet/src/doctor.ts
  - wallet/test/json-cut.test.ts
  - wallet/test/disconnect.test.ts
  - wallet/test/doctor.test.ts
  - wallet/test/codex-connect.test.ts
  - wallet/test/mcp-install.test.ts
  - wallet/test/dev2-rules.test.ts
  - wallet/test/extension-places.test.ts
  - wallet/docs/setup.md
  - wallet/README.md
  - docs/pilot/mcp-en.md
  - docs/pilot/mcp-de.md
autonomous: true
requirements: [G13, G20, G7, rotate-key-order, cli-docs, test-home-isolation]

estimate:
  tokens: 180000
  raw_tokens: 180000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "`bleib disconnect <app>` works for claude-desktop, claude-code, codex, cursor and gemini. It honours --browser and the app's config-dir variable the way connect does (CLAUDE_CONFIG_DIR for Claude Code, CODEX_HOME for Codex)."
    - "Disconnect removes exactly three things: bleib's entry, the prompt hook --learn-rules added, and that app's key file in bleib's connector folder (~/.bleib-mcp or ~/.bleib-mcp-edge). Every other byte of the app's settings file stays as it was. A second run removes nothing and prints the no-entry message."
    - "`bleib disconnect codex` still returns config.toml to its exact bytes from before connect (0.10.1 smoke X12)."
    - "The success line is: Removed bleib from <App> (<file> and its prompt hook). To stop its access to your memories too, open bleib → Settings → AIs and Tools → <App> and choose Disconnect. The prompt hook is named only when one was removed. In German, through terminalLanguage(), it uses Einstellungen → KIs und Programme and Trennen."
    - "Codex connect says 'Codex CLI isn’t installed. Install it, then run this command again.' when Codex is missing. When Codex refuses the configuration, before or after bleib's write, it says 'Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again.'"
    - "`bleib doctor` changes nothing on disk. Its first line is `bleib <version> · Node.js <version>`, and every line after that starts with OK, Check or —. Each Check line names the one command that fixes it. It exits 0 when nothing needs a check and 1 otherwise, and `bleib --help` lists it."
    - "If `connect --rotate-key` can't save the app's settings, the earlier key file stays byte-identical, so the old connection keeps working. No half-made code is printed."
    - "dev2-rules.test.ts and mcp-install.test.ts pass with TMPDIR under $HOME as well as with the default TMPDIR."
  artifacts:
    - path: wallet/src/json-cut.ts
      provides: "Text-exact removal of one object member or array element from JSON text (offset-aware scanner)"
      exports: ["cutJson", "jsonTree"]
    - path: wallet/src/doctor.ts
      provides: "Read-only checks for bleib doctor"
      exports: ["runDoctor"]
    - path: wallet/src/mcp-install.ts
      provides: "disconnectMcp for all five apps; connect rotates the key only after the app's settings are saved"
      exports: ["disconnectMcp", "installMcp", "extensionServer", "connectorArgs"]
    - path: wallet/src/connect-copy.ts
      provides: "disconnectMessage(language, client, result, browser) in English and German"
      exports: ["disconnectMessage"]
    - path: wallet/test/disconnect.test.ts
      provides: "CLI tests for disconnect across JSON apps, Edge, German, foreign entries and text-exact removal"
    - path: wallet/test/doctor.test.ts
      provides: "CLI tests for doctor: read-only, first line, status words, exit codes, each Check case"
  key_links:
    - from: wallet/src/cli.ts
      to: wallet/src/mcp-install.ts
      via: "case 'disconnect' calls disconnectMcp(first, values.browser) and prints disconnectMessage(terminalLanguage(), ...)"
    - from: wallet/src/mcp-install.ts
      to: wallet/src/client-connect.ts
      via: "planExtensionRemoval / removeCodexClient plus planClientCut for the hook file"
    - from: wallet/src/client-connect.ts
      to: wallet/src/json-cut.ts
      via: "cutJson removes bleib's member without re-serialising the rest of the file"
    - from: wallet/src/cli.ts
      to: wallet/src/doctor.ts
      via: "case 'doctor' prints runDoctor lines and sets process.exitCode = 1 when any line is Check"
    - from: wallet/src/doctor.ts
      to: wallet/src/daemon.ts
      via: "callOwner(home, { action: 'owner-status' }) only when owner.sock is a socket. A read-only status, no idle touch"
---

<objective>
CLI part 2 for the Companion lead. The scope is exactly the five items below, nothing more:
1. G13: `bleib disconnect <app>` for every app `connect` supports.
2. G20: two distinct Codex errors.
3. G7: a read-only `bleib doctor`.
4. `--rotate-key` must never leave a dead connection without a new code.
5. Docs for disconnect and doctor in the four guides.

A small test-isolation fix the coordinator added rides along in Task 1: dev2-rules.test.ts and mcp-install.test.ts must pass when TMPDIR is under $HOME.

Purpose: people can take bleib out of any app cleanly, and they get one command that tells them what's wrong and how to fix it. A failed rotate never strands them.

Output: the code and tests listed in files_modified, three atomic commits (one per task), and a SUMMARY.

Rules for every agent on this task (from the Companion lead, binding):
- Never read, cat, grep or print credential files: ~/.npmrc, ~/.config/gh/, ~/.ssh/, ~/.aws/, .env*, ~/.wrangler/, ~/.cloudflared/, keychains, browser profiles or the QA test-credentials file. For npm, use only `npm whoami` or `npm config get <non-secret key>`.
- Use disposable HOME and config folders only. Never touch the real ~/.claude, ~/.codex, ~/.config/Claude, ~/.cursor, ~/.gemini, ~/.bleib or ~/.bleib-mcp*. Every test runs the CLI with HOME, XDG_CONFIG_HOME, CLAUDE_CONFIG_DIR, CODEX_HOME and LANG set explicitly to disposable values, or it stubs HOME in-process before calling library code. Never call disconnectMcp, installMcp or runDoctor in-process with the default home or connector arguments.
- Never `git add` wallet/node_modules or anything outside the files you changed. No `git add -A`. No push, no force operations, no stash, no branch switching. Stage files by name.
- Committed files must never contain local absolute paths.
- UI words: plain and short, with German and English each written natively. Don't say "MCP server" in user-facing lines where a plain word works. Use the codebase's typographic apostrophe (’) in user-facing strings, as the existing messages do (isn’t, can’t).
- All work happens in this worktree (branch companion/cli-part2, based on a6f6d030). Baseline `cd wallet && npm run build && npm run typecheck && npm run lint && npx vitest run` passes 766/766. It must still pass at the end, with the new tests added.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@wallet/src/cli.ts
@wallet/src/mcp-install.ts
@wallet/src/client-connect.ts
@wallet/src/prompt-hooks.ts
@wallet/src/connect-copy.ts
@wallet/src/extension-places.ts

Facts established while planning (line numbers at a6f6d030):
- cli.ts:171-179 has the `disconnect` case. It accepts only two apps, and its messages are English only. The help text at cli.ts:22-61 has a description column that starts at character 40.
- mcp-install.ts:108-116 `disconnectMcp` routes to `removeClaudeCodeClient` (client-connect.ts:586, which re-serialises via updateClientJson) or `removeCodexClient` (client-connect.ts:600). `connectorHome(browser)` (mcp-endpoint.ts:9) uses os.homedir(): `~/.bleib-mcp` for Chrome and Firefox, `~/.bleib-mcp-edge` for Edge. `extensionServer(browser)` gives bleib-edge for Edge and bleib-extension otherwise. `connectorArgs(root, client)` is `[root/connector.cjs, 'stdio', root, client]`.
- Where connect looks, by app (disconnect and doctor must use the same lookup): `extensionClientConfig` (client-connect.ts:577) for claude-desktop, cursor and gemini. `clientConfig` uses `clientConfigLocation` (setup.ts:30) for claude-code: CLAUDE_CONFIG_DIR, and the relocated `.config.json` wins when it exists. `codexConfig`/`codexHome` (client-connect.ts:472-487) for codex: CODEX_HOME, default ~/.codex.
- Prompt hooks (prompt-hooks.ts:10-16, 24-28): claude-code `~/.claude/settings.json` (UserPromptSubmit), codex `$CODEX_HOME/hooks.json` (UserPromptSubmit), cursor `~/.cursor/hooks.json` (beforeSubmitPrompt, flat rows `{command, timeout}`), gemini `~/.gemini/settings.json` (BeforeAgent, the same file as its servers). Non-cursor rows are `{hooks:[{type:'command', command, timeout}]}`. bleib's hook is recognised by `ownHook(command, tail)`, where tail is the shell-quoted `[runtime, 'prompt-hook', root, client]` and runtime is `root/connector.cjs`.
- Connect writes JSON settings as `JSON.stringify(doc, null, 2) + '\n'` (client-connect.ts:138, 221). The connection key is NOT in the app's settings. It lives only in `<connector root>/<client>.key` (43 base64url characters, mode 600).
- Codex errors today: `codexUnavailable` (client-connect.ts:509-513) already has the right message for 'missing'. The 'broken' pre-check message and the post-write rejection in planCodex (client-connect.ts:559) don't use the lead's refused wording. Disconnect has its own two refusal messages (client-connect.ts:616, 620) plus a "still lists" message (:621). removeCodexClient today turns a missing Codex CLI into a silent "no match".
- `--rotate-key`: installMcp (mcp-install.ts:150) calls `connectionKey(path, true)` BEFORE `promptHook.write()` and `app.write()` (mcp-install.ts:152-160). If the write fails, the key is already rotated and no code is printed.
- Languages: `terminalLanguage()` (extension-places.ts:14) picks German from LC_ALL, then LC_MESSAGES, then LANG. connectInstructions is the only bilingual output today. extension-places.test.ts forbids any `Settings →` / `→ AIs` text in src files other than extension-places.ts, so place paths must be built from `extensionPlaces`. The extension's own button labels are `disconnect: 'Disconnect'` and `disconnect: 'Trennen'` (extension/src/owner-copy.ts:52 and :153). Its word for memories is "Erinnerungen".
- Doctor's serve/lock check can be learned without side effects. `callOwner(home, { action: 'owner-status' })` reaches runOwnerCore (owner-core.ts:152), which returns `wallet.ownerStatus()` (wallet-core.ts:388): a serial read that never calls touch(), so the idle timer is not reset. callSocket (daemon.ts:198) only lstat-checks owner.sock and reads the envelope. `initialized(home)` (store.ts:81) is private today, so export it.
- Test patterns: CLI subprocess runs with an explicit env (cli-messages.test.ts:23-31, codex-connect.test.ts:190-212). There is a fake Codex CLI (`fakeCodex` in codex-connect.test.ts, with FAKE_CODEX_REJECT_TOOLS=1 to make Codex refuse bleib's tool tables), and `serverTable(server)` builds the exact table Codex/bleib write. Test wallets come from prepareKit + confirm (idle-lock.test.ts:16-17), and startDaemon runs in-process (tracer.test.ts).
- Assertions that will change: codex-connect.test.ts lines 275, 279, 302, 303, 322, 343, 374, 383, 488, 525, 584 and 586 (old disconnect wording), and 423, 451 and 467 (old post-write rejection wording). mcp-install.test.ts:264-271 ('Removed' / 'no matching' substrings). The 'Codex disclosure' test requires `codexDisclosure` verbatim in mcp-en.md and `codexDisclosures.de` verbatim in mcp-de.md. docs-words.test.ts requires `bleib-wallet-0.10.1.tgz`, `Node.js 22.12` (EN) and `Node.js ab Version 22.12` (DE), and forbids retired place names.
- Coordinator item: mcp-install.test.ts expects `connector folder ${connector} isn’t private` with an absolute path. dev2-rules.test.ts:91-104 expects `bleib can’t read ${join(codexHome, 'hooks.json')}` with an absolute path. shownPath() shortens anything under os.homedir() to `~`, so both fail when TMPDIR is under $HOME.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: disconnect for every app (entry, prompt hook, key file), Codex errors, test HOME isolation</name>
  <files>wallet/src/json-cut.ts, wallet/test/json-cut.test.ts, wallet/src/client-connect.ts, wallet/src/prompt-hooks.ts, wallet/src/mcp-install.ts, wallet/src/connect-copy.ts, wallet/src/extension-places.ts, wallet/src/cli.ts, wallet/test/disconnect.test.ts, wallet/test/codex-connect.test.ts, wallet/test/mcp-install.test.ts, wallet/test/dev2-rules.test.ts, wallet/test/extension-places.test.ts</files>
  <read_first>wallet/src/cli.ts, wallet/src/mcp-install.ts, wallet/src/client-connect.ts (snapshot, writeConfig, restoreConfig, planClientJson, extensionClientConfig, removeClaudeCodeClient, removeCodexClient, codexUnavailable, planCodex), wallet/src/prompt-hooks.ts, wallet/src/connect-copy.ts, wallet/src/extension-places.ts, wallet/test/mcp-install.test.ts, wallet/test/codex-connect.test.ts (harness lines 1-245 and the disconnect tests), wallet/test/dev2-rules.test.ts, wallet/test/extension-places.test.ts</read_first>
  <behavior>
    - cutJson on `{"a":1,"b":2}`-shaped text with any whitespace removes only the named member, plus one adjacent comma and the whitespace between it and its neighbour. Removing the only member leaves `{}` / `[]`. Every byte outside that span is unchanged, including tabs, CRLF and a missing final newline.
    - For each of claude-desktop, claude-code, cursor and gemini, start from a canonical settings file that has another server. `connect <app>` (with --learn-rules for the coding apps), then `disconnect <app>`, gives back the original bytes of the settings file and the hook file, and the `<client>.key` file is gone. A second disconnect prints the no-entry line and changes nothing.
    - Starting from a settings file with no mcpServers key, connect then disconnect returns the exact original bytes, because the containers bleib's removal emptied are cut too.
    - A hand-written, non-canonical file (tabs, other keys) holding bleib's entry loses exactly that member's text. The expected string is built by hand in the test.
    - Edge: disconnect without --browser after an Edge connect prints the no-entry line with the --browser edge hint and changes nothing. `disconnect --browser edge` removes only bleib-edge and ~/.bleib-mcp-edge/<client>.key, and leaves the Chrome entry and key alone.
    - An owner's entry under bleib's name (different args), and the person's own hooks in the same event array, are never touched.
    - LANG=de_DE.UTF-8 prints the German success line with `Einstellungen → KIs und Programme → Cursor` and `Trennen`.
    - Codex: disconnect still restores config.toml byte-identically. It also removes bleib's hook from $CODEX_HOME/hooks.json and the codex.key file. With no Codex CLI on PATH, disconnect codex prints the not-installed line and changes nothing.
    - Codex connect: when Codex refuses bleib's tool tables (FAKE_CODEX_REJECT_TOOLS=1), stderr is the refused line and config.toml keeps its original bytes. When the existing config doesn't load, it is the same refused line. With no Codex CLI on PATH, it is the not-installed line.
  </behavior>
  <action>
Build this first as one thin path, end to end: `bleib disconnect cursor` goes through cli.ts → mcp-install.ts → client-connect.ts → json-cut.ts → connect-copy.ts, and gets one passing CLI test. Then widen it to the other apps. Write the tests before the implementation (RED, then GREEN).

1. New file wallet/src/json-cut.ts, a text-exact JSON editor with no dependencies. `jsonTree(text)` is a small recursive-descent scanner over text that JSON.parse has already accepted. It returns nodes with start/end offsets: objects carry members (key, key start offset, value node), and arrays carry elements. `cutJson(text, path)` takes a path of string keys and numeric indexes and removes that member or element:
   - If it is the only child, delete everything between the container's braces or brackets, so the result is `{}` / `[]`.
   - If it is not the last child, cut from its start (the key start for members) up to the next sibling's start.
   - If it is the last child, cut from the end of the previous sibling's value to the end of its own value.
   - If a key appears more than once in that object, treat it as not found and return the text unchanged.

   Unit tests go in wallet/test/json-cut.test.ts: first, middle, last and only member; array elements; nested paths; tabs, CRLF, no final newline; duplicate key.

2. client-connect.ts. Add `planClientCut(root, path, cut)`, modelled on planClientJson:
   - Read with snapshot (it keeps the symlink and outside-home refusals). A missing file gives undefined.
   - Decode UTF-8 strictly, as codexText does. JSON.parse must give an object, otherwise throw unreadableFile(shownPath(path)).
   - `cut(text, parsed)` returns the new text. If nothing changed, return undefined.
   - Otherwise return `{ file, write: () => writeConfig(path, root, before.digest, after), restore: () => restoreConfig(path, root, after, before) }`.

   Replace removeClaudeCodeClient with `planExtensionRemoval(client, server, args, home)` for claude-desktop, claude-code, cursor and gemini. It resolves the file with the same lookup connect uses: extensionClientConfig, which itself uses clientConfig for claude-code. It returns `{ file, plan? }`, with `file` shown via shownPath(path, realHome). The `file` comes back even when there is nothing to remove, because the no-entry message needs it.

   An entry is bleib's when it is an object whose `command` is an absolute string and whose `args` deep-equal `args`. For claude-code, `type` must also be 'stdio' (the rule removeClaudeCodeClient already uses). Cut `['mcpServers', server]`. If mcpServers is then empty, cut it too, because connect created it.

   For gemini, apply the hook cut from step 3 to the same text in the same plan, so there is one write (connect re-plans for the same reason).

3. prompt-hooks.ts:
   - Export `promptHookFile` and `isOwnPromptHook(client, command, root, runtime = join(root, 'connector.cjs'))`, built on the existing ownHook and tail logic.
   - Add `cutPromptHooks(client, text, root)`, a pure text function used by both gemini and the hook files. It works through hooks[event] from the last row to the first. A row whose own command is bleib's is cut whole. A row whose inner `hooks` are all bleib's is cut whole. Otherwise only bleib's inner hooks are cut. Afterwards, if hooks[event] is empty, cut it. If `hooks` is then empty, cut it. Cursor's `version` key stays.
   - Add `planPromptHookRemoval(client, home, root)`, which uses planClientCut on promptHookFile. That is $CODEX_HOME for codex, the same place connect writes.

4. mcp-install.ts. Export extensionServer and connectorArgs. Rewrite `disconnectMcp(clientInput, browserInput?, home = homedir(), connector?)`:
   - Parse the app with mcpClientSchema. Anything else gets connect's error, 'Choose claude-desktop, claude-code, codex, cursor or gemini.'
   - Work out browser, root (`connector ?? connectorHome(browser)`), server and args.
   - Read everything first: the hook plan for claude-code, cursor and codex, and planExtensionRemoval for the JSON apps.
   - Then write the entry, then the hook. If the hook write fails, call the entry plan's restore and rethrow.
   - For codex: plan the hook first (read only), then call removeCodexClient (it writes and validates itself), then write the hook.
   - Last, and only when an entry or hook was removed, delete `<root>/<client>.key` if lstat says it is a regular file. Never follow a symlink. Use rm with force.
   - Return `{ client, file, entry: boolean, hook: boolean, hookFile?: string, key: boolean }`.

5. Codex errors (G20) in client-connect.ts. Keep the 'missing' text exactly. Change the 'broken' pre-check message and the post-write rejection message thrown in planCodex (after restoreConfig, which still runs) to exactly: Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again.

   In removeCodexClient, call codexLoads first. If Codex is missing, throw the not-installed message. If the config doesn't load, throw 'Codex couldn’t remove bleib. Run codex mcp list to check Codex, then try again.' The same sentence replaces the two existing disconnect refusal messages and the "still lists" message (the restore before the throw stays).

6. connect-copy.ts and extension-places.ts:
   - Add `disconnect: 'Disconnect'` / `disconnect: 'Trennen'` to extensionPlaces.
   - Add `appPlace(language, app)`, which gives `[settings, ais, app].join(' → ')`.
   - In extension-places.test.ts, assert that owner-copy.ts contains `disconnect: '<label>'` for both languages.
   - Add `disconnectMessage(language, client, result, browser)` to connect-copy.ts, using App = mcpClients[client]. Removal parts: the file when the entry was removed. Add 'and its prompt hook' when the hook was removed too, or use 'its prompt hook in <hookFile>' when only the hook was removed.
   - EN success: Removed bleib from <App> (<parts>). To stop its access to your memories too, open bleib → <appPlace> and choose Disconnect.
   - DE success: bleib wurde aus <App> entfernt (<file> und der Prompt-Hook | der Prompt-Hook in <hookFile>). Damit <App> auch nicht mehr auf deine Erinnerungen zugreifen kann, öffne in bleib <appPlace de> und wähle Trennen.
   - The no-entry line depends on VAR: CLAUDE_CONFIG_DIR for claude-code, CODEX_HOME for codex, none for claude-desktop, cursor and gemini (connect reads no variable for them).

   | Browser | VAR | EN no-entry line | DE no-entry line |
   | --- | --- | --- | --- |
   | Chrome or Firefox | yes | <App> has no bleib entry in <file>. If you connected with --browser edge or another <VAR>, add the same option here. | <App> hat keinen bleib-Eintrag in <file>. Falls du mit --browser edge oder einem anderen <VAR> verbunden hast, gib hier dasselbe an. |
   | Chrome or Firefox | none | <App> has no bleib entry in <file>. If you connected with --browser edge, add the same option here. | <App> hat keinen bleib-Eintrag in <file>. Falls du mit --browser edge verbunden hast, gib das hier auch an. |
   | Edge | yes | <App> has no bleib entry for Edge in <file>. If you connected without --browser edge or with another <VAR>, run this the same way. | <App> hat keinen bleib-Eintrag für Edge in <file>. Falls du ohne --browser edge oder mit einem anderen <VAR> verbunden hast, führe den Befehl genauso aus. |
   | Edge | none | <App> has no bleib entry for Edge in <file>. If you connected without --browser edge, leave it out here. | <App> hat keinen bleib-Eintrag für Edge in <file>. Falls du ohne --browser edge verbunden hast, lass es hier weg. |

7. cli.ts. The `disconnect` case calls disconnectMcp(first, values.browser) and prints disconnectMessage(terminalLanguage(), ...) to stdout. It exits 0 in both outcomes. Replace the help entry with `  disconnect <client> [--browser chrome|edge|firefox]`, and below it, in the 40-character description column, `Remove bleib and its prompt hook from an AI app`.

8. Tests:
   - New wallet/test/disconnect.test.ts covers every behavior bullet for the JSON apps. Each test spawns the CLI with an explicit env: HOME = a mkdtemp folder, XDG_CONFIG_HOME inside it, CLAUDE_CONFIG_DIR and CODEX_HOME deleted or set to temp folders, LC_ALL/LC_MESSAGES/LANG controlled. Use cli-messages.test.ts's `run` pattern and describe.skipIf(process.platform !== 'linux').
   - Update the old disconnect substrings in codex-connect.test.ts and mcp-install.test.ts to the new lines. Keep every byte-identical `read()` assertion exactly as it is (X12).
   - Add to codex-connect.test.ts: connect --learn-rules followed by disconnect removes the hook and codex.key; disconnect with PATH lacking codex prints the not-installed line; the refused connect line replaces the three old post-write assertions.

9. Coordinator item:
   - In mcp-install.test.ts, add a beforeEach that creates a disposable folder with mkdtemp(join(tmpdir(), 'bleib-test-home-')) and calls vi.stubEnv('HOME', thatFolder). Remove the folder in afterEach (vi.unstubAllEnvs is already there). The folder is a sibling of each test's own temp folder, never their parent, so expected paths stay absolute.
   - In dev2-rules.test.ts, stub HOME the same way in the CODEX_HOME test, using its existing `home` folder (root/home): codexHome is root/codex, outside it.
   - Leave the expected strings as they are. Setting HOME also keeps these tests away from the real home.
  </action>
  <verify>
    <automated>cd wallet && npm run build && npx vitest run test/json-cut.test.ts test/disconnect.test.ts test/codex-connect.test.ts test/mcp-install.test.ts test/dev2-rules.test.ts test/extension-places.test.ts test/cli-messages.test.ts</automated>
    <automated>cd wallet && mkdir -p .tmp-under-home && TMPDIR="$PWD/.tmp-under-home" npx vitest run test/dev2-rules.test.ts test/mcp-install.test.ts; status=$?; rm -rf .tmp-under-home; exit $status</automated>
    <automated>grep -cF 'disconnect claude-code|codex' wallet/src/cli.ts   [HEAD=2 EXPECT==0]</automated>
    <automated>grep -cF 'Codex couldn’t add bleib. Run codex mcp list to check Codex, then try again.' wallet/src/client-connect.ts   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'Codex could not' wallet/src/client-connect.ts   [HEAD=3 EXPECT==0]</automated>
    <automated>grep -cF "stubEnv('HOME'" wallet/test/mcp-install.test.ts   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF "stubEnv('HOME'" wallet/test/dev2-rules.test.ts   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'Trennen' wallet/src/extension-places.ts   [HEAD=0 EXPECT>=1]</automated>
  </verify>
  <done>Disconnect works for all five apps, with --browser and CLAUDE_CONFIG_DIR/CODEX_HOME honoured. Only bleib's entry, its hook and that app's key file are removed, and other bytes are unchanged (proven by round-trip and hand-written non-canonical tests). The Codex X12 byte-identical restore still passes. Both Codex messages read as the lead wrote them. The listed test files pass with the default TMPDIR and with TMPDIR under $HOME. Committed as one atomic commit.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: bleib doctor, a read-only check with one fix per Check line</name>
  <files>wallet/src/doctor.ts, wallet/src/store.ts, wallet/src/client-connect.ts, wallet/src/cli.ts, wallet/test/doctor.test.ts</files>
  <read_first>wallet/src/cli.ts (after Task 1), wallet/src/mcp-install.ts (hostRegistration, extensionServer, connectorArgs), wallet/src/client-connect.ts (snapshot, extensionClientConfig, codexConfig, codexTables, codexServerBlock, blockStarts, settingLines), wallet/src/prompt-hooks.ts (promptHookFile, isOwnPromptHook), wallet/src/daemon.ts:185-228, wallet/src/store.ts:81-89, wallet/test/idle-lock.test.ts:1-25</read_first>
  <behavior>
    - With an empty disposable HOME and PATH set to an empty temp bin: line 1 is `bleib <package version> · Node.js <process.versions.node>`. Every later line starts with `—`. Exit 0. A recursive listing of the temp root (names, sizes, mtimes) is identical before and after.
    - After `bleib connect cursor` (no --browser-profile, XDG_CONFIG_HOME in the temp HOME), doctor shows `OK      Chrome can reach bleib.` and `OK      Cursor is connected (~/.cursor/mcp.json).` and exits 0.
    - With the cursor entry's command changed to /old/node/bin/node, there is a Check line ending `Run bleib connect cursor to update it.` and the exit code is 1. Running that command makes doctor exit 0 again.
    - With ~/.bleib-mcp/chrome-host removed, there is a Check line for Chrome naming `bleib connect cursor`. Exit 1.
    - Connected to Claude Code with CLAUDE_CONFIG_DIR unset, then doctor run with CLAUDE_CONFIG_DIR set to a temp folder: a Check line names CLAUDE_CONFIG_DIR and `bleib connect claude-code`.
    - Codex entry in $CODEX_HOME/config.toml and bleib's codex hook in ~/.codex/hooks.json, with CODEX_HOME elsewhere: a Check line names ~/.codex and `bleib connect codex --learn-rules`. Doctor never runs the codex binary.
    - A wallet made with prepareKit + confirm and startDaemon running in-process: doctor --home shows `OK      bleib serve is running. Your bleib is locked.` Without a daemon, the line is `—       bleib serve isn’t running.`
    - `bleib --help` lists doctor.
  </behavior>
  <action>
1. Export `initialized` from store.ts.

2. In client-connect.ts, export the read-only helpers doctor needs. Doctor must not re-implement lookups.
   - `appSettingsFile(client, home)` returns `{ path, root, file }` with the same lookup connect uses (extensionClientConfig for JSON apps, codexConfig for codex).
   - `readAppSettings(path, root)` is a snapshot-based read that never writes.
   - `bleibEntryCommand(client, text, server, args)` returns the command of bleib's entry, or undefined. For JSON it uses the same match rule as planExtensionRemoval. For codex it finds the `command = ...` line inside the `[mcp_servers.<server>]` table (settingLines/tableHeader/dottedKey, decoding basic or literal TOML strings). Accept it only when `codexServerBlock(server, command, args, lineEnding(text))` sits at a setting-line start (blockStarts).

3. New wallet/src/doctor.ts exports `runDoctor({ home, version, userHome = homedir(), env = process.env, platform = process.platform })`, which returns `{ lines: string[], needsCheck: boolean }`.
   - Strictly read-only: only lstat, stat, readFile, realpath and the owner-status socket call. No mkdir, no temp folders, no write, no child processes (never run codex), no inNeutralFolder.
   - Each check catches its own errors, so runDoctor never throws for a finding.
   - Status words are padded to 8 characters: `OK      `, `Check   `, `—       `. English only, like the rest of the CLI's status output. Doctor names no extension places, and inventing a second language mechanism is out of scope. Use typographic apostrophes.

   Line order and exact wording (<x> = shownPath relative to userHome):
   a. Version line: `bleib <version> · Node.js <process.versions.node>`.
   b. Wallet: if initialized(home), `OK      Your bleib is set up in <home>.` Otherwise `—       There’s no bleib in <home>. If yours is in another folder, add --home <folder>.` This is not a Check, because in the pilot the browser keeps the wallet, so a missing CLI wallet is not a fault.
   c. Serve, only when the wallet is set up: if `<home>/owner.sock` is a socket and `callOwner(home, { action: 'owner-status' })` answers `{ unlocked }`, print `OK      bleib serve is running. Your bleib is locked.` (or `unlocked.`). On any failure, `—       bleib serve isn’t running.`
   d. Browsers Chrome, Edge, Firefox, skipped on win32 (registry): files = hostRegistration(browser, userHome, platform, env.XDG_CONFIG_HOME).files.
      - None exist: `—       <Browser> has no bleib connection.`
      - All existing manifests parse, have name dev.bleib.mcp, and point at an absolute path that is an existing file: `OK      <Browser> can reach bleib.`
      - Otherwise: `Check   <Browser> can’t reach bleib, because <manifest> points to a file that’s gone. Run <fix> again.` <fix> is `bleib connect <app>`, using the first app that step e found connected for that browser's server, or the literal `<app>` if none. Edge adds ` --browser edge --extension-id <id>`, with the id read from the manifest's allowed_origins `chrome-extension://<id>/`, or the literal `<id>`. Firefox adds ` --browser firefox`.
      - Compute step e before printing d.
   e. Apps in mcpClients order, checking both servers (bleib-extension with root connectorHome('chrome'), bleib-edge with root connectorHome('edge')).
      - Installed means the settings file or its folder exists, or the app's command (claude, codex, cursor, gemini) is in a PATH folder. Not installed: `—       <App> isn’t installed.`
      - Unreadable settings: `Check   bleib can’t read <file>. Fix it or move it aside, then run bleib connect <client>.`
      - Each bleib entry found: if its command exists, `OK      <App> is connected (<file>).` (Edge entries say `is connected for Edge`). If not, `Check   <App> uses a Node.js that’s no longer installed. Run bleib connect <client><edge flags> to update it.`
      - Claude Code: when env.CLAUDE_CONFIG_DIR is non-empty and the active file has no bleib entry, also look at the default locations: ~/.claude/.config.json if it exists, else ~/.claude.json. If bleib's entry is there: `Check   Claude Code’s bleib entry is in <found file>, but CLAUDE_CONFIG_DIR points to <dir>. Run bleib connect claude-code to add it there.`
      - Codex, only when connected: when env.CODEX_HOME resolves somewhere other than userHome/.codex, ~/.codex/hooks.json holds bleib's codex hook (isOwnPromptHook), and $CODEX_HOME/hooks.json does not, print `Check   The Codex prompt hook is in ~/.codex, but Codex reads <CODEX_HOME>. Run bleib connect codex --learn-rules to add it there.`
      - Installed but not connected and none of these: `—       <App> isn’t connected to bleib.`
   - needsCheck is true when any line starts with Check.

4. cli.ts:
   - Factor the package.json version read into one helper, used by both --version and doctor.
   - Add `case 'doctor'`: print the lines and set process.exitCode = 1 when needsCheck.
   - Add the help line `  doctor` padded to the 40-character column, with `Check bleib and your AI apps without changing anything`.

5. wallet/test/doctor.test.ts covers every behavior bullet. Spawn the CLI with an explicit env: HOME and XDG_CONFIG_HOME in a mkdtemp root, PATH = an empty temp bin folder (the CLI runs via process.execPath, so it needs nothing on PATH), CLAUDE_CONFIG_DIR and CODEX_HOME set or deleted per case. Build the Codex table with the same quoting as codex-connect.test.ts's serverTable. Build the hook command as the shell-quoted `'<execPath>' '<root>/connector.cjs' 'prompt-hook' '<root>' 'codex'`. Use describe.skipIf(process.platform !== 'linux'). Close the in-process daemon in finally.
  </action>
  <verify>
    <automated>cd wallet && npm run build && npx vitest run test/doctor.test.ts test/cli-messages.test.ts</automated>
    <automated>grep -cF "case 'doctor'" wallet/src/cli.ts   [HEAD=0 EXPECT==1]</automated>
    <automated>cd wallet && npm run build >/dev/null && node dist/cli.js --help > .help.txt && grep -c '^  doctor ' .help.txt; rm -f .help.txt   [HEAD=0 EXPECT==1]</automated>
  </verify>
  <done>`bleib doctor` prints the version line and then one status line per check, writes nothing (proven by the before/after tree listing), exits 1 exactly when a Check line appears, and names the fixing command on every Check line. It covers the moved Node.js path (G3), Codex hook outside CODEX_HOME (G25), CLAUDE_CONFIG_DIR mismatch, broken browser host, not-installed apps, and serve/lock state. Committed as one atomic commit.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: --rotate-key saves the app first, then rotates; docs for disconnect and doctor</name>
  <files>wallet/src/mcp-install.ts, wallet/test/codex-connect.test.ts, wallet/test/mcp-install.test.ts, wallet/docs/setup.md, wallet/README.md, docs/pilot/mcp-en.md, docs/pilot/mcp-de.md</files>
  <read_first>wallet/src/mcp-install.ts:77-93 and 140-163, wallet/test/codex-connect.test.ts (fakeCodex FAKE_CODEX_REJECT_TOOLS, the 'restores the original configuration when Codex rejects the approvals' test), wallet/test/docs-words.test.ts, docs/pilot/mcp-en.md, docs/pilot/mcp-de.md, wallet/README.md, wallet/docs/setup.md</read_first>
  <behavior>
    - Seed a valid codex.key (43 base64url chars, mode 600, in a 700 folder at <HOME>/.bleib-mcp) and the plain original config. `connect codex --rotate-key` with FAKE_CODEX_REJECT_TOOLS=1 then exits 1, prints nothing on stdout, and gives the refused line on stderr. codex.key is byte-identical to the seed, and config.toml equals the original bytes. A following `connect codex` without the variable or --rotate-key prints `bleib:codex:<seeded key>`, so the old connection still works.
    - A successful `--rotate-key` still prints a new code with the "new connection code" wording (the existing mcp-install and cli-messages tests keep passing).
    - The docs-words, Codex disclosure and package-files tests pass. All four guides mention `bleib disconnect <app>` and `bleib doctor`.
  </behavior>
  <action>
1. In mcp-install.ts, rotate the key only after the write (the lead's "write first, then rotate" option).
   - Split connectionKey into `checkConnectionKey(path)`, a read-only check: if the file exists it must be a regular file, 43 bytes, owned by the user and private, with valid content. Otherwise throw the existing UserErrors. A missing file passes.
   - Keep `connectionKey(path, rotate)` for the actual create or replace, and have it reuse checkConnectionKey for its post-write validation.
   - In installMcp, without --rotate-key keep today's order: the key is created or kept before the app's files, so a refusal still leaves the app's files untouched.
   - With --rotate-key, call checkConnectionKey before promptHook.write(), so a bad key file still stops before the app is touched. Call connectionKey(path, true) only AFTER app.write() succeeds. replaceFile is atomic, so if the rotation itself fails, the earlier key is still in place.
   - Update the step comments in installMcp to say why: a failed save must leave the earlier connection working.
   - Test the failure path in codex-connect.test.ts as the first behavior bullet describes, inside the existing linux-only describe and harness. Pre-create <ctx.home>/.bleib-mcp (mode 700) and codex.key (mode 600).

2. Docs, in plain words. German is written natively in the du-form, matching the existing guide. Use `bleib disconnect <app>` literally in all four files.
   - docs/pilot/mcp-en.md: next to "Disconnect an app under **Settings → AIs and Tools**", add that `bleib disconnect <app>`, with the name from the table, removes bleib and its prompt hook from that app's settings on this computer. Run it the same way as the install command (add `--browser edge` for Edge). Disconnecting in bleib stops its access to your memories.
     Add troubleshooting: if an app can't reach bleib, run `bleib doctor`. It changes nothing, and each line marked Check names the command that fixes it.
   - docs/pilot/mcp-de.md: the same content in natural German. For example: um bleib samt Prompt-Hook aus den Einstellungen einer App auf diesem Computer zu entfernen, führe `bleib disconnect <app>` mit dem Namen aus der Tabelle genauso aus wie den Installationsbefehl. Troubleshooting: wenn eine App bleib nicht erreicht, führe `bleib doctor` aus. Der Befehl ändert nichts, und jede Zeile mit „Check“ nennt den Befehl, der es behebt.
   - In both pilot guides, keep `bleib-wallet-0.10.1.tgz`, the Node.js version phrase and the Codex disclosure sentence byte-for-byte.
   - wallet/README.md "Other commands": add a bullet for `bleib disconnect <app>` (claude-desktop, claude-code, codex, cursor or gemini; same --browser, CLAUDE_CONFIG_DIR or CODEX_HOME as connect; removes bleib's entry, its prompt hook and its key) and one for `bleib doctor` (read-only; exits 1 when a line says Check).
   - wallet/docs/setup.md: generalise line 31 from Claude Code only to `bleib disconnect <app>` for all five apps, keeping the CLAUDE_CONFIG_DIR/CODEX_HOME and browser-option advice, and add a short `bleib doctor` troubleshooting paragraph.
   - Use only current place names (Settings → AIs and Tools; Einstellungen → KIs und Programme). No retired names, no "MCP server" jargon, no local paths.

3. Run the full baseline and confirm every test passes (766 plus the new ones). Stage only the changed files by name.
  </action>
  <verify>
    <automated>cd wallet && npm run build && npm run typecheck && npm run lint && npx vitest run</automated>
    <automated>grep -cF 'bleib doctor' docs/pilot/mcp-en.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib doctor' docs/pilot/mcp-de.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib doctor' wallet/README.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib doctor' wallet/docs/setup.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib disconnect <app>' docs/pilot/mcp-en.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib disconnect <app>' docs/pilot/mcp-de.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib disconnect <app>' wallet/README.md   [HEAD=0 EXPECT>=1]</automated>
    <automated>grep -cF 'bleib disconnect <app>' wallet/docs/setup.md   [HEAD=0 EXPECT>=1]</automated>
  </verify>
  <done>A failed write during `connect --rotate-key` leaves the earlier key byte-identical and prints no code, proven by the Codex refusal test. A successful rotate still prints the new code. All four guides list `bleib disconnect <app>` and `bleib doctor`, the German is written natively, and docs-words and Codex disclosure pass. The full wallet suite passes. Committed as one atomic commit.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| CLI → app settings files | bleib edits files other programs own (Claude, Codex, Cursor, Gemini), in the person's home or a config-dir variable |
| CLI → bleib connector folder | the key files that authenticate an app's connector to the browser wallet |
| CLI → owner socket | doctor asks the running wallet for its lock state |
| Environment → CLI | CLAUDE_CONFIG_DIR, CODEX_HOME, XDG_CONFIG_HOME and PATH pick which files are read and written |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-ena-01 | Tampering | planExtensionRemoval / cutPromptHooks | high | mitigate | Removes only an entry with an absolute command and args exactly equal to connectorArgs(root, client), and only hooks matching isOwnPromptHook for that client and root. Duplicate keys count as not found. The text-exact cut leaves other bytes alone. Owner-entry and owner-hook tests prove it is untouched. |
| T-ena-02 | Tampering | planClientCut | high | mitigate | Reuses snapshot (refuses symlinks and paths outside home), writeConfig (lock file, digest re-check before rename, fsync) and restoreConfig. A concurrent change aborts with the existing "changed while saving" error. |
| T-ena-03 | Elevation of Privilege | key file removal in disconnectMcp | medium | mitigate | Deletes only `<connector root>/<client>.key` after lstat confirms a regular file (never a symlink), and only after the app's entry or hook was removed in this run. |
| T-ena-04 | Denial of Service | installMcp --rotate-key | medium | mitigate | The key rotates only after app.write() succeeds. checkConnectionKey runs before any app write. replaceFile is atomic. The Codex refusal test proves the earlier key survives. |
| T-ena-05 | Information Disclosure | runDoctor output | medium | mitigate | Doctor prints paths, status and fix commands only, never key contents or env values other than the CLAUDE_CONFIG_DIR/CODEX_HOME paths. owner-status returns only `{ unlocked }`. |
| T-ena-06 | Tampering | runDoctor | medium | mitigate | Read-only by construction: no writes, no mkdir, no temp folders, no child processes. The test compares a full tree listing before and after. owner-status does not reset the idle timer (wallet-core ownerStatus has no touch()). |
| T-ena-07 | Spoofing | Codex refusal handling | low | mitigate | Codex is run only in its neutral folder, as today. A missing or refusing Codex stops before any write (connect, disconnect), or restores the original bytes (post-write validation). |
| T-ena-SC | Tampering | npm/pip/cargo installs | low | accept | This plan installs no packages. wallet/node_modules is already present from npm ci, and nothing new is added to package.json. |
</threat_model>

<verification>
- `cd wallet && npm run build && npm run typecheck && npm run lint && npx vitest run` passes (766 baseline plus new tests).
- dev2-rules.test.ts and mcp-install.test.ts pass with TMPDIR under $HOME, using the throwaway wallet/.tmp-under-home, which is deleted afterwards and never staged.
- Codex X12: the existing byte-identical disconnect assertions in codex-connect.test.ts are unchanged and pass.
- `git status --short` shows only files from files_modified (plus the SUMMARY). No node_modules, no .tmp-under-home, no dist.
- Path hygiene, before each commit: grep wallet/src, wallet/test, wallet/docs, wallet/README.md and docs/pilot for local absolute paths. It must find nothing, as at HEAD.
</verification>

<success_criteria>
- Disconnect works for all five apps, with the lead's English success and no-entry lines, German through terminalLanguage(), and text-exact removal of the entry, hook and key.
- The two Codex messages read exactly as specified.
- `bleib doctor` is read-only, follows the specified line format and exit codes, and appears in --help.
- A failed write during `--rotate-key` never leaves a dead connection without a code.
- The four guides document `bleib disconnect <app>` and `bleib doctor`. The German guide is written natively.
- Three atomic commits, nothing pushed.
</success_criteria>

<output>
Create `.planning/quick/261205-ena-cli-part-2-disconnect-for-every-app-doct/261205-ena-SUMMARY.md` when done. Record:
- the three commit SHAs;
- the test count before and after;
- the doctor serve/lock decision. If, against the planning finding, owner-status turns out to have a side effect, drop that line and say so;
- two choices: a missing CLI wallet is a `—` line, not a Check, and doctor output is English only;
- one note: disconnect also removes a now-empty mcpServers / hooks container.
</output>
